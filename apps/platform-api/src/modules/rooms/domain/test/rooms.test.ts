// Room rules moved from the alibi domain (batch 07, ADR-22); the player limit is the game's now.
import { describe, expect, it } from "vitest";
import { DEFAULT_ROOM_SETTINGS } from "@party-games/platform-contracts";
import {
  MAX_SPECTATORS,
  changeGame,
  createRoom,
  isMember,
  isSpectator,
  joinRoom,
  kickMember,
  reassignHost,
  removeMember,
  renameMember,
  selectGame,
  setRole,
  updateSettings,
  type Room,
  type RoomResult,
} from "../rooms.js";

const host = { id: "h", name: "Host" };
const m = (n: string) => ({ id: `id_${n}`, name: n });

function unwrap(r: RoomResult): Room {
  if (!r.ok) throw new Error(`expected ok, got ${r.code}`);
  return r.room;
}
const codeOf = (r: RoomResult): string => (r.ok ? "OK" : r.code);

/** Room with the host and the given players (all as players). */
function roomWith(names: string[], game: Room["game"] = "alibi"): Room {
  let room = createRoom("123456", host, game);
  for (const n of names) room = unwrap(joinRoom(room, m(n), "player"));
  return room;
}

describe("rooms", () => {
  it("createRoom has the host as the only player and default settings", () => {
    expect(createRoom("123456", host, null)).toEqual({
      code: "123456",
      hostId: "h",
      game: null,
      players: [host],
      spectators: [],
      settings: DEFAULT_ROOM_SETTINGS,
    });
  });

  it("joinRoom adds players in join order and rejects duplicates and taken names", () => {
    const r = roomWith(["A", "B"]);
    expect(r.players.map((p) => p.name)).toEqual(["Host", "A", "B"]);
    expect(codeOf(joinRoom(r, m("A"), "spectator"))).toBe("PLAYER_ALREADY_JOINED");
    expect(codeOf(joinRoom(r, { id: "x", name: " host " }, "player"))).toBe("NAME_TAKEN");
  });

  it("the platform has no player limit (the game decides)", () => {
    const r = roomWith(["A", "B", "C", "D", "E", "F", "G"]);
    expect(r.players).toHaveLength(8);
  });

  it("spectators: max 20, and with a game only when allowSpectators is on", () => {
    let r = roomWith([]);
    for (let i = 0; i < MAX_SPECTATORS; i++) r = unwrap(joinRoom(r, m(`W${i}`), "spectator"));
    expect(codeOf(joinRoom(r, m("Extra"), "spectator"))).toBe("GAME_FULL");
    const off = unwrap(updateSettings(roomWith([]), "h", { allowSpectators: false }));
    expect(codeOf(joinRoom(off, m("W"), "spectator"))).toBe("SPECTATORS_DISABLED");
    const noGame = unwrap(updateSettings(roomWith([], null), "h", { allowSpectators: false }));
    expect(unwrap(joinRoom(noGame, m("W"), "spectator")).spectators).toEqual([m("W")]);
  });

  it("isMember / isSpectator", () => {
    const r = unwrap(joinRoom(roomWith([]), m("W"), "spectator"));
    expect(isSpectator(r, m("W").id)).toBe(true);
    expect(isMember(r, m("W").id)).toBe(true);
    expect(isSpectator(r, "h")).toBe(false);
    expect(isMember(r, "nobody")).toBe(false);
  });

  it("renameMember: players and spectators, never to a taken name", () => {
    const r = unwrap(joinRoom(roomWith(["A"]), m("W"), "spectator"));
    expect(unwrap(renameMember(r, m("A").id, "  Ada ")).players[1]?.name).toBe("Ada");
    expect(unwrap(renameMember(r, m("W").id, "Eve")).spectators).toEqual([{ id: m("W").id, name: "Eve" }]);
    expect(codeOf(renameMember(r, m("A").id, "W"))).toBe("NAME_TAKEN");
    expect(unwrap(renameMember(r, m("A").id, "a")).players[1]?.name).toBe("a");
    expect(codeOf(renameMember(r, "nobody", "Zed"))).toBe("PLAYER_NOT_FOUND");
  });

  it("setRole moves between the lists; same role is a no-op; host stays host", () => {
    const r = roomWith(["A"]);
    const s = unwrap(setRole(r, "h", "spectator"));
    expect(s.players).toEqual([m("A")]);
    expect(s.spectators).toEqual([host]);
    expect(s.hostId).toBe("h");
    const back = unwrap(setRole(s, "h", "player"));
    expect(back.players).toEqual([m("A"), host]);
    expect(unwrap(setRole(r, "h", "player"))).toBe(r);
    expect(codeOf(setRole(r, "nobody", "player"))).toBe("PLAYER_NOT_FOUND");
  });

  it("removeMember passes the host on: first player, else first spectator", () => {
    const r = unwrap(joinRoom(roomWith(["A"]), m("W"), "spectator"));
    expect(unwrap(removeMember(r, "h")).hostId).toBe(m("A").id);
    expect(unwrap(removeMember(r, m("A").id)).hostId).toBe("h");
    const onlySpectator = unwrap(removeMember(unwrap(removeMember(r, m("A").id)), "h"));
    expect(onlySpectator.hostId).toBe(m("W").id);
    expect(onlySpectator.players).toEqual([]);
    expect(codeOf(removeMember(r, "nobody"))).toBe("PLAYER_NOT_FOUND");
  });

  it("kickMember: host only, not self", () => {
    const r = unwrap(joinRoom(roomWith(["A"]), m("W"), "spectator"));
    expect(codeOf(kickMember(r, m("A").id, "h"))).toBe("NOT_HOST");
    expect(codeOf(kickMember(r, "h", "h"))).toBe("CANNOT_KICK_SELF");
    expect(unwrap(kickMember(r, "h", m("W").id)).spectators).toEqual([]);
    expect(unwrap(kickMember(r, "h", m("A").id)).players).toEqual([host]);
  });

  it("updateSettings: host only, any time, validated", () => {
    const r = roomWith(["A"]);
    expect(unwrap(updateSettings(r, "h", { visibility: "public" })).settings).toEqual({
      visibility: "public",
      allowSpectators: true,
    });
    expect(codeOf(updateSettings(r, m("A").id, { visibility: "public" }))).toBe("NOT_HOST");
    expect(codeOf(updateSettings(r, "h", { visibility: "secret" as never }))).toBe("INVALID_SETTINGS");
  });

  it("selectGame and changeGame: host only", () => {
    const r = roomWith(["A"], null);
    expect(codeOf(selectGame(r, m("A").id, "alibi"))).toBe("NOT_HOST");
    const selected = unwrap(selectGame(r, "h", "alibi"));
    expect(selected.game).toBe("alibi");
    expect(codeOf(selectGame(selected, "h", "alibi"))).toBe("GAME_ALREADY_SELECTED");
    expect(codeOf(changeGame(selected, m("A").id))).toBe("NOT_HOST");
    expect(unwrap(changeGame(selected, "h")).game).toBeNull();
  });

  it("reassignHost moves the host to the first present player, then spectator", () => {
    const r = unwrap(joinRoom(roomWith(["A"]), m("W"), "spectator"));
    expect(reassignHost(r, ["x"])).toBe(r);
    expect(reassignHost(r, ["h"]).hostId).toBe(m("A").id);
    expect(reassignHost(r, ["h", m("A").id]).hostId).toBe(m("W").id);
    expect(reassignHost(r, ["h", m("A").id, m("W").id])).toBe(r);
  });
});
