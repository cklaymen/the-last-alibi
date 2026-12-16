import { z } from "zod";
import { roomCodeSchema } from "../session/index.js";
import { roomSettingsSchema } from "../settings/index.js";

/**
 * One entry of the public room list (`rooms:list` on the `/rooms` namespace).
 * Only public rooms in the lobby or in progress with spectators allowed;
 * never names other than the host's, nothing from the game.
 */
export const publicRoomSchema = z.object({
  code: roomCodeSchema,
  hostName: z.string(),
  playerCount: z.number().int(),
  maxPlayers: z.number().int(),
  spectatorCount: z.number().int(),
  phase: z.enum(["LOBBY", "IN_PROGRESS"]),
  settings: roomSettingsSchema,
});

export type PublicRoom = z.infer<typeof publicRoomSchema>;
