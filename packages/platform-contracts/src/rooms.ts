import { z } from "zod";
import { gameIdSchema } from "./games.js";
import { playerNameSchema, roomCodeSchema, sessionSchema } from "./session.js";

/** Every room member is a player or a spectator (same values as game-sdk `MemberRole`). */
export const memberRoleSchema = z.enum(["player", "spectator"]);

export const roomVisibilities = ["private", "public"] as const;

/** Room settings (host only, any time). */
export const roomSettingsSchema = z.object({
  visibility: z.enum(roomVisibilities),
  /** Whether spectators may join once a game is selected. */
  allowSpectators: z.boolean(),
});
export const DEFAULT_ROOM_SETTINGS: RoomSettings = { visibility: "private", allowSpectators: true };
export const updateRoomSettingsSchema = roomSettingsSchema.partial();

/**
 * online  – at least one connected socket;
 * offline – disconnected for less than the grace period (30 s);
 * away    – disconnected longer (with a game the game decides what it means; otherwise removed).
 */
export const presenceSchema = z.enum(["online", "offline", "away"]);

export const memberSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  presence: presenceSchema,
});

export const roomSummarySchema = z.object({
  code: roomCodeSchema,
  hostId: z.string(),
  /** Selected game, or null (game picker). */
  game: gameIdSchema.nullable(),
  /** In join order (the order in which they are added to a new game session). */
  players: z.array(memberSummarySchema),
  spectators: z.array(memberSummarySchema),
  settings: roomSettingsSchema,
});

export const createRoomSchema = z.object({ playerName: playerNameSchema });

export const joinRoomSchema = z.object({
  playerName: playerNameSchema,
  roomCode: roomCodeSchema,
  role: memberRoleSchema.default("player"),
});

/** Response of GET /api/rooms/:code: what the join screen needs before joining. */
export const roomInfoSchema = z.object({
  code: roomCodeSchema,
  game: gameIdSchema.nullable(),
  playerCount: z.number().int(),
  /** From the game catalog; null without a game. */
  maxPlayers: z.number().int().nullable(),
  allowSpectators: z.boolean(),
});

/** Response of POST /api/rooms, POST /api/rooms/join and GET /api/rooms/:code/session. */
export const roomSessionResponseSchema = z.object({
  room: roomSummarySchema,
  session: sessionSchema,
});

export const kickPlayerSchema = z.object({ playerId: z.string() });
export const renamePlayerSchema = z.object({ name: playerNameSchema });
export const setRoleSchema = z.object({ role: memberRoleSchema });
export const selectGameSchema = z.object({ game: gameIdSchema });
/** Payload of `game:token`: the member's JWT for the selected game (ADR-22). */
export const gameTokenSchema = z.object({ game: gameIdSchema, token: z.string() });

export type MemberRole = z.infer<typeof memberRoleSchema>;
export type RoomVisibility = (typeof roomVisibilities)[number];
export type RoomSettings = z.infer<typeof roomSettingsSchema>;
export type UpdateRoomSettingsRequest = z.infer<typeof updateRoomSettingsSchema>;
export type Presence = z.infer<typeof presenceSchema>;
export type MemberSummary = z.infer<typeof memberSummarySchema>;
export type RoomSummary = z.infer<typeof roomSummarySchema>;
export type CreateRoomRequest = z.infer<typeof createRoomSchema>;
/** Request body; `role` may be omitted (defaults to "player"). */
export type JoinRoomRequest = z.input<typeof joinRoomSchema>;
export type RoomInfo = z.infer<typeof roomInfoSchema>;
export type RoomSessionResponse = z.infer<typeof roomSessionResponseSchema>;
export type KickPlayerRequest = z.infer<typeof kickPlayerSchema>;
export type RenamePlayerRequest = z.infer<typeof renamePlayerSchema>;
export type SetRoleRequest = z.infer<typeof setRoleSchema>;
export type SelectGameRequest = z.infer<typeof selectGameSchema>;
export type GameToken = z.infer<typeof gameTokenSchema>;
