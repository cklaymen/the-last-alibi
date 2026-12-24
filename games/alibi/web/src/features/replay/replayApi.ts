import { errorCodes, type ReplayResponse } from "@mystery-game/contracts";

/** HTTP base of the alibi API on the page's origin (Vite proxy in dev, nginx in production). */
const API_URL = "/games/alibi/api";

/** Failed request. `code` is a server ErrorCode, or "connect" for network failures. */
export class ApiError extends Error {
  constructor(readonly code: string, readonly status = 0) {
    super(code);
  }
}

function readCode(body: unknown): string {
  if (typeof body === "object" && body !== null && "code" in body) {
    const { code } = body as { code: unknown };
    if (typeof code === "string" && (errorCodes as readonly string[]).includes(code)) return code;
  }
  return "INTERNAL";
}

/** Last finished game with everything revealed (GET /sessions/:id/replay, any member's token). */
export async function fetchReplay(sessionId: string, token: string): Promise<ReplayResponse> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/sessions/${encodeURIComponent(sessionId)}/replay`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new ApiError("connect");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(readCode(body), response.status);
  return body as ReplayResponse;
}
