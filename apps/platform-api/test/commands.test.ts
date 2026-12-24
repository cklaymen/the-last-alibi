import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { verifyGameToken } from "@party-games/game-sdk";
import { connectSocket, createRoom, http, join, SECRET, settle, startApp, waitFor, type Client, type TestApp } from "./helpers.js";

let app: TestApp;
let open: Client[] = [];
beforeAll(async () => {
  app = await startApp();
});
afterEach(() => {
  for (const c of open) c.socket.disconnect();
  open = [];
  app.game.maxPlayers = 6;
  app.game.intercept = undefined;
});
afterAll(async () => {
  await app.close();
});

const track = (clients: Client[]): Client[] => {
  open.push(...clients);
  return clients;
};

const roleOf = async (c: Client) => (await verifyGameToken(c.lastToken()!.token, SECRET)).role;

describe("room:kick", () => {
  it("host only, not self; the kicked member gets room:kicked, is disconnected and loses the session", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob", "Carol"]);
    const [alice, bob, carol] = track(clients) as [Client, Client, Client];
    expect(await bob.send("room:kick", { playerId: alice.playerId })).toEqual({ ok: false, code: "NOT_HOST" });
    expect(await alice.send("room:kick", { playerId: alice.playerId })).toEqual({ ok: false, code: "CANNOT_KICK_SELF" });
    expect(await alice.send("room:kick", { playerId: "nobody" })).toEqual({ ok: false, code: "PLAYER_NOT_FOUND" });

    expect(await alice.send("room:kick", { playerId: bob.playerId })).toEqual({ ok: true });
    await waitFor(() => bob.events.some((e) => e.event === "disconnect"));
    const kickedAt = bob.events.findIndex((e) => e.event === "room:kicked");
    expect(kickedAt).toBeGreaterThanOrEqual(0);
    expect(kickedAt).toBeLessThan(bob.events.findIndex((e) => e.event === "disconnect"));
    expect(app.game.players(code)).toEqual([alice.playerId, carol.playerId]);
    expect(app.game.requests.some((r) => r.method === "DELETE" && r.path.endsWith(bob.playerId))).toBe(true);
    await waitFor(() => carol.lastRoom()?.players.length === 2);
    expect((await http(app, "GET", `/rooms/${code}/session`, undefined, bob.token)).status).toBe(401);
    // The name is free again.
    expect((await join(app, code, "Bob")).status).toBe(200);
  });

  it("kicking a player during play is refused with the game's code; spectators can always be kicked", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob"], ["Watcher"]);
    const [alice, bob, watcher] = track(clients) as [Client, Client, Client];
    app.game.start(code);
    expect(await alice.send("room:kick", { playerId: bob.playerId })).toEqual({ ok: false, code: "GAME_ALREADY_STARTED" });
    expect(await alice.send("room:kick", { playerId: watcher.playerId })).toEqual({ ok: true });
    await waitFor(() => alice.lastRoom()?.spectators.length === 0);
    expect(alice.lastRoom()!.players).toHaveLength(2);
  });
});

describe("room:rename", () => {
  it("renames, NAME_TAKEN case-insensitively, and tells the game about players", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob"]);
    const [alice, bob] = track(clients) as [Client, Client];
    expect(await bob.send("room:rename", { name: " ALICE " })).toEqual({ ok: false, code: "NAME_TAKEN" });
    expect(await bob.send("room:rename", { name: "B" })).toEqual({ ok: false, code: "INVALID_PAYLOAD" });
    expect(await bob.send("room:rename", { name: "  Robert " })).toEqual({ ok: true });
    await waitFor(() => alice.lastRoom()?.players[1]?.name === "Robert");
    await waitFor(() => app.game.events(code).some((e) => e.type === "player.renamed"));
    expect(app.game.events(code)).toContainEqual({ type: "player.renamed", playerId: bob.playerId, nick: "Robert" });
  });
});

describe("room:settings", () => {
  it("host only, any time, validated", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob"]);
    const [alice, bob] = track(clients) as [Client, Client];
    app.game.start(code);
    expect(await bob.send("room:settings", { visibility: "public" })).toEqual({ ok: false, code: "NOT_HOST" });
    expect(await alice.send("room:settings", { visibility: "secret" })).toEqual({ ok: false, code: "INVALID_PAYLOAD" });
    expect(await alice.send("room:settings", { visibility: "public" })).toEqual({ ok: true });
    await waitFor(() => bob.lastRoom()?.settings.visibility === "public");
  });
});

describe("room:set_role", () => {
  it("player ↔ spectator through the game, with a new game token", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob"]);
    const [alice, bob] = track(clients) as [Client, Client];
    await waitFor(() => bob.lastToken() !== undefined);
    expect(await bob.send("room:set_role", { role: "spectator" })).toEqual({ ok: true });
    expect(app.game.players(code)).toEqual([alice.playerId]);
    await waitFor(() => alice.lastRoom()?.spectators.length === 1);
    await settle();
    expect(await roleOf(bob)).toBe("spectator");
    expect(await bob.send("room:set_role", { role: "player" })).toEqual({ ok: true });
    expect(app.game.players(code)).toEqual([alice.playerId, bob.playerId]);
    await settle();
    expect(await roleOf(bob)).toBe("player");
    // Same role: nothing to do.
    expect(await bob.send("room:set_role", { role: "player" })).toEqual({ ok: true });
  });

  it("refused by the game when full or during play", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob"], ["Watcher"]);
    const [, bob, watcher] = track(clients) as [Client, Client, Client];
    app.game.maxPlayers = 2;
    expect(await watcher.send("room:set_role", { role: "player" })).toEqual({ ok: false, code: "GAME_FULL" });
    app.game.start(code);
    expect(await bob.send("room:set_role", { role: "spectator" })).toEqual({ ok: false, code: "GAME_ALREADY_STARTED" });
    expect(bob.lastRoom()!.players).toHaveLength(2);
  });

  it("a member who leaves while the game adds them is removed from the game again", async () => {
    const { code, clients } = await createRoom(app, ["Alice"], ["Watcher"]);
    const [alice, watcher] = track(clients) as [Client, Client];
    let added = false;
    app.game.intercept = async (req) => {
      if (req.method === "POST" && req.path.endsWith("/players")) {
        app.game.intercept = undefined;
        expect(await alice.send("room:kick", { playerId: watcher.playerId })).toEqual({ ok: true });
        added = true;
      }
      return undefined;
    };
    // The kick disconnects the watcher, so the set_role ack never arrives.
    void watcher.send("room:set_role", { role: "player" });
    const removal = `/games/alibi/api/sessions/${code}/players/${watcher.playerId}`;
    await waitFor(() => added && app.game.requests.some((r) => r.method === "DELETE" && r.path === removal));
    expect(app.game.players(code)).toEqual([alice.playerId]);
  });
});

describe("room:change_game / room:select_game", () => {
  it("change game closes the session; selecting adds players in join order, refused ones become spectators", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob", "Carol"], ["Watcher"]);
    const [alice, bob, carol] = track(clients) as [Client, Client, Client, Client];
    expect(await bob.send("room:change_game")).toEqual({ ok: false, code: "NOT_HOST" });
    expect(await alice.send("room:change_game")).toEqual({ ok: true });
    await waitFor(() => bob.lastRoom()?.game === null);
    await waitFor(() => !app.game.sessions.has(code));
    expect(app.game.events(code)).toContainEqual({ type: "session.closed" });
    expect((await http(app, "GET", `/rooms/${code}`)).body).toMatchObject({ game: null, maxPlayers: null });

    app.game.maxPlayers = 2;
    expect(await bob.send("room:select_game", { game: "alibi" })).toEqual({ ok: false, code: "NOT_HOST" });
    expect(await alice.send("room:select_game", { game: "chess" })).toEqual({ ok: false, code: "INVALID_PAYLOAD" });
    expect(await alice.send("room:select_game", { game: "alibi" })).toEqual({ ok: true });
    expect(app.game.players(code)).toEqual([alice.playerId, bob.playerId]);
    await waitFor(() => carol.lastRoom()?.game === "alibi");
    expect(carol.lastRoom()!.spectators.map((s) => s.name)).toEqual(["Watcher", "Carol"]);
    await waitFor(() => carol.events.filter((e) => e.event === "game:token").length === 3);
    expect(await roleOf(carol)).toBe("spectator");
    expect(await alice.send("room:select_game", { game: "alibi" })).toEqual({ ok: false, code: "GAME_ALREADY_SELECTED" });
  });

  it("change game waits for the game to close the session, so selecting it again gets a fresh one", async () => {
    const { code, clients } = await createRoom(app, ["Alice"]);
    const [alice] = track(clients) as [Client];
    app.game.intercept = async (req) => {
      if (req.path.endsWith("/events")) await settle(100);
      return undefined;
    };
    const changed = alice.send("room:change_game");
    await waitFor(() => alice.lastRoom()?.game === null);
    expect(await alice.send("room:select_game", { game: "alibi" })).toEqual({ ok: true });
    expect(await changed).toEqual({ ok: true });
    await settle(150);
    expect(app.game.sessions.has(code)).toBe(true);
  });
});

describe("room:leave", () => {
  it("removes the member, passes the host on and tells the game; the last one closes the session", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob"]);
    const [alice, bob] = track(clients) as [Client, Client];
    app.game.start(code);
    expect(await alice.send("room:leave")).toEqual({ ok: true });
    await waitFor(() => alice.events.some((e) => e.event === "disconnect"));
    await waitFor(() => bob.lastRoom()?.players.length === 1);
    expect(bob.lastRoom()!.hostId).toBe(bob.playerId);
    expect(
      app.game.requests.some((r) => r.method === "DELETE" && r.path.endsWith(alice.playerId)),
    ).toBe(true);
    await waitFor(() => app.game.events(code).some((e) => e.type === "host.changed"));
    expect(app.game.events(code)).toContainEqual({ type: "host.changed", hostId: bob.playerId });

    expect(await bob.send("room:leave")).toEqual({ ok: true });
    await waitFor(() => !app.game.sessions.has(code));
    expect((await http(app, "GET", `/rooms/${code}`)).status).toBe(404);
    // A socket of a deleted room is refused.
    const socket = connectSocket(app, bob.token);
    const err = await new Promise<Error>((resolve) => socket.once("connect_error", resolve));
    expect(err.message).toBe("UNAUTHORIZED");
    socket.disconnect();
  });
});
