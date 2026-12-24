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
  it("selects the only game and opens its session; the host starts as a spectator", async () => {
    const res = await http<RoomSessionResponse>(app, "POST", "/rooms", { playerName: " Alice " });
    expect(res.status).toBe(201);
    const { room, session } = res.body;
    expect(room).toEqual({
      code: expect.stringMatching(/^\d{6}$/) as string,
      hostId: session.playerId,
      game: "alibi",
      players: [],
      spectators: [{ id: session.playerId, name: "Alice", presence: "offline" }],
      settings: { visibility: "private" },
    });
    expect(app.game.sessions.get(room.code)).toEqual({ hostId: session.playerId, players: [], started: false });
    const calls = app.game.requests.filter((r) => r.path.includes(room.code) || r.body);
    expect(calls.every((r) => r.authorization === `Bearer ${SECRET}`)).toBe(true);
  });

  it("accepts an explicit game", async () => {
    const res = await http<RoomSessionResponse>(app, "POST", "/rooms", { playerName: "Alice", game: "alibi" });
    expect(res.body.room.game).toBe("alibi");
    expect(app.game.sessions.has(res.body.room.code)).toBe(true);
    expect((await http(app, "POST", "/rooms", { playerName: "Alice", game: "chess" })).status).toBe(400);
  });

  it("validates the nickname", async () => {
    expect(await http<ErrorResponse>(app, "POST", "/rooms", { playerName: "A" })).toEqual({
      status: 400,
      body: { code: "INVALID_PAYLOAD" },
    });
  });
});

describe("POST /rooms/join", () => {
  it("joins as a spectator without asking the game; nickname unique in the room", async () => {
    const { code, clients } = await createRoom(app, ["Alice"]);
    const [alice] = track(clients) as [Client];
    const bob = await join(app, code, "Bob");
    expect(bob.status).toBe(200);
    expect(bob.body.room.spectators.map((s) => s.name)).toEqual(["Bob"]);
    expect(app.game.players(code)).toEqual([alice.playerId]);
    await waitFor(() => alice.lastRoom()?.spectators.length === 1);
    expect((await join(app, code, " BOB ")).body).toEqual({ code: "NAME_TAKEN" });
    expect((await join(app, "999999", "Carol")).status).toBe(404);
  });

  it("works also during play (watching is always allowed)", async () => {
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
      body: { code, game: "alibi", playerCount: 2, maxPlayers: 6 },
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
    await waitFor(() => alice.lastRoom()?.players.length === 1 && watcher.lastToken() !== undefined);
    await settle();
    expect(alice.lastToken()).toMatchObject({ game: "alibi", role: "player" });
    expect(await verifyGameToken(alice.lastToken()!.token, SECRET)).toEqual({
      sub: alice.playerId,
      nick: "Alice",
      role: "player",
      sessionId: code,
      game: "alibi",
    });
    expect((await verifyGameToken(watcher.lastToken()!.token, SECRET)).role).toBe("spectator");
    // Tokens go only to their owner (Alice: on connect as a spectator, then as a player).
    expect(alice.events.filter((e) => e.event === "game:token")).toHaveLength(2);
  });

  it("a second tab of the same member also gets room:state", async () => {
    const { code, clients } = await createRoom(app, ["Alice"]);
    const [alice] = track(clients) as [Client];
    const tab = track([await connectClient(app, "Alice", { playerId: alice.playerId, token: alice.token })])[0]!;
    expect(tab.lastRoom()?.code).toBe(code);
  });
});
