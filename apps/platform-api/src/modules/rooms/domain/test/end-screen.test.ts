// Copied in batch 07 / P3 from games/alibi/game (room rules removed from the game domain).
// Not compiled yet: P6 adapts it to the platform room model (imports, types, error codes).
import { describe, expect, it } from "vitest";
import {
  gameId,
  joinAsSpectator,
  makeAccusation,
  playerId,
  reassignHost,
  replaySource,
  returnToLobby,
  startGame,
  type Game,
} from "../src/index.js";
import { lobbyWith, pid, play, room, started, unwrap, withState } from "./helpers.js";

function finished(): Game {
  const g = withState(started(["red", "white"]), {
    pawns: { red: room("kitchen") },
    envelope: { suspect: "purple", weapon: "candlestick", room: "ballroom" },
  });
  return unwrap(makeAccusation(g, pid("red"), { suspect: "purple", weapon: "candlestick", room: "ballroom" }));
}

describe("end screen", () => {
  it("startGame stores initial positions", () => {
    const g = started(["red", "white"]);
    expect(play(g).initial).toEqual({ pawns: play(g).pawns, weapons: play(g).weapons });
    expect(g.lastPlay).toBeNull();
  });

  it("returnToLobby keeps lastPlay and startGame clears it", () => {
    const done = finished();
    const lobby = unwrap(returnToLobby(done, done.hostId, gameId("g2")));
    expect(lobby.lastPlay).toEqual({ play: done.play, players: done.players });
    const again = unwrap(startGame(lobby, lobby.hostId, () => 0));
    expect(again.lastPlay).toBeNull();
  });

  it("replaySource is null during a game", () => {
    expect(replaySource(lobbyWith(["red", "white"]))).toBeNull();
    expect(replaySource(started(["red", "white"]))).toBeNull();
    const done = finished();
    expect(replaySource(done)).toEqual({ play: done.play, players: done.players });
    const lobby = unwrap(returnToLobby(done, done.hostId, gameId("g2")));
    expect(replaySource(lobby)).toEqual(lobby.lastPlay);
    const next = unwrap(startGame({ ...lobby }, lobby.hostId, () => 0));
    expect(replaySource(next)).toBeNull();
  });

  it("reassignHost moves host to the first present player, then spectator", () => {
    const spectator = playerId("s1");
    const g = unwrap(joinAsSpectator(lobbyWith(["red", "white", "blue"]), { id: spectator, name: "Zed" }));
    expect(reassignHost(g, []).hostId).toBe(pid("red"));
    expect(reassignHost(g, [pid("white")]).hostId).toBe(pid("red"));
    expect(reassignHost(g, [pid("red")]).hostId).toBe(pid("white"));
    expect(reassignHost(g, [pid("red"), pid("white")]).hostId).toBe(pid("blue"));
    expect(reassignHost(g, [pid("red"), pid("white"), pid("blue")]).hostId).toBe(spectator);
    expect(reassignHost(g, [pid("red"), pid("white"), pid("blue"), spectator]).hostId).toBe(pid("red"));
  });
});
