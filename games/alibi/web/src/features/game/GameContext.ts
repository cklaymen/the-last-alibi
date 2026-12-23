import { createContext, useContext } from "react";
import type { MemberRole } from "../../shared/host/index.js";
import type {
  ClientToServerEvents,
  CommandResult,
  PrivateGameState,
  PublicGameState,
  RoomSummary,
} from "@mystery-game/contracts";

type PayloadOf<E extends keyof ClientToServerEvents> = Parameters<
  ClientToServerEvents[E]
>[0];

export interface GameContextValue {
  room: RoomSummary;
  /** My member id (a player or a spectator). */
  myId: string;
  /** null while in LOBBY (or until the first game:state arrives). */
  game: PublicGameState | null;
  me: PrivateGameState | null;
  /** True while the socket is connected. */
  connected: boolean;
  /** The role of the token the current socket connected with (null until it connects). */
  role: MemberRole | null;
  /** Emits a command and resolves with the server ack. */
  send: <E extends keyof ClientToServerEvents>(
    event: E,
    payload: PayloadOf<E>,
  ) => Promise<CommandResult>;
}

export type { MemberRole };

export const GameContext = createContext<GameContextValue | null>(null);

export function useGame(): GameContextValue {
  const value = useContext(GameContext);
  if (!value) throw new Error("useGame() outside GameProvider");
  return value;
}
