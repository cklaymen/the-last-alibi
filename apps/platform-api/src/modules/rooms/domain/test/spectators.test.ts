// Copied in batch 07 / P3 from games/alibi/game (room rules removed from the game domain).
// Not compiled yet: P6 adapts it to the platform room model (imports, types, error codes).
import { describe, expect, it } from "vitest";
import {
  MAX_SPECTATORS,
  createGame,
  gameId,
  isMember,
  isSpectator,
  joinAsSpectator,
  joinGame,
  kickPlayer,
  makeAccusation,
  playerId,
  removePlayer,
  removeSpectator,
  renamePlayer,
  roomCode,
  setRole,
  startGame,
  updateSettings,
  type Game,
} from "../src/index.js";
import { codeOf, constRng, lobbyWith, pid, room, started, unwrap, withState } from "./helpers.js";

const spec = (n: string) => ({ id: playerId(`s_${n}`), name: n });

const withSpectator = (g: Game, n = "Watcher") => unwrap(joinAsSpectator(g, spec(n)));

describe("spectators", () => {
  it("joins as spectator in the lobby even with allowSpectators off", () => {
    const g = unwrap(updateSettings(lobbyWith(["red", "blue"]), pid("red"), { allowSpectators: false }));
    const r = withSpectator(g);
    expect(r.spectators).toEqual([spec("Watcher")]);
    expect(isSpectator(r, spec("Watcher").id)).toBe(true);
    expect(isMember(r, spec("Watcher").id)).toBe(true);
    expect(isMember(r, pid("red"))).toBe(true);
    expect(isSpectator(r, pid("red"))).toBe(false);
    expect(isMember(r, playerId("nobody"))).toBe(false);
  });

  it("createGame starts with no spectators", () => {
    expect(createGame(gameId("g"), roomCode("R"), spec("h")).spectators).toEqual([]);
  });

  it("joins a running game as spectator only when allowSpectators is on", () => {
    const on = started(["red", "blue"]);
    expect(withSpectator(on).spectators).toHaveLength(1);
    const lobby = unwrap(updateSettings(lobbyWith(["red", "blue"]), pid("red"), { allowSpectators: false }));
    const off = unwrap(startGame(lobby, lobby.hostId, constRng(0)));
    expect(codeOf(joinAsSpectator(off, spec("W")))).toBe("SPECTATORS_DISABLED");
  });

  it("nobody joins a finished game", () => {
    const s = started(["red", "blue"]);
    const finished = unwrap(
      makeAccusation(withState(s, { pawns: { red: room("kitchen") } }), pid("red"), s.play!.envelope),
    );
    expect(codeOf(joinAsSpectator(finished, spec("W")))).toBe("GAME_NOT_IN_LOBBY");
  });

  it("rejects a member joining twice", () => {
    const g = withSpectator(lobbyWith(["red", "blue"]));
    expect(codeOf(joinAsSpectator(g, spec("Watcher")))).toBe("PLAYER_ALREADY_JOINED");
    expect(codeOf(joinAsSpectator(g, { id: pid("red"), name: "Other" }))).toBe("PLAYER_ALREADY_JOINED");
    expect(codeOf(joinGame(g, { id: spec("Watcher").id, name: "Other" }))).toBe("PLAYER_ALREADY_JOINED");
  });

  it("spectator limit is 20", () => {
    expect(MAX_SPECTATORS).toBe(20);
    let g = lobbyWith(["red", "blue"]);
    for (let i = 0; i < MAX_SPECTATORS; i++) g = withSpectator(g, `W${i}`);
    expect(codeOf(joinAsSpectator(g, spec("Extra")))).toBe("GAME_FULL");
  });

  it("name must be unique across players and spectators", () => {
    const g = withSpectator(lobbyWith(["red", "blue"]), "Watcher");
    expect(codeOf(joinAsSpectator(g, { id: playerId("x"), name: " RED " }))).toBe("NAME_TAKEN");
    expect(codeOf(joinGame(g, { id: playerId("x"), name: "watcher" }))).toBe("NAME_TAKEN");
    expect(codeOf(renamePlayer(g, pid("red"), "WATCHER"))).toBe("NAME_TAKEN");
    expect(codeOf(renamePlayer(g, spec("Watcher").id, "Blue"))).toBe("NAME_TAKEN");
  });

  it("spectator can rename", () => {
    const g = withSpectator(lobbyWith(["red", "blue"]));
    const r = unwrap(renamePlayer(g, spec("Watcher").id, " Eve "));
    expect(r.spectators).toEqual([{ id: spec("Watcher").id, name: "Eve" }]);
  });

  it("player becoming spectator frees the character", () => {
    const g = lobbyWith(["red", "blue"]);
    const r = unwrap(setRole(g, pid("blue"), "spectator"));
    expect(r.players.map((p) => p.id)).toEqual([pid("red")]);
    expect(r.spectators).toEqual([{ id: pid("blue"), name: "blue" }]);
    expect(r.hostId).toBe(pid("red"));
  });

  it("spectator becomes player only with a free seat", () => {
    const g = withSpectator(lobbyWith(["red", "blue"]));
    const r = unwrap(setRole(g, spec("Watcher").id, "player"));
    expect(r.spectators).toEqual([]);
    expect(r.players.at(-1)).toEqual(spec("Watcher"));
    const full = withSpectator(lobbyWith(["red", "yellow", "white", "green", "blue", "purple"]));
    expect(codeOf(setRole(full, spec("Watcher").id, "player"))).toBe("GAME_FULL");
  });

  it("same role is a no-op and unknown member is rejected", () => {
    const g = withSpectator(lobbyWith(["red", "blue"]));
    expect(unwrap(setRole(g, pid("red"), "player"))).toBe(g);
    expect(unwrap(setRole(g, spec("Watcher").id, "spectator"))).toBe(g);
    expect(codeOf(setRole(g, playerId("nobody"), "player"))).toBe("PLAYER_NOT_FOUND");
  });

  it("host keeps the host role when switching", () => {
    const g = lobbyWith(["red", "blue"]);
    const r = unwrap(setRole(g, pid("red"), "spectator"));
    expect(r.hostId).toBe(pid("red"));
    expect(unwrap(setRole(r, pid("red"), "player")).hostId).toBe(pid("red"));
  });

  it("role change only in the lobby", () => {
    const g = withSpectator(started(["red", "blue"]));
    expect(codeOf(setRole(g, pid("blue"), "spectator"))).toBe("GAME_NOT_IN_LOBBY");
    expect(codeOf(setRole(g, spec("Watcher").id, "player"))).toBe("GAME_NOT_IN_LOBBY");
  });

  it("host leaving as last player hands host to a spectator", () => {
    const g = withSpectator(lobbyWith(["red"]));
    const r = unwrap(removePlayer(g, pid("red")));
    expect(r.players).toEqual([]);
    expect(r.hostId).toBe(spec("Watcher").id);
  });

  it("spectator host leaving hands host to a player", () => {
    let g = withSpectator(lobbyWith(["red", "blue"]), "A");
    g = unwrap(setRole(g, pid("red"), "spectator"));
    const r = unwrap(removeSpectator(g, pid("red")));
    expect(r.hostId).toBe(pid("blue"));
  });

  it("spectator host leaving without players hands host to the next spectator", () => {
    let g = withSpectator(lobbyWith(["red"]), "A");
    g = unwrap(setRole(g, pid("red"), "spectator"));
    const r = unwrap(removeSpectator(g, pid("red")));
    expect(r.hostId).toBe(spec("A").id);
    expect(codeOf(removeSpectator(r, pid("red")))).toBe("PLAYER_NOT_FOUND");
  });

  it("host kicks a spectator during a game", () => {
    const g = withSpectator(started(["red", "blue"]));
    const r = unwrap(kickPlayer(g, pid("red"), spec("Watcher").id));
    expect(r.spectators).toEqual([]);
  });

  it("host still cannot kick a player during a game", () => {
    const g = started(["red", "blue"]);
    expect(codeOf(kickPlayer(g, pid("red"), pid("blue")))).toBe("GAME_NOT_IN_LOBBY");
  });

  it("startGame ignores spectators", () => {
    const g = withSpectator(lobbyWith(["red", "blue"]));
    const s = unwrap(startGame(g, g.hostId, constRng(0)));
    expect(s.play!.turnOrder).toHaveLength(2);
    expect(s.spectators).toHaveLength(1);
  });

  it("spectator host can start the game", () => {
    let g = withSpectator(lobbyWith(["red", "blue", "green"]));
    g = unwrap(setRole(g, pid("red"), "spectator"));
    const s = unwrap(startGame(g, pid("red"), constRng(0)));
    expect(s.play!.turnOrder).toEqual([pid("green"), pid("blue")]);
  });
});
