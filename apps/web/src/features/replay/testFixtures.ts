/** Test-only replay builder (imported by *.test.tsx files only). */
import type { ReplayFrame, ReplayResponse } from "@mystery-game/contracts";
import { makeGame } from "../game/testFixtures.js";

const start = makeGame();

function frame(overrides: Partial<ReplayFrame> = {}): ReplayFrame {
  return {
    pawns: start.pawns,
    weapons: start.weapons,
    eliminated: [],
    activePlayerId: "p1",
    lastRoll: null,
    shownCardId: null,
    known: { p1: ["green", "rope", "hall"], p2: ["white", "dagger"], p3: ["blue"] },
    ...overrides,
  };
}

/** Finished 3-player game: p1 suggests, p2 shows the Dagger, p1 accuses correctly. */
export function makeReplay(): ReplayResponse {
  const events: ReplayResponse["game"]["events"] = [
    { seq: 0, event: { type: "game_started", firstPlayerId: "p1" } },
    { seq: 1, event: { type: "moved", playerId: "p1", to: { kind: "room", roomId: "kitchen" } } },
    { seq: 2, event: { type: "suggested", playerId: "p1", suggestion: { suspect: "white", weapon: "dagger", room: "kitchen" } } },
    { seq: 3, event: { type: "card_shown", playerId: "p2", toPlayerId: "p1" } },
    { seq: 4, event: { type: "accused", playerId: "p1", accusation: { suspect: "purple", weapon: "wrench", room: "study" }, correct: true } },
    { seq: 5, event: { type: "game_won", playerId: "p1", reason: "ACCUSATION" } },
  ];
  const inKitchen = start.pawns.map((p) =>
    p.characterId === "red" ? { ...p, location: { kind: "room" as const, roomId: "kitchen" as const } } : p,
  );
  const known = { p1: ["green", "rope", "hall", "dagger"], p2: ["white", "dagger"], p3: ["blue"] } as ReplayFrame["known"];
  const final = makeGame({
    status: "FINISHED",
    pawns: inKitchen,
    events,
    winner: { playerId: "p1", reason: "ACCUSATION" },
    envelope: { suspect: "purple", weapon: "wrench", room: "study" },
  });
  return {
    game: final,
    hands: {
      p1: ["green", "rope", "hall"],
      p2: ["white", "dagger"],
      p3: ["blue"],
    },
    envelope: { suspect: "purple", weapon: "wrench", room: "study" },
    roomCards: [{ roomId: "kitchen", cardId: "red" }],
    frames: [
      frame({ activePlayerId: null }),
      frame(),
      frame({ pawns: inKitchen }),
      frame({ pawns: inKitchen }),
      frame({ pawns: inKitchen, shownCardId: "dagger", known }),
      frame({ pawns: inKitchen, known }),
      frame({ pawns: inKitchen, known }),
    ],
  };
}
