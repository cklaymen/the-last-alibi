import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { io, type Socket } from "socket.io-client";
import {
  ServerEvents,
  type ClientToServerEvents,
  type CommandResult,
  type PrivateGameState,
  type PublicGameState,
  type RoomSummary,
  type ServerToClientEvents,
} from "@mystery-game/contracts";
import { GameContext, type GameContextValue, type MemberRole } from "./GameContext.js";

/** Socket.IO path of the alibi API on the page's origin (Vite proxy in dev, nginx in production). */
const SOCKET_PATH = "/games/alibi/socket.io";
const ACK_TIMEOUT_MS = 8000;

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
/** Untyped view used only to emit with a timeout-aware ack. */
type LooseEmitter = {
  timeout: (ms: number) => {
    emit: (event: string, payload: unknown, ack: (err: unknown, result?: CommandResult) => void) => void;
  };
};

type Props = {
  /** Game JWT from the host (`ctx.session`); a new one reconnects the socket (no remount). */
  token: string;
  /** The role in that token. */
  role: MemberRole;
  /** My member id. */
  myId: string;
  /** Shown until the first `room:state` arrives (or with the refusal code). */
  fallback: (errorCode: string | null) => ReactNode;
  children: ReactNode;
};

/**
 * Holds the one Socket.IO connection of this member and provides room/game state +
 * `send()` through GameContext. The server sends a snapshot on connect.
 */
export function GameProvider({ token, role, myId, fallback, children }: Props) {
  const [room, setRoom] = useState<RoomSummary | null>(null);
  const [game, setGame] = useState<PublicGameState | null>(null);
  const [me, setMe] = useState<PrivateGameState | null>(null);
  const [connected, setConnected] = useState(false);
  const [connectedRole, setConnectedRole] = useState<MemberRole | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const socketRef = useRef<GameSocket | null>(null);

  useEffect(() => {
    const socket: GameSocket = io({ path: SOCKET_PATH, auth: { token } });
    socketRef.current = socket;
    socket.on("connect", () => {
      setConnected(true);
      setConnectedRole(role);
      setErrorCode(null);
    });
    socket.on("disconnect", (reason) => {
      setConnected(false);
      // The server closed the socket (Socket.IO won't retry by itself): reconnect,
      // the handshake then either restores us or rejects the token (UNAUTHORIZED).
      if (reason === "io server disconnect") socket.connect();
    });
    socket.on("connect_error", (error) => {
      setConnected(false);
      if (error.message === "UNAUTHORIZED") setErrorCode("UNAUTHORIZED");
    });
    socket.on(ServerEvents.roomState, (next) => {
      setRoom(next);
      if (next.phase === "LOBBY") {
        setGame(null);
        setMe(null);
      }
    });
    socket.on(ServerEvents.gameState, (next) => {
      setGame(next);
      setMe((current) => (current && current.gameId !== next.gameId ? null : current));
    });
    socket.on(ServerEvents.gamePrivate, setMe);
    return () => {
      socket.removeAllListeners();
      socket.close();
      socketRef.current = null;
      setConnectedRole(null);
    };
  }, [token, role]);

  const value = useMemo<GameContextValue | null>(() => {
    const send: GameContextValue["send"] = (event, payload) =>
      new Promise<CommandResult>((resolve) => {
        const socket = socketRef.current as unknown as LooseEmitter | null;
        if (!socket) return resolve({ ok: false, code: "INTERNAL" });
        socket.timeout(ACK_TIMEOUT_MS).emit(event, payload, (err, result) =>
          resolve(err || !result ? { ok: false, code: "INTERNAL" } : result),
        );
      });
    return room
      ? { room, myId, game, me: me && game && me.gameId !== game.gameId ? null : me, connected, role: connectedRole, send }
      : null;
  }, [room, game, me, connected, connectedRole, myId]);

  if (!value) return fallback(errorCode);
  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}
