import { errorCodes, type GameId, type RoomInfo, type RoomSessionResponse } from "@party-games/platform-contracts";

/** platform-api on the page's origin (Vite proxy in dev, nginx in production). */
const apiUrl = "/api";

/** Failed request. `code` is a server ErrorCode, or "connect" for network failures. */
export class ApiError extends Error {
  constructor(readonly code: string, readonly status = 0) {
    super(code);
  }
}

function readCode(body: unknown): string {
  if (typeof body === "object" && body !== null && "code" in body) {
    const { code } = body as { code: unknown };
    if (typeof code === "string" && (errorCodes as readonly string[]).includes(code))
      return code;
  }
  return "INTERNAL";
}

async function request<T = RoomSessionResponse>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiUrl}${path}`, init);
  } catch {
    throw new ApiError("connect");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(readCode(body), response.status);
  return body as T;
}

const json = (body: object): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const roomsApi = {
  /** With `game` the room opens straight in that game. */
  create: (playerName: string, game?: GameId) => request("/rooms", json({ playerName, game })),
  /** Everyone joins as a spectator; a player is chosen in the game (e.g. a character). */
  join: (playerName: string, roomCode: string) => request("/rooms/join", json({ playerName, roomCode })),
  restore: (roomCode: string, token: string) =>
    request(`/rooms/${encodeURIComponent(roomCode)}/session`, {
      headers: { Authorization: `Bearer ${token}` },
    }),
  /**
   * What the join-by-link screen needs (GET /rooms/:code). Rejects with ApiError
   * "ROOM_NOT_FOUND" when the room does not exist.
   */
  info: (roomCode: string) => request<RoomInfo>(`/rooms/${encodeURIComponent(roomCode)}`),
};
