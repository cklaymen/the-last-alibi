import { z } from "zod";

export const gameIds = ["alibi"] as const;
export const gameIdSchema = z.enum(gameIds);
export type GameId = z.infer<typeof gameIdSchema>;

export interface GameCatalogEntry {
  readonly id: GameId;
  readonly minPlayers: number;
  readonly maxPlayers: number;
  /** Module Federation remote entry of the game web (exposes `./mount`). */
  readonly remote: string;
}

/** Game catalog (the platform only shows min/max; the game enforces them, ADR-22). */
export const GAMES: Readonly<Record<GameId, GameCatalogEntry>> = {
  alibi: { id: "alibi", minPlayers: 2, maxPlayers: 6, remote: "/games/alibi/remoteEntry.js" },
};
