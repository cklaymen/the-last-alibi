import type { ErrorCode } from "@party-games/platform-contracts";

/** Error carrying a contract error code; translated to HTTP/ack by the transport layer. */
export class AppError extends Error {
  public constructor(public readonly code: ErrorCode) {
    super(code);
    this.name = "AppError";
  }
}

/** HTTP status for every error code (exhaustive). */
export const errorStatus: Readonly<Record<ErrorCode, number>> = {
  INVALID_PAYLOAD: 400,
  UNAUTHORIZED: 401,
  ROOM_NOT_FOUND: 404,
  NAME_TAKEN: 409,
  INTERNAL: 500,
  PLAYER_ALREADY_JOINED: 409,
  PLAYER_NOT_FOUND: 404,
  NOT_HOST: 403,
  CANNOT_KICK_SELF: 400,
  INVALID_SETTINGS: 400,
  SPECTATORS_DISABLED: 409,
  GAME_ALREADY_SELECTED: 409,
  GAME_FULL: 409,
  GAME_ALREADY_STARTED: 409,
};
