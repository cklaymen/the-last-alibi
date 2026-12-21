import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { io, type Socket } from "socket.io-client";
import {
  ClientEvents,
  ServerEvents,
  type ClientToServerEvents,
  type CommandResult,
  type GameToken,
  type RoomSummary,
  type ServerToClientEvents,
} from "@party-games/platform-contracts";
import { useSession, type ActiveSession, type SessionContextValue } from "../session/index.js";
import { RoomContext, type RoomContextValue } from "./RoomContext.js";

const ACK_TIMEOUT_MS = 8000;

type RoomSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
/** Untyped view used only to emit with a timeout-aware ack. */
type LooseEmitter = {
  timeout: (ms: number) => {
    emit: (event: string, payload: unknown, ack: (err: unknown, result?: CommandResult) => void) => void;
  };
};

/**
 * Holds the one room socket of the current session and provides the room state,
 * my game token and `send()` through RoomContext. Renders nothing without a session.
 */
export function RoomProvider({ children }: { children: ReactNode }) {
  const { session, leave, expire } = useSession();
  if (!session) return null;
  return (
    <ConnectedRoom key={session.token} session={session} leave={leave} expire={expire}>
      {children}
    </ConnectedRoom>
  );
}

type Props = {
  session: ActiveSession;
  leave: SessionContextValue["leave"];
  expire: SessionContextValue["expire"];
  children: ReactNode;
};

function ConnectedRoom({ session, leave, expire, children }: Props) {
  const [room, setRoom] = useState<RoomSummary>(session.initialRoom);
  const [gameToken, setGameToken] = useState<GameToken | null>(null);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<RoomSocket | null>(null);
  /** Set once the member is kicked or leaves: no reconnects, no "expired" notice. */
  const endedRef = useRef(false);
  const endRef = useRef({ leave, expire });
  endRef.current = { leave, expire };

  useEffect(() => {
    const socket: RoomSocket = io({ path: "/socket.io", auth: { token: session.token } });
    socketRef.current = socket;
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", (reason) => {
      setConnected(false);
      // The server closed the socket (Socket.IO won't retry by itself): reconnect,
      // the handshake then either restores us or rejects the token (UNAUTHORIZED).
      if (reason === "io server disconnect" && !endedRef.current) socket.connect();
    });
    socket.on("connect_error", (error) => {
      setConnected(false);
      // The server no longer knows this session (e.g. removed while away): stay on
      // the room URL so the join-by-link form lets the member come back.
      if (error.message === "UNAUTHORIZED" && !endedRef.current) endRef.current.expire();
    });
    socket.on(ServerEvents.kicked, () => {
      endedRef.current = true;
      endRef.current.leave("kicked");
    });
    socket.on(ServerEvents.roomState, (next) => {
      setRoom(next);
      if (next.game === null) setGameToken(null);
    });
    // Every (re)connect brings a fresh token; only a new game or role remounts the game (the old token stays valid).
    socket.on(ServerEvents.gameToken, (next) =>
      setGameToken((prev) => (prev && prev.game === next.game && prev.role === next.role ? prev : next)),
    );
    return () => {
      socket.removeAllListeners();
      socket.close();
      socketRef.current = null;
    };
  }, [session.token]);

  const value = useMemo<RoomContextValue>(() => {
    const send: RoomContextValue["send"] = (event, payload) =>
      new Promise<CommandResult>((resolve) => {
        const socket = socketRef.current as unknown as LooseEmitter | null;
        if (!socket) return resolve({ ok: false, code: "INTERNAL" });
        socket.timeout(ACK_TIMEOUT_MS).emit(event, payload, (err, result) =>
          resolve(err || !result ? { ok: false, code: "INTERNAL" } : result),
        );
      });
    return {
      room,
      myId: session.playerId,
      gameToken: gameToken && gameToken.game === room.game ? gameToken : null,
      connected,
      send,
      leave: () => {
        endedRef.current = true;
        void send(ClientEvents.leave, {}).finally(() => leave());
      },
    };
  }, [room, gameToken, connected, leave, session.playerId]);

  return <RoomContext.Provider value={value}>{children}</RoomContext.Provider>;
}
