import type { APIRequestContext } from "@playwright/test";
import {
  DEV_PLATFORM_SECRET,
  type CreateTestSessionResponse,
  type SessionEvent,
  type SessionPlayer,
} from "@party-games/game-sdk";
import { API_URL } from "./urls.js";

export { API_URL };

async function post(request: APIRequestContext, path: string, data: object, auth = false) {
  const response = await request.post(`${API_URL}${path}`, {
    data,
    ...(auth ? { headers: { Authorization: `Bearer ${DEV_PLATFORM_SECRET}` } } : {}),
  });
  if (!response.ok()) throw new Error(`POST ${path} failed: ${response.status()} ${await response.text()}`);
  return response;
}

/** Test session with players "Player N" (the first one is the host) and spectators (ENABLE_TEST_API=1). */
export async function createSession(
  request: APIRequestContext,
  players: number,
  spectators = 0,
): Promise<CreateTestSessionResponse> {
  const response = await post(request, "/testing/sessions", { players, spectators });
  return (await response.json()) as CreateTestSessionResponse;
}

/** What the platform would send: a session event (with the dev platform secret). */
export async function sessionEvent(request: APIRequestContext, sessionId: string, event: SessionEvent): Promise<void> {
  await post(request, `/sessions/${sessionId}/events`, event, true);
}

/** What the platform would do when someone joins the room as a player. */
export async function addPlayer(request: APIRequestContext, sessionId: string, player: SessionPlayer): Promise<void> {
  await post(request, `/sessions/${sessionId}/players`, player, true);
}

type Location =
  | { kind: "cell"; position: { row: number; col: number } }
  | { kind: "room"; roomId: string };

export interface Scenario {
  envelope?: { suspect: string; weapon: string; room: string };
  hands?: Record<string, string[]>;
  pawns?: Record<string, Location>;
  weapons?: Record<string, string>;
  dice?: [number, number][];
  activePlayer?: string;
  summonedTo?: Record<string, string>;
  settings?: Record<string, unknown>;
  roomCards?: Record<string, string>;
  timeLimitsMs?: { turn?: number; disprove?: number };
}

/** Sets up game state through the test-only API (ENABLE_TEST_API=1). */
export async function applyScenario(
  request: APIRequestContext,
  code: string,
  scenario: Scenario,
): Promise<void> {
  await post(request, `/testing/sessions/${code}/scenario`, scenario);
}

export const room = (roomId: string): Location => ({ kind: "room", roomId });
export const cell = (row: number, col: number): Location => ({
  kind: "cell",
  position: { row, col },
});

/** Envelope + 3-player deal used by most scenarios (partitions all 21 cards). */
export const ENVELOPE = { suspect: "purple", weapon: "wrench", room: "study" };
export const HANDS_3 = {
  Ada: ["red", "yellow", "candlestick", "kitchen", "ballroom", "conservatory"],
  Bob: ["white", "green", "dagger", "lead_pipe", "dining_room", "billiard_room"],
  Cyd: ["blue", "revolver", "rope", "library", "lounge", "hall"],
};
export const HANDS_2 = {
  Ada: [...HANDS_3.Ada, "blue", "revolver", "rope"],
  Bob: [...HANDS_3.Bob, "library", "lounge", "hall"],
};
