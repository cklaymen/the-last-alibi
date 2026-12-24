import { describe, expect, it } from "vitest";
import { replayView } from "./replayView.js";
import { makeReplay } from "./testFixtures.js";

describe("replayView", () => {
  it("step 0 shows initial positions and no events", () => {
    const replay = makeReplay();
    const view = replayView(replay, 0);
    expect(view.pawns).toEqual(replay.frames[0]!.pawns);
    expect(view.weapons).toEqual(replay.frames[0]!.weapons);
    expect(view.events).toEqual([]);
    expect(view.timer).toBeNull();
    expect(view.turn.pendingSuggestion).toBeNull();
  });

  it("last step equals the final state", () => {
    const replay = makeReplay();
    const last = replay.frames.length - 1;
    expect(replayView(replay, last)).toEqual({
      ...replay.game,
      timer: null,
      turn: { ...replay.game.turn, pendingSuggestion: null },
    });
  });

  it("takes eliminated players, the active player and the roll from the frame", () => {
    const replay = makeReplay();
    replay.frames[2] = { ...replay.frames[2]!, eliminated: ["p2"], activePlayerId: "p3", lastRoll: [2, 5] };
    const view = replayView(replay, 2);
    expect(view.players.map((p) => p.eliminated)).toEqual([false, true, false]);
    expect(view.turn.playerId).toBe("p3");
    expect(view.turn.dice).toEqual([2, 5]);
    expect(view.status).toBe("IN_PROGRESS");
    expect(view.events).toEqual(replay.game.events.slice(0, 2));
  });
});
