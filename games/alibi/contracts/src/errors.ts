import { z } from "zod";

/** Every error the server can report. The web translates `errors.<code>`. */
export const errorCodes = [
  // transport / session
  "INVALID_PAYLOAD",
  "UNAUTHORIZED",
  "ROOM_NOT_FOUND",
  "INTERNAL",
  // domain (mirror of GameErrorCode in @mystery-game/game)
  "GAME_FULL",
  "GAME_ALREADY_STARTED",
  "PLAYER_NOT_FOUND",
  "CHARACTER_TAKEN",
  "NOT_HOST",
  "NOT_ENOUGH_PLAYERS",
  "CHARACTER_REQUIRED",
  "GAME_NOT_IN_LOBBY",
  "GAME_NOT_FINISHED",
  "GAME_NOT_IN_PROGRESS",
  "NOT_YOUR_TURN",
  "PLAYER_ELIMINATED",
  "DISPROVE_PENDING",
  "ALREADY_ROLLED",
  "ALREADY_MOVED",
  "NOT_ROLLED",
  "UNREACHABLE",
  "NO_SECRET_PASSAGE",
  "CANNOT_SUGGEST",
  "NOT_YOUR_DISPROVE",
  "CARD_NOT_MATCHING",
  "NOT_IN_ROOM",
  "WRONG_ROOM",
  "ACCUSE_AFTER_SUGGESTION_DISABLED",
  "ALREADY_SUGGESTED",
  "INVALID_SETTINGS",
  "NOT_A_PLAYER",
  "REPLAY_NOT_AVAILABLE",
] as const;

export const errorCodeSchema = z.enum(errorCodes);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

/** Body of every non-2xx HTTP response. */
export const errorResponseSchema = z.object({ code: errorCodeSchema });
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

/** Ack of every socket command. */
export type CommandResult = { ok: true } | { ok: false; code: ErrorCode };
