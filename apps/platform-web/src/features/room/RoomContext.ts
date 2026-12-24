import { createContext, useContext } from "react";
import type {
  ClientToServerEvents,
  CommandResult,
  GameToken,
  RoomSummary,
} from "@party-games/platform-contracts";

type PayloadOf<E extends keyof ClientToServerEvents> = Parameters<ClientToServerEvents[E]>[0];

export interface RoomContextValue {
  room: RoomSummary;
  /** Id of the member using this browser. */
  myId: string;
  /** My JWT for the selected game (`game:token`); null without a game or until it arrives. */
  gameToken: GameToken | null;
  /** True while the room socket is connected. */
  connected: boolean;
  /** Emits a room command and resolves with the server ack. */
  send: <E extends keyof ClientToServerEvents>(event: E, payload: PayloadOf<E>) => Promise<CommandResult>;
  /** Leaves the room for good (`room:leave`) and returns to the home screen. */
  leave: () => void;
}

export const RoomContext = createContext<RoomContextValue | null>(null);

export function useRoom(): RoomContextValue {
  const value = useContext(RoomContext);
  if (!value) throw new Error("useRoom() outside RoomProvider");
  return value;
}

/** My name and role in the room (from the member lists). */
export function myMember(room: RoomSummary, myId: string) {
  const player = room.players.find((p) => p.id === myId);
  if (player) return { ...player, role: "player" as const };
  const spectator = room.spectators.find((p) => p.id === myId);
  return spectator ? { ...spectator, role: "spectator" as const } : null;
}
