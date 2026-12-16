import { describe, expect, it } from "vitest";
import {
  autoDisprove,
  buildReplay,
  disprove,
  endTurn,
  makeAccusation,
  makeSuggestion,
  movePawn,
  reachableFor,
  rollDice,
  useSecretPassage,
  type Game,
} from "../src/index.js";
import { constRng, diceRng, pid, play, room, started, unwrap, withState } from "./helpers.js";

const red = pid("red");
const yellow = pid("yellow");
const white = pid("white");

/** Initial state of the scripted game: red in the kitchen, yellow in the conservatory, white in the hall. */
function setup(): Game {
  const g = withState(started(["red", "yellow", "white"]), {
    pawns: { red: room("kitchen"), yellow: room("conservatory"), white: room("hall") },
    hands: { [red]: ["rope", "green"], [yellow]: ["study", "dagger"], [white]: ["blue", "hall"] },
    envelope: { suspect: "purple", weapon: "candlestick", room: "ballroom" },
    roomCards: { study: "wrench", lounge: "library" },
  });
  const p = play(g);
  return withState(g, { initial: { pawns: p.pawns, weapons: p.weapons } });
}

/**
 * Events: 0 game_started, 1 passage_used (red → study), 2 suggested (red: white + dagger),
 * 3 card_shown (yellow → red), 4 turn_ended, 5 passage_used (yellow → lounge),
 * 6 suggested (yellow: red + rope), 7 cannot_disprove (white), 8 disprove_timed_out (red),
 * 9 card_shown (red → yellow), 10 turn_ended, 11 accused (white, wrong), 12 turn_ended,
 * 13 accused (red, correct), 14 game_won.
 */
function finished(): Game {
  let g = setup();
  g = unwrap(useSecretPassage(g, red));
  g = unwrap(makeSuggestion(g, red, "white", "dagger"));
  g = unwrap(disprove(g, yellow, "dagger"));
  g = unwrap(endTurn(g, red));
  g = unwrap(useSecretPassage(g, yellow));
  g = unwrap(makeSuggestion(g, yellow, "red", "rope"));
  g = unwrap(autoDisprove(g, constRng(0), "timeout"));
  g = unwrap(endTurn(g, yellow));
  g = unwrap(makeAccusation(g, white, { suspect: "green", weapon: "rope", room: "study" }));
  g = unwrap(makeAccusation(g, red, { suspect: "purple", weapon: "candlestick", room: "ballroom" }));
  expect(g.phase).toBe("FINISHED");
  return g;
}

const replayOf = (g: Game) => buildReplay({ play: play(g), players: g.players });

describe("buildReplay", () => {
  it("has one frame per event plus the initial one", () => {
    const g = finished();
    const replay = replayOf(g);
    expect(play(g).events).toHaveLength(15);
    expect(replay.frames).toHaveLength(play(g).events.length + 1);
    expect(replay.hands).toEqual(play(g).hands);
    expect(replay.envelope).toEqual(play(g).envelope);
    expect(replay.roomCards).toEqual(play(g).roomCards);
  });

  it("frame 0 equals the initial positions", () => {
    const g = finished();
    const [first] = replayOf(g).frames;
    expect(first?.pawns).toEqual(play(g).initial.pawns);
    expect(first?.weapons).toEqual(play(g).initial.weapons);
    expect(first?.eliminated).toEqual([]);
    expect(first?.shownCardId).toBeNull();
  });

  it("moves, passages and summons move pawns and weapons", () => {
    const frames = replayOf(finished()).frames;
    expect(frames[2]?.pawns.red).toEqual(room("study"));
    // red's suggestion summons white and the dagger to the study
    expect(frames[2]?.pawns.white).toEqual(room("hall"));
    expect(frames[3]?.pawns.white).toEqual(room("study"));
    expect(frames[3]?.weapons.dagger).toBe("study");
    expect(frames[6]?.pawns.yellow).toEqual(room("lounge"));
    expect(frames[7]?.pawns.red).toEqual(room("lounge"));
    expect(frames[7]?.weapons.rope).toBe("lounge");
    expect(frames.at(-1)?.pawns.red).toEqual(room("lounge"));

    let g = unwrap(rollDice(started(["red", "white"]), red, diceRng(3, 4)));
    const to = reachableFor(g, red)[0];
    if (!to) throw new Error("no reachable location");
    g = unwrap(movePawn(g, red, to));
    const moved = replayOf(g).frames;
    expect(moved).toHaveLength(4);
    expect(moved[3]?.pawns.red).toEqual(to);
  });

  it("card_shown frames carry the shown card in reveal order", () => {
    const frames = replayOf(finished()).frames;
    expect(frames[4]?.shownCardId).toBe("dagger");
    expect(frames[9]?.shownCardId).toBeNull(); // disprove_timed_out
    expect(frames[10]?.shownCardId).toBe("rope");
    const shown = frames.filter((f) => f.shownCardId !== null).map((f) => f.shownCardId);
    expect(shown).toEqual(["dagger", "rope"]);
  });

  it("known grows with hand, shown cards and peeked room cards", () => {
    const frames = replayOf(finished()).frames;
    const known = (n: number, p: typeof red) => frames[n]?.known[p];
    expect(known(0, red)).toEqual(["green", "rope"]);
    expect(known(1, red)).toEqual(["green", "rope"]);
    // red enters the study (room card: wrench)
    expect(known(2, red)).toEqual(["green", "rope", "wrench"]);
    expect(known(4, red)).toEqual(["green", "dagger", "rope", "wrench"]);
    // white is summoned to the study by red's suggestion
    expect(known(2, white)).toEqual(["blue", "hall"]);
    expect(known(3, white)).toEqual(["blue", "wrench", "hall"]);
    // yellow enters the lounge (room card: library), red is summoned there one step later
    expect(known(5, yellow)).toEqual(["dagger", "study"]);
    expect(known(6, yellow)).toEqual(["dagger", "library", "study"]);
    expect(known(6, red)).toEqual(["green", "dagger", "rope", "wrench"]);
    expect(known(7, red)).toEqual(["green", "dagger", "rope", "wrench", "library"]);
    expect(known(10, yellow)).toEqual(["dagger", "rope", "library", "study"]);
    expect(frames.at(-1)?.known[red]).toEqual(["green", "dagger", "rope", "wrench", "library"]);
  });

  it("wrong accusation marks the player eliminated from that frame on", () => {
    const frames = replayOf(finished()).frames;
    expect(frames[11]?.eliminated).toEqual([]);
    expect(frames[12]?.eliminated).toEqual([white]);
    expect(frames.at(-1)?.eliminated).toEqual([white]);
  });

  it("frames carry the active player and the roll of the current turn", () => {
    const frames = replayOf(finished()).frames;
    expect(frames[0]?.activePlayerId).toBeNull();
    expect(frames[1]?.activePlayerId).toBe(red);
    expect(frames[4]?.activePlayerId).toBe(red);
    expect(frames[5]?.activePlayerId).toBe(yellow); // after turn_ended
    expect(frames[11]?.activePlayerId).toBe(white);
    expect(frames[13]?.activePlayerId).toBe(red); // white eliminated, wraps to red

    let g = unwrap(rollDice(started(["red", "white"]), red, diceRng(3, 4)));
    const to = reachableFor(g, red)[0];
    if (!to) throw new Error("no reachable location");
    g = unwrap(movePawn(g, red, to));
    g = unwrap(endTurn(g, red));
    const rolled = replayOf(g).frames;
    expect(rolled[1]?.lastRoll).toBeNull();
    expect(rolled[2]?.lastRoll).toEqual([3, 4]);
    expect(rolled[3]?.lastRoll).toEqual([3, 4]);
    expect(rolled[4]?.lastRoll).toBeNull();
    expect(rolled[4]?.activePlayerId).toBe(white);
  });
});
