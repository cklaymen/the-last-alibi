import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  replayResponseSchema,
  type CardId,
  type ErrorResponse,
  type ReplayResponse,
  type Scenario,
} from "@mystery-game/contracts";
import {
  applyScenario,
  connectClient,
  http,
  member,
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

const ENVELOPE = { suspect: "green", weapon: "rope", room: "study" } as const;
const HANDS: Record<string, CardId[]> = {
  Alice: ["red", "yellow", "candlestick", "kitchen", "ballroom", "conservatory"],
  Bob: ["white", "dagger", "lead_pipe", "dining_room", "billiard_room", "library"],
  Carol: ["blue", "purple", "revolver", "wrench", "lounge", "hall"],
};
const scenario: Scenario = {
  envelope: ENVELOPE,
  hands: HANDS,
  pawns: { red: { kind: "room", roomId: "kitchen" } },
  summonedTo: { Alice: "kitchen" },
  activePlayer: "Alice",
};

const replay = (code: string, token: string | undefined) =>
  http<ReplayResponse & ErrorResponse>(app, "GET", `/sessions/${code}/replay`, undefined, token);

/** Started 3-player game with the scenario applied (Alice active in the kitchen). */
async function game(): Promise<{ code: string; alice: Client; bob: Client; carol: Client }> {
  const { code, clients } = await startedSession(app, ["Alice", "Bob", "Carol"]);
  const [alice, bob, carol] = track(clients) as [Client, Client, Client];
  await applyScenario(app, code, scenario);
  return { code, alice, bob, carol };
}

/** Alice suggests (Bob shows the dagger), then accuses correctly. */
async function finish(alice: Client, bob: Client, observer: Client): Promise<void> {
  expect(await alice.send("turn:suggest", { suspect: "white", weapon: "dagger" })).toEqual({ ok: true });
  await waitFor(() => bob.lastPrivate()?.disproveRequest != null);
  expect(await bob.send("turn:disprove", { cardId: "dagger" })).toEqual({ ok: true });
  expect(await alice.send("turn:accuse", ENVELOPE)).toEqual({ ok: true });
  await waitFor(() => observer.lastRoom()?.phase === "FINISHED");
  await settle();
}

/** The platform removes a player who left the room during play (permanently away). */
async function leave(code: string, client: Client, observer: Client): Promise<void> {
  const res = await platform(app, "DELETE", `/sessions/${code}/players/${client.playerId}?reason=left`);
  expect(res.status).toBe(200);
  await waitFor(
    () => observer.lastRoom()?.players.find((p) => p.id === client.playerId)?.presence === "away",
  );
}

describe("end screen", () => {
  it("finished game stays FINISHED until the host starts a new game", async () => {
    const { alice, bob, carol } = await game();
    const oldId = carol.lastRoom()!.id;
    await finish(alice, bob, carol);
    await settle(100);
    expect(carol.lastRoom()!.phase).toBe("FINISHED");
    const pub = carol.lastPublic()!;
    expect(pub.status).toBe("FINISHED");
    expect(pub.envelope).toEqual(ENVELOPE);
    expect(pub.timer).toBeNull();
    expect(pub.winner).toEqual({ playerId: alice.playerId, reason: "ACCUSATION" });
    // Own view of the finished game is kept.
    expect(carol.lastPrivate()!.hand).toEqual(HANDS.Carol);

    expect(await alice.send("room:new_game")).toEqual({ ok: true });
    await waitFor(() => carol.lastRoom()?.phase === "LOBBY");
    const room = carol.lastRoom()!;
    expect(room.id).not.toBe(oldId);
    expect(room.lastResult).toMatchObject({ winnerId: alice.playerId, envelope: ENVELOPE });
  });

  it("room:new_game by a non-host is NOT_HOST", async () => {
    const { alice, bob, carol } = await game();
    expect(await alice.send("room:new_game")).toEqual({ ok: false, code: "GAME_NOT_FINISHED" });
    await finish(alice, bob, carol);
    expect(await bob.send("room:new_game")).toEqual({ ok: false, code: "NOT_HOST" });
  });

  it("room:new_game returns everyone to the lobby with characters kept and players who left removed", async () => {
    const { code, alice, bob, carol } = await game();
    await leave(code, carol, alice);
    await finish(alice, bob, bob);
    // On the end screen the player who left is still there.
    expect(bob.lastRoom()!.players.map((p) => p.name)).toEqual(["Alice", "Bob", "Carol"]);

    expect(await alice.send("room:new_game")).toEqual({ ok: true });
    await waitFor(() => bob.lastRoom()?.phase === "LOBBY");
    const room = bob.lastRoom()!;
    expect(room.players.map((p) => p.name)).toEqual(["Alice", "Bob"]);
    expect(room.players.map((p) => p.characterId)).toEqual(["red", "yellow"]);
    expect(await bob.send("room:choose_character", { characterId: "green" })).toEqual({ ok: true });
    // Carol's player token is no longer accepted.
    await expect(connectClient(app, { id: carol.playerId, nick: "Carol", role: "player", token: carol.token })).rejects.toThrow("UNAUTHORIZED");
  });

  it("nobody can join as a player while FINISHED (GAME_ALREADY_STARTED)", async () => {
    const { code, alice, bob, carol } = await game();
    await finish(alice, bob, carol);
    const res = await platform<ErrorResponse>(app, "POST", `/sessions/${code}/players`, { id: "new", nick: "New" });
    expect(res).toEqual({ status: 409, body: { code: "GAME_ALREADY_STARTED" } });
  });

  it("the host chosen by the platform (host.changed) can start a new game", async () => {
    const { code, alice, bob, carol } = await game();
    await finish(alice, bob, carol);
    await sessionEvent(app, code, { type: "host.changed", hostId: bob.playerId });
    await waitFor(() => carol.lastRoom()?.hostId === bob.playerId);
    expect(await alice.send("room:new_game")).toEqual({ ok: false, code: "NOT_HOST" });
    expect(await bob.send("room:new_game")).toEqual({ ok: true });
    await waitFor(() => carol.lastRoom()?.phase === "LOBBY");
  });
});

describe("replay", () => {
  it("replay is REPLAY_NOT_AVAILABLE during a game", async () => {
    const { code, alice, bob, carol } = await game();
    const notAvailable = { status: 409, body: { code: "REPLAY_NOT_AVAILABLE" } };
    expect(await replay(code, alice.token)).toEqual(notAvailable);

    // Also once the room has a previous game (lastPlay) and the next one runs.
    await finish(alice, bob, carol);
    expect(await alice.send("room:new_game")).toEqual({ ok: true });
    await waitFor(() => carol.lastRoom()?.phase === "LOBBY");
    expect((await replay(code, carol.token)).status).toBe(200);
    expect(await alice.send("room:start")).toEqual({ ok: true });
    await waitFor(() => carol.lastRoom()?.phase === "IN_PROGRESS");
    expect(await replay(code, carol.token)).toEqual(notAvailable);
  });

  it("replay requires a member token of the session", async () => {
    const { code, alice, bob, carol } = await game();
    await finish(alice, bob, carol);
    const unauthorized = { status: 401, body: { code: "UNAUTHORIZED" } };
    expect(await replay(code, undefined)).toEqual(unauthorized);
    expect(await replay(code, "nope")).toEqual(unauthorized);
    const other = await game();
    expect(await replay(code, other.alice.token)).toEqual(unauthorized);
    expect(await replay(code, await signToken({ sessionId: code }, "wrong-secret"))).toEqual(unauthorized);
    expect(await replay(code, await signToken({ sessionId: code, game: "other" }))).toEqual(unauthorized);
  });

  it("replay after the game reveals all hands and frames match events", async () => {
    const { code, alice, bob, carol } = await game();
    await finish(alice, bob, carol);
    const res = await replay(code, carol.token);
    expect(res.status).toBe(200);
    const body = replayResponseSchema.parse(res.body);
    expect(body.hands).toEqual({
      [alice.playerId]: HANDS.Alice,
      [bob.playerId]: HANDS.Bob,
      [carol.playerId]: HANDS.Carol,
    });
    expect(body.envelope).toEqual(ENVELOPE);
    expect(body.roomCards).toEqual([]);
    expect(body.game.status).toBe("FINISHED");
    expect(body.game.timer).toBeNull();
    expect(body.game.events).toEqual(carol.lastPublic()!.events);
    expect(body.frames).toHaveLength(body.game.events.length + 1);

    // Frame 0 = the state right after the scenario.
    const [first] = body.frames;
    expect(first!.pawns.find((p) => p.characterId === "red")!.location).toEqual({
      kind: "room",
      roomId: "kitchen",
    });
    const shownAt = body.game.events.findIndex((e) => e.event.type === "card_shown");
    expect(body.frames[shownAt + 1]!.shownCardId).toBe("dagger");
    expect(body.frames[shownAt + 1]!.known[alice.playerId]).toContain("dagger");
    expect(body.frames[shownAt]!.known[alice.playerId]).not.toContain("dagger");
    expect(body.frames.at(-1)!.activePlayerId).toBe(alice.playerId);
  });

  it("replay stays available in the lobby until the next start", async () => {
    const { code, alice, bob, carol } = await game();
    await finish(alice, bob, carol);
    const before = await replay(code, bob.token);
    expect(await alice.send("room:new_game")).toEqual({ ok: true });
    await waitFor(() => bob.lastRoom()?.phase === "LOBBY");
    const after = await replay(code, bob.token);
    expect(after.status).toBe(200);
    const { game: beforeGame, ...beforeRest } = before.body;
    const { game: afterGame, ...afterRest } = after.body;
    expect(afterRest).toEqual(beforeRest);
    expect(afterGame.events).toEqual(beforeGame.events);
    expect(afterGame.status).toBe("FINISHED");
  });

  it("spectator can fetch the replay after the game", async () => {
    const { code, alice, bob, carol } = await game();
    const sam = track(await connectClient(app, await member(code, "Sam", "spectator")));
    expect((await replay(code, sam.token)).status).toBe(409);
    await finish(alice, bob, carol);
    const res = await replay(code, sam.token);
    expect(res.status).toBe(200);
    expect(res.body.hands[carol.playerId]).toEqual(HANDS.Carol);
  });
});
