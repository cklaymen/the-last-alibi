import { z } from "zod";
import { characterIdSchema } from "../ids.js";
import { tripleSchema } from "../game/index.js";
import { roomSettingsSchema } from "../settings/index.js";
import { playerNameSchema, roomCodeSchema, sessionSchema } from "../session/index.js";

export const createRoomSchema = z.object({ playerName: playerNameSchema });

/** Every room member is a player or a spectator (public state only). */
export const memberRoleSchema = z.enum(["player", "spectator"]);

export const joinRoomSchema = z.object({
  playerName: playerNameSchema,
  roomCode: roomCodeSchema,
  role: memberRoleSchema.default("player"),
});

/**
 * online  – at least one connected socket;
 * offline – disconnected for less than the grace period (30 s);
 * away    – disconnected longer (only during a game: turns are skipped and
 *           the server shows cards for them; in the lobby they are removed).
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
  code: roomCodeSchema,
  hostId: z.string(),
  maxPlayers: z.number().int(),
  phase: z.enum(["LOBBY", "IN_PROGRESS", "FINISHED"]),
  players: z.array(playerSummarySchema),
  spectators: z.array(playerSummarySchema),
  lastResult: lastResultSchema.nullable(),
  settings: roomSettingsSchema,
});

/** Response of GET /rooms/:code: what the join screen needs before joining. */
export const roomInfoSchema = z.object({
  code: roomCodeSchema,
  phase: z.enum(["LOBBY", "IN_PROGRESS", "FINISHED"]),
  playerCount: z.number().int(),
  maxPlayers: z.number().int(),
  allowSpectators: z.boolean(),
});

/** Response of POST /rooms, POST /rooms/join and GET /rooms/:code/session. */
export const roomSessionResponseSchema = z.object({
  room: roomSummarySchema,
  session: sessionSchema,
});

export const chooseCharacterSchema = z.object({ characterId: characterIdSchema });
export const kickPlayerSchema = z.object({ playerId: z.string() });
export const renamePlayerSchema = z.object({ name: playerNameSchema });
export const setRoleSchema = z.object({ role: memberRoleSchema });

export type CreateRoomRequest = z.infer<typeof createRoomSchema>;
/** Request body; `role` may be omitted (defaults to "player"). */
export type JoinRoomRequest = z.input<typeof joinRoomSchema>;
export type PlayerSummary = z.infer<typeof playerSummarySchema>;
export type RoomSummary = z.infer<typeof roomSummarySchema>;
export type RoomSessionResponse = z.infer<typeof roomSessionResponseSchema>;
export type ChooseCharacterRequest = z.infer<typeof chooseCharacterSchema>;
export type KickPlayerRequest = z.infer<typeof kickPlayerSchema>;
export type RenamePlayerRequest = z.infer<typeof renamePlayerSchema>;
export type Presence = z.infer<typeof presenceSchema>;
export type LastResult = z.infer<typeof lastResultSchema>;
export type MemberRole = z.infer<typeof memberRoleSchema>;
export type RoomInfo = z.infer<typeof roomInfoSchema>;
export type SetRoleRequest = z.infer<typeof setRoleSchema>;
