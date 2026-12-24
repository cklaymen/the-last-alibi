import { z } from "zod";
import { characterIdSchema } from "../ids.js";
import { tripleSchema } from "../game/index.js";
import { roomSettingsSchema } from "../settings/index.js";

// Rooms, members, roles and sessions belong to the platform (@party-games/platform-contracts, ADR-22).
// What is left here is the game's view of its session ("room" in the game protocol).

/**
 * online  – at least one connected socket;
 * offline – disconnected for less than the grace period (30 s);
 * away    – disconnected longer (only during a game: turns are skipped and
 *           the server shows cards for them).
 * The platform reports it to the game (`player.presence` session event).
 */
export const presenceSchema = z.enum(["online", "offline", "away"]);

export const playerSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  characterId: characterIdSchema.optional(),
  presence: presenceSchema,
});

/** Result of the previous game in this room (shown in the lobby). */
export const lastResultSchema = z.object({
  winnerId: z.string(),
  winnerName: z.string(),
  reason: z.enum(["ACCUSATION", "LAST_STANDING"]),
  envelope: tripleSchema,
});

export const roomSummarySchema = z.object({
  /** Current game id; changes on restart (notebook is keyed by it). */
  id: z.string(),
  /** Session id (= the platform room code). */
  code: z.string(),
  hostId: z.string(),
  maxPlayers: z.number().int(),
  phase: z.enum(["LOBBY", "IN_PROGRESS", "FINISHED"]),
  players: z.array(playerSummarySchema),
  lastResult: lastResultSchema.nullable(),
  settings: roomSettingsSchema,
});

export const chooseCharacterSchema = z.object({ characterId: characterIdSchema });

export type PlayerSummary = z.infer<typeof playerSummarySchema>;
export type RoomSummary = z.infer<typeof roomSummarySchema>;
export type ChooseCharacterRequest = z.infer<typeof chooseCharacterSchema>;
export type Presence = z.infer<typeof presenceSchema>;
export type LastResult = z.infer<typeof lastResultSchema>;
