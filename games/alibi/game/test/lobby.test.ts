import { describe, expect, it } from "vitest";
import {
  DEFAULT_ROOM_SETTINGS,
  addPlayer,
  chooseCharacter,
  createGame,
  gameId,
  makeAccusation,
  playerId,
  removePlayer,
  renamePlayer,
  returnToLobby,
  endGame,
  sessionId,
  setHost,
  startGame,
  type Game,
} from "../src/index.js";
import { codeOf, constRng, lobbyWith, pid, room, started, unwrap, withState } from "./helpers.js";

const host = playerId("h");

function finishedGame(chars: Parameters<typeof started>[0] = ["red", "blue"]): Game {
  const s = started(chars);
  const inRoom = withState(s, { pawns: { red: room("kitchen") } });
  return unwrap(makeAccusation(inRoom, pid("red"), s.play!.envelope));
}

describe("lobby", () => {
  it("createGame starts in LOBBY without players", () => {
    const g = createGame(sessionId("R"), host);
    expect(g).toEqual({
      id: "R",
      sessionId: "R",
      hostId: "h",
      maxPlayers: 6,
      phase: "LOBBY",
      players: [],
      left: [],
      play: null,
      lastResult: null,
      lastPlay: null,
      settings: DEFAULT_ROOM_SETTINGS,
    });
  });

  it("addPlayer adds players in order; an existing player is a no-op", () => {
    const g = unwrap(addPlayer(createGame(sessionId("R"), host), { id: host, nick: "Host" }));
    expect(g.players).toEqual([{ id: host, name: "Host" }]);
    expect(unwrap(addPlayer(g, { id: host, nick: "Other" }))).toBe(g);
  });

  it("addPlayer refuses a full game and a started game", () => {
    let g = createGame(sessionId("R"), host);
    for (let i = 0; i < 6; i++) g = unwrap(addPlayer(g, { id: playerId(`p${i}`), nick: `P${i}` }));
    expect(codeOf(addPlayer(g, { id: playerId("x"), nick: "X" }))).toBe("GAME_FULL");
    expect(codeOf(addPlayer(started(["red", "blue"]), { id: playerId("x"), nick: "X" }))).toBe(
      "GAME_ALREADY_STARTED",
    );
    expect(codeOf(addPlayer(finishedGame(), { id: playerId("x"), nick: "X" }))).toBe(
      "GAME_ALREADY_STARTED",
    );
  });

  it("addPlayer does not mutate the original game", () => {
    const g = createGame(sessionId("R"), host);
    unwrap(addPlayer(g, { id: playerId("x"), nick: "X" }));
    expect(g.players).toHaveLength(0);
  });

  it("chooseCharacter assigns, allows re-choosing own and switching, rejects taken", () => {
    let g = lobbyWith(["red", "blue"]);
    expect(g.players.map((p) => p.characterId)).toEqual(["red", "blue"]);
    expect(codeOf(chooseCharacter(g, pid("blue"), "red"))).toBe("CHARACTER_TAKEN");
    expect(codeOf(chooseCharacter(g, pid("red"), "red"))).toBe("OK");
    g = unwrap(chooseCharacter(g, pid("red"), "green"));
    expect(g.players[0]?.characterId).toBe("green");
    expect(codeOf(chooseCharacter(g, pid("blue"), "red"))).toBe("OK");
    expect(codeOf(chooseCharacter(g, playerId("nobody"), "white"))).toBe("PLAYER_NOT_FOUND");
    expect(codeOf(chooseCharacter(started(["red", "blue"]), pid("red"), "white"))).toBe(
      "GAME_NOT_IN_LOBBY",
    );
  });

  it("renamePlayer changes the name in any phase", () => {
    const s = started(["red", "blue"]);
    const r = unwrap(renamePlayer(s, pid("red"), "  Ada  "));
    expect(r.players.find((p) => p.id === pid("red"))?.name).toBe("Ada");
    expect(codeOf(renamePlayer(r, playerId("nobody"), "Zed"))).toBe("PLAYER_NOT_FOUND");
  });

  it("setHost sets any member as host, also a non-player", () => {
    const g = lobbyWith(["red", "blue"]);
    expect(setHost(g, pid("blue")).hostId).toBe(pid("blue"));
    const spectatorHost = setHost(g, playerId("spectator"));
    expect(spectatorHost.hostId).toBe("spectator");
    expect(unwrap(startGame(spectatorHost, playerId("spectator"), constRng(0))).phase).toBe("IN_PROGRESS");
  });

  it("removePlayer in the lobby removes the player for any reason; the host stays", () => {
    const l = lobbyWith(["red", "blue", "green"]);
    for (const reason of ["left", "kicked", "spectate"] as const) {
      const r = unwrap(removePlayer(l, l.hostId, reason));
      expect(r.players.map((p) => p.id)).toEqual([pid("blue"), pid("green")]);
      expect(r.hostId).toBe(l.hostId);
      expect(r.left).toEqual([]);
    }
    expect(codeOf(removePlayer(l, playerId("nobody"), "left"))).toBe("PLAYER_NOT_FOUND");
  });

  it("removePlayer during play: left = permanently away, other reasons refused", () => {
    const s = started(["red", "blue"]);
    expect(codeOf(removePlayer(s, pid("blue"), "kicked"))).toBe("GAME_ALREADY_STARTED");
    expect(codeOf(removePlayer(s, pid("blue"), "spectate"))).toBe("GAME_ALREADY_STARTED");
    expect(codeOf(removePlayer(s, playerId("nobody"), "left"))).toBe("PLAYER_NOT_FOUND");
    const r = unwrap(removePlayer(s, pid("blue"), "left"));
    expect(r.players).toEqual(s.players);
    expect(r.left).toEqual([pid("blue")]);
    expect(unwrap(removePlayer(r, pid("blue"), "left")).left).toEqual([pid("blue")]);
    const f = finishedGame();
    expect(unwrap(removePlayer(f, pid("blue"), "left")).left).toEqual([pid("blue")]);
    expect(codeOf(removePlayer(f, pid("blue"), "kicked"))).toBe("GAME_ALREADY_STARTED");
  });

  it("returnToLobby: a finished game goes back to the lobby with the last result", () => {
    const s = started(["red", "blue"]);
    expect(codeOf(returnToLobby(s, s.hostId, gameId("g2")))).toBe("GAME_NOT_FINISHED");
    const finished = finishedGame();
    const guest = finished.players.find((p) => p.id !== finished.hostId)!.id;
    expect(codeOf(returnToLobby(finished, guest, gameId("g2")))).toBe("NOT_HOST");
    const r = unwrap(returnToLobby(finished, finished.hostId, gameId("g2")));
    expect(r.id).toBe("g2");
    expect(r.phase).toBe("LOBBY");
    expect(r.play).toBeNull();
    expect(r.players).toEqual(s.players);
    expect(r.lastResult).toEqual({
      winnerId: pid("red"),
      winnerName: s.players.find((p) => p.id === pid("red"))!.name,
      reason: "ACCUSATION",
      envelope: finished.play!.envelope,
    });
  });

  it("returnToLobby drops the players who left during play", () => {
    const f = unwrap(removePlayer(finishedGame(["red", "blue", "green"]), pid("blue"), "left"));
    const r = unwrap(returnToLobby(f, f.hostId, gameId("g2")));
    expect(r.players.map((p) => p.id)).toEqual([pid("red"), pid("green")]);
    expect(r.left).toEqual([]);
    expect(r.lastPlay?.players).toEqual(f.players);
  });

  it("endGame: the host ends a running game; back to the lobby with the same players and characters, no last result", () => {
    const first = finishedGame(["red", "blue", "green"]);
    const afterFirst = unwrap(returnToLobby(first, first.hostId, gameId("g1")));
    const second = unwrap(startGame(afterFirst, afterFirst.hostId, constRng(0)));
    const s = unwrap(removePlayer(second, pid("green"), "left"));
    const r = unwrap(endGame(s, s.hostId, gameId("g2")));
    expect(r.id).toBe("g2");
    expect(r.phase).toBe("LOBBY");
    expect(r.play).toBeNull();
    expect(r.players).toEqual(s.players.filter((p) => p.id !== pid("green")));
    expect(r.left).toEqual([]);
    expect(afterFirst.lastResult).not.toBeNull();
    expect(r.lastResult).toBeNull();
    expect(r.lastPlay).toBeNull();
  });

  it("endGame: only the host, only while in progress", () => {
    const s = started(["red", "blue"]);
    const guest = s.players.find((p) => p.id !== s.hostId)!.id;
    expect(codeOf(endGame(s, guest, gameId("g2")))).toBe("NOT_HOST");
    const lobby = lobbyWith(["red", "blue"]);
    expect(codeOf(endGame(lobby, lobby.hostId, gameId("g2")))).toBe("GAME_NOT_IN_PROGRESS");
    const finished = finishedGame();
    expect(codeOf(endGame(finished, finished.hostId, gameId("g2")))).toBe("GAME_NOT_IN_PROGRESS");
  });
});
