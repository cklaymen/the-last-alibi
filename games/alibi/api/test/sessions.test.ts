import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { ErrorResponse } from "@mystery-game/contracts";
import { createTestSessionResponseSchema, DEV_PLATFORM_SECRET, verifyGameToken } from "@party-games/game-sdk";
import {
  addPlayer,
  connectClient,
  connectSocket,
  createSession,
  http,
  member,
  newSessionId,
  platform,
  sessionEvent,
  settle,
  signToken,
  startApp,
  startedSession,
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
});
afterAll(async () => {
  await app.close();
});

const track = <T extends Client | Client[]>(clients: T): T => {
  open.push(...(Array.isArray(clients) ? clients : [clients]));
  return clients;
};

const unauthorized = { status: 401, body: { code: "UNAUTHORIZED" } };
const disconnected = (c: Client) => c.events.some((e) => e.event === "disconnect");

describe("HTTP basics", () => {
  it("GET /games/alibi/api/health", async () => {
    expect(await http(app, "GET", "/health")).toEqual({ status: 200, body: { status: "ok" } });
  });

  it("platform endpoints require the platform secret", async () => {
    const code = newSessionId();
    const body = { sessionId: code, hostId: "h" };
    expect(await http(app, "POST", "/sessions", body)).toEqual(unauthorized);
    expect(await http(app, "POST", "/sessions", body, "wrong")).toEqual(unauthorized);
    // A member JWT is not the platform secret either.
    expect(await http(app, "POST", "/sessions", body, await signToken({ sessionId: code }))).toEqual(unauthorized);
    expect(await http(app, "POST", `/sessions/${code}/events`, { type: "session.closed" })).toEqual(unauthorized);
    expect(await http(app, "DELETE", `/sessions/${code}/players/x?reason=left`)).toEqual(unauthorized);
  });

  it("validates bodies with the game-sdk schemas", async () => {
    expect(await platform(app, "POST", "/sessions", { sessionId: 1 })).toEqual({
      status: 400,
      body: { code: "INVALID_PAYLOAD" },
    });
    const code = newSessionId();
    await platform(app, "POST", "/sessions", { sessionId: code, hostId: "h" });
    expect((await platform(app, "POST", `/sessions/${code}/events`, { type: "nope" })).status).toBe(400);
    expect((await platform(app, "DELETE", `/sessions/${code}/players/x?reason=bored`)).status).toBe(400);
  });
});

describe("session membership", () => {
  it("POST /sessions is idempotent; players appear in room:state in join order", async () => {
    const code = newSessionId();
    const [alice, bob] = [await member(code, "Alice"), await member(code, "Bob")];
    expect((await platform(app, "POST", "/sessions", { sessionId: code, hostId: alice.id })).status).toBe(201);
    await addPlayer(app, code, alice);
    expect((await platform(app, "POST", "/sessions", { sessionId: code, hostId: "other" })).status).toBe(201);
    await addPlayer(app, code, bob);
    await addPlayer(app, code, bob); // already a player: unchanged
    const client = track(await connectClient(app, alice));
    expect(client.lastRoom()).toMatchObject({ code, hostId: alice.id, phase: "LOBBY" });
    expect(client.lastRoom()!.players.map((p) => [p.id, p.name])).toEqual([
      [alice.id, "Alice"],
      [bob.id, "Bob"],
    ]);
  });

  it("unknown session → 404 for players", async () => {
    expect(await platform(app, "POST", "/sessions/999999/players", { id: "a", nick: "A" })).toEqual({
      status: 404,
      body: { code: "ROOM_NOT_FOUND" },
    });
  });

  it("GAME_FULL after 6 players, GAME_ALREADY_STARTED once play started", async () => {
    const names = ["A1", "A2", "A3", "A4", "A5", "A6"];
    const { code, clients } = await createSession(app, names);
    track(clients);
    const seventh = await member(code, "A7");
    expect(await platform(app, "POST", `/sessions/${code}/players`, { id: seventh.id, nick: "A7" })).toEqual({
      status: 409,
      body: { code: "GAME_FULL" },
    });

    const started = await startedSession(app, ["Alice", "Bob"]);
    track(started.clients);
    expect(
      await platform<ErrorResponse>(app, "POST", `/sessions/${started.code}/players`, { id: "late", nick: "Late" }),
    ).toEqual({ status: 409, body: { code: "GAME_ALREADY_STARTED" } });
  });

  it("during setup a removed player disappears and their sockets are closed", async () => {
    const { code, clients } = await createSession(app, ["Alice", "Bob"]);
    const [alice, bob] = track(clients) as [Client, Client];
    expect((await platform(app, "DELETE", `/sessions/${code}/players/${bob.playerId}?reason=kicked`)).status).toBe(200);
    await waitFor(() => alice.lastRoom()?.players.length === 1);
    await waitFor(() => disconnected(bob));
    // The old player token no longer opens a socket.
    await expect(connectClient(app, { id: bob.playerId, nick: "Bob", role: "player", token: bob.token })).rejects.toThrow(
      "UNAUTHORIZED",
    );
  });

  it("during play: left = permanently away (turn skipped); kicked / spectate are refused", async () => {
    const { code, clients } = await startedSession(app, ["Alice", "Bob", "Carol"]);
    const [alice, bob, carol] = track(clients) as [Client, Client, Client];
    for (const reason of ["kicked", "spectate"]) {
      expect(await platform(app, "DELETE", `/sessions/${code}/players/${bob.playerId}?reason=${reason}`)).toEqual({
        status: 409,
        body: { code: "GAME_ALREADY_STARTED" },
      });
    }
    const active = alice.lastPublic()!.turn.playerId;
    const leaver = [alice, bob, carol].find((c) => c.playerId === active)!;
    const observer = [alice, bob, carol].find((c) => c !== leaver)!;
    expect((await platform(app, "DELETE", `/sessions/${code}/players/${leaver.playerId}?reason=left`)).status).toBe(200);
    await waitFor(() => observer.lastPublic()?.turn.playerId !== leaver.playerId);
    expect(observer.lastPublic()!.players.find((p) => p.id === leaver.playerId)!.presence).toBe("away");
    expect(observer.lastPublic()!.events.at(-1)!.event).toEqual({ type: "turn_skipped", playerId: leaver.playerId });
    await waitFor(() => disconnected(leaver));
  });
});

describe("session events", () => {
  it("player.renamed and host.changed update room:state", async () => {
    const { code, clients } = await createSession(app, ["Alice", "Bob"]);
    const [alice, bob] = track(clients) as [Client, Client];
    await sessionEvent(app, code, { type: "player.renamed", playerId: bob.playerId, nick: "Robert" });
    await sessionEvent(app, code, { type: "host.changed", hostId: bob.playerId });
    await waitFor(() => alice.lastRoom()?.hostId === bob.playerId);
    expect(alice.lastRoom()!.players[1]!.name).toBe("Robert");
    expect(await bob.send("room:settings", { roomCards: 2 })).toEqual({ ok: true });
    expect(await alice.send("room:settings", { roomCards: 3 })).toEqual({ ok: false, code: "NOT_HOST" });
  });

  it("session.closed deletes the game and closes every socket; later calls are ignored or 404", async () => {
    const { code, clients, spectators } = await createSession(app, ["Alice", "Bob"], ["Sam"]);
    track([...clients, ...spectators]);
    await sessionEvent(app, code, { type: "session.closed" });
    await waitFor(() => [...clients, ...spectators].every(disconnected));
    // A late event for a closed session is ignored.
    expect(await platform(app, "POST", `/sessions/${code}/events`, { type: "host.changed", hostId: "x" })).toEqual({
      status: 200,
      body: { ok: true },
    });
    expect((await platform(app, "POST", `/sessions/${code}/players`, { id: "n", nick: "N" })).status).toBe(404);
    await expect(connectClient(app, await member(code, "Sam", "spectator"))).rejects.toThrow("UNAUTHORIZED");
  });

  it("events for an unknown session are ignored (200)", async () => {
    expect(
      await platform(app, "POST", "/sessions/424242/events", { type: "player.presence", playerId: "p", status: "away" }),
    ).toEqual({ status: 200, body: { ok: true } });
  });
});

describe("socket authentication (platform JWT)", () => {
  async function expectRejected(token: string | undefined): Promise<void> {
    const socket = connectSocket(app, token);
    const err = await new Promise<Error>((resolve) => socket.once("connect_error", resolve));
    expect(err.message).toBe("UNAUTHORIZED");
    socket.disconnect();
  }

  it("rejects missing, malformed, wrongly signed, other-game and other-session tokens", async () => {
    const { code, clients } = await createSession(app, ["Alice"]);
    const [alice] = track(clients) as [Client];
    const claims = { sub: alice.playerId, sessionId: code };
    await expectRejected(undefined);
    await expectRejected("not-a-token");
    await expectRejected(await signToken(claims, "wrong-secret"));
    await expectRejected(await signToken({ ...claims, game: "other-game" }));
    await expectRejected(await signToken({ ...claims, sessionId: "123456" }));
  });

  it("rejects a player token of someone who is not a player of the session", async () => {
    const { code, clients } = await createSession(app, ["Alice"]);
    track(clients);
    await expectRejected((await member(code, "Mallory")).token);
  });

  it("accepts a valid player token: room:state, then commands with acks", async () => {
    const { clients } = await createSession(app, ["Alice"]);
    const [alice] = track(clients) as [Client];
    expect(alice.lastRoom()!.players[0]!.id).toBe(alice.playerId);
    expect(await alice.send("room:choose_character", { characterId: "nope" })).toEqual({
      ok: false,
      code: "INVALID_PAYLOAD",
    });
  });
});

describe("test API", () => {
  it("POST /testing/sessions creates a session with a token per member", async () => {
    const res = await http(app, "POST", "/testing/sessions", { players: 2, spectators: 1 });
    expect(res.status).toBe(201);
    const { sessionId, tokens } = createTestSessionResponseSchema.parse(res.body);
    expect(tokens.map((t) => [t.nick, t.role])).toEqual([
      ["Player 1", "player"],
      ["Player 2", "player"],
      ["Spectator 1", "spectator"],
    ]);
    const [p1, p2, s1] = await Promise.all(tokens.map((t) => connectClient(app, t)));
    track([p1!, p2!, s1!]);
    expect(p1!.lastRoom()).toMatchObject({ code: sessionId, hostId: p1!.playerId });
    expect(p1!.lastRoom()!.players.map((p) => p.id)).toEqual([p1!.playerId, p2!.playerId]);
    await settle();
  });

  it("POST /testing/sessions/:id/role adds / removes the member and returns a token with the new role", async () => {
    const { sessionId, tokens } = createTestSessionResponseSchema.parse(
      (await http(app, "POST", "/testing/sessions", { players: 1, spectators: 1 })).body,
    );
    const spectator = tokens[1]!;
    const res = await http(app, "POST", `/testing/sessions/${sessionId}/role`, { token: spectator.token, role: "player" });
    expect(res.status).toBe(200);
    const { token } = res.body as { token: string };
    expect((await verifyGameToken(token, DEV_PLATFORM_SECRET)).role).toBe("player");
    const back = await http(app, "POST", `/testing/sessions/${sessionId}/role`, { token, role: "spectator" });
    expect((await verifyGameToken((back.body as { token: string }).token, DEV_PLATFORM_SECRET)).role).toBe("spectator");
    expect((await http(app, "POST", `/testing/sessions/000000/role`, { token, role: "player" })).status).toBe(401);
  });
});
