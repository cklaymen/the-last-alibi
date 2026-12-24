import { z } from "zod";
import { gameIdSchema } from "./games.js";
import { roomCodeSchema } from "./session.js";

/**
 * One entry of the public room list (`rooms:list` on the `/rooms` namespace).
 * Only public rooms; never names other than the host's, nothing from the game.
 */
export const publicRoomSchema = z.object({
  code: roomCodeSchema,
  hostName: z.string(),
  game: gameIdSchema.nullable(),
  playerCount: z.number().int(),
  /** From the game catalog; null without a game. */
  maxPlayers: z.number().int().nullable(),
  spectatorCount: z.number().int(),
});

export type PublicRoom = z.infer<typeof publicRoomSchema>;
