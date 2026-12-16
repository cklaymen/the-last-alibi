import { z } from "zod";

/** Every error the platform API can report (the shell translates them). */
export const errorCodes = [
  // transport / session
  "INVALID_PAYLOAD",
  "UNAUTHORIZED",
  "ROOM_NOT_FOUND",
  "NAME_TAKEN",
  "INTERNAL",
  // rooms
  "PLAYER_ALREADY_JOINED",
  "PLAYER_NOT_FOUND",
  "NOT_HOST",
  "CANNOT_KICK_SELF",
  "INVALID_SETTINGS",
  "SPECTATORS_DISABLED",
  "GAME_ALREADY_SELECTED",
  // refusals of the game (game-sdk `gameRefusalCodes`)
  "GAME_FULL",
  "GAME_ALREADY_STARTED",
] as const;

export const errorCodeSchema = z.enum(errorCodes);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

/** Body of every non-2xx HTTP response. */
export const errorResponseSchema = z.object({ code: errorCodeSchema });
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

/** Ack of every socket command. */
export type CommandResult = { ok: true } | { ok: false; code: ErrorCode };
