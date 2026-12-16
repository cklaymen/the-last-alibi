import type { APIRequestContext } from "@playwright/test";
import { ALIBI_API_URL } from "./urls.js";

type Location =
  | { kind: "cell"; position: { row: number; col: number } }
  | { kind: "room"; roomId: string };

export interface Scenario {
  envelope?: { suspect: string; weapon: string; room: string };
  hands?: Record<string, string[]>;
  pawns?: Record<string, Location>;
  dice?: [number, number][];
  activePlayer?: string;
}

/**
 * Sets up game state through alibi's test API (ENABLE_TEST_API=1). The room code is the
 * game's session id; players are referenced by their nicknames.
 */
export async function applyScenario(request: APIRequestContext, code: string, scenario: Scenario): Promise<void> {
  const response = await request.post(`${ALIBI_API_URL}/games/alibi/api/testing/sessions/${code}/scenario`, {
    data: scenario,
  });
  if (!response.ok()) throw new Error(`scenario failed: ${response.status()} ${await response.text()}`);
}

/** Envelope + 3-player deal (partitions all 21 cards). */
export const ENVELOPE = { suspect: "purple", weapon: "wrench", room: "study" };
export const HANDS_3 = {
  Ada: ["red", "yellow", "candlestick", "kitchen", "ballroom", "conservatory"],
  Bob: ["white", "green", "dagger", "lead_pipe", "dining_room", "billiard_room"],
  Cyd: ["blue", "revolver", "rope", "library", "lounge", "hall"],
};
