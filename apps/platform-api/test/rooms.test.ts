import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { verifyGameToken } from "@party-games/game-sdk";
import type { ErrorResponse, RoomInfo, RoomSessionResponse } from "@party-games/platform-contracts";
import { appOptionsFromEnv } from "../src/app.module.js";
import {
  connectClient,
  connectSocket,
  createRoom,
  http,
  join,
  SECRET,
  settle,
  startApp,
  waitFor,
  type Client,
  type TestApp,
} from "./helpers.js";

let app: TestApp;
let open: Client[] = [];
beforeAll(async () => {
  app = await startApp();
});
afterEach(() => {
  for (const c of open) c.socket.disconnect();
  open = [];
  app.game.maxPlayers = 6;
});
afterAll(async () => {
  await app.close();
});

const track = (clients: Client[]): Client[] => {
  open.push(...clients);
  return clients;
};

describe("config", () => {
  it("PLATFORM_SECRET is required unless ENABLE_TEST_API=1 (dev secret)", () => {
    expect(() => appOptionsFromEnv({})).toThrow(/PLATFORM_SECRET/);
    expect(appOptionsFromEnv({ ENABLE_TEST_API: "1" })).toEqual({
      platformSecret: SECRET,
      gameApiUrls: { alibi: "http://localhost:3000" },
    });
    expect(appOptionsFromEnv({ PLATFORM_SECRET: "s", GAME_API_URL_ALIBI: "http://alibi-api:3000" })).toEqual({
      platformSecret: "s",
      gameApiUrls: { alibi: "http://alibi-api:3000" },
    });
  });
});

describe("POST /rooms", () => {
  it("selects the only game, opens its session with the host as a player", async () => {
    const res = await http<RoomSessionResponse>(app, "POST", "/rooms", { playerName: " Alice " });
    expect(res.status).toBe(201);
    const { room, session } = res.body;
    expect(room).toEqual({
      code: expect.stringMatching(/^\d{6}$/) as string,
      hostId: session.playerId,
      game: "alibi",
      players: [{ id: session.playerId, name: "Alice", presence: "offline" }],
      spectators: [],
      settings: { visibility: "private", allowSpectators: true },
    });
    expect(app.game.sessions.get(room.code)).toEqual({ hostId: session.playerId, players: [session.playerId], started: false });
    const calls = app.game.requests.filter((r) => r.path.includes(room.code) || r.body);
    expect(calls.every((r) => r.authorization === `Bearer ${SECRET}`)).toBe(true);
  });

  it("validates the nickname", async () => {
    expect(await http<ErrorResponse>(app, "POST", "/rooms", { playerName: "A" })).toEqual({
      status: 400,
      body: { code: "INVALID_PAYLOAD" },
    });
  });
});

describe("POST /rooms/join", () => {
  it("joins as a player through the game; nickname unique in the room", async () => {
    const { code, clients } = await createRoom(app, ["Alice"]);
    const [alice] = track(clients) as [Client];
    const bob = await join(app, code, "Bob");
    expect(bob.status).toBe(200);
    expect(app.game.players(code)).toEqual([alice.playerId, bob.body.session.playerId]);
    await waitFor(() => alice.lastRoom()?.players.length === 2);
    expect((await join(app, code, " BOB ")).body).toEqual({ code: "NAME_TAKEN" });
    expect((await join(app, "999999", "Carol")).status).toBe(404);
  });

  it("a refused player becomes a spectator when the room allows it, else gets the game's code", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob"]);
    const [alice] = track(clients) as [Client];
    app.game.maxPlayers = 2;
    const carol = await join(app, code, "Carol");
    expect(carol.body.room.spectators.map((s) => s.name)).toEqual(["Carol"]);
    expect(app.game.players(code)).toHaveLength(2);

    expect(await alice.send("room:settings", { allowSpectators: false })).toEqual({ ok: true });
    expect(await join(app, code, "Dave")).toEqual({ status: 409, body: { code: "GAME_FULL" } });
    app.game.maxPlayers = 6;
    app.game.start(code);
    expect(await join(app, code, "Dave")).toEqual({ status: 409, body: { code: "GAME_ALREADY_STARTED" } });
    expect(await join(app, code, "Dave", "spectator")).toEqual({ status: 409, body: { code: "SPECTATORS_DISABLED" } });
  });

  it("joining during play as a player makes you a spectator", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob"]);
    track(clients);
    app.game.start(code);
    const eve = await join(app, code, "Eve");
    expect(eve.status).toBe(200);
    expect(eve.body.room.spectators.map((s) => s.name)).toEqual(["Eve"]);
  });
});

describe("GET /rooms/:code and /session", () => {
  it("info has the game and its max players; unknown or malformed codes are 404", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob"]);
    track(clients);
    expect(await http<RoomInfo>(app, "GET", `/rooms/${code}`)).toEqual({
      status: 200,
      body: { code, game: "alibi", playerCount: 2, maxPlayers: 6, allowSpectators: true },
    });
    expect((await http(app, "GET", "/rooms/000000")).body).toEqual({ code: "ROOM_NOT_FOUND" });
    expect((await http(app, "GET", "/rooms/abc")).status).toBe(404);
  });

  it("restores a session by token; other tokens are UNAUTHORIZED", async () => {
    const { code, clients } = await createRoom(app, ["Alice"]);
    const [alice] = track(clients) as [Client];
    const ok = await http<RoomSessionResponse>(app, "GET", `/rooms/${code}/session`, undefined, alice.token);
    expect(ok.status).toBe(200);
    expect(ok.body.session.playerId).toBe(alice.playerId);
    expect((await http(app, "GET", `/rooms/${code}/session`, undefined, "nope")).status).toBe(401);
  });
});

describe("room socket", () => {
  it("refuses unknown tokens", async () => {
    const socket = connectSocket(app, "nope");
    const err = await new Promise<Error>((resolve) => socket.once("connect_error", resolve));
    expect(err.message).toBe("UNAUTHORIZED");
    socket.disconnect();
  });

  it("sends each member their game token (role from the room) on connect", async () => {
    const { code, clients } = await createRoom(app, ["Alice"], ["Watcher"]);
    const [alice, watcher] = track(clients) as [Client, Client];
    await waitFor(() => alice.lastToken() !== undefined && watcher.lastToken() !== undefined);
    expect(alice.lastToken()!.game).toBe("alibi");
    expect(await verifyGameToken(alice.lastToken()!.token, SECRET)).toEqual({
      sub: alice.playerId,
      nick: "Alice",
      role: "player",
      sessionId: code,
      game: "alibi",
    });
    expect((await verifyGameToken(watcher.lastToken()!.token, SECRET)).role).toBe("spectator");
    await settle();
    // Tokens go only to their owner.
    expect(alice.events.filter((e) => e.event === "game:token")).toHaveLength(1);
  });

  it("a second tab of the same member also gets room:state", async () => {
    const { code, clients } = await createRoom(app, ["Alice"]);
    const [alice] = track(clients) as [Client];
    const tab = track([await connectClient(app, "Alice", { playerId: alice.playerId, token: alice.token })])[0]!;
    expect(tab.lastRoom()?.code).toBe(code);
  });
});
