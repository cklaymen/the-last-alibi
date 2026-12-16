import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  replayResponseSchema,
  type CardId,
  type ErrorResponse,
  type ReplayResponse,
  type RoomSessionResponse,
  type Scenario,
} from "@mystery-game/contracts";
import {
  applyScenario,
  connectClient,
  FakeTime,
  http,
  settle,
  startApp,
  startedRoom,
  waitFor,
  type Client,
  type TestApp,
} from "./helpers.js";

const GRACE_MS = 1000;

let app: TestApp;
let time: FakeTime;
let open: Client[] = [];
beforeAll(async () => {
  time = new FakeTime();
  app = await startApp({ graceMs: GRACE_MS, time });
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

async function joinAs(code: string, name: string, role: "player" | "spectator") {
  return http<RoomSessionResponse & ErrorResponse>(app, "POST", "/rooms/join", {
    playerName: name,
    roomCode: code,
    role,
  });
}

const replay = (code: string, token: string | undefined) =>
  http<ReplayResponse & ErrorResponse>(app, "GET", `/rooms/${code}/replay`, undefined, token);

/** Started 3-player game with the scenario applied (Alice active in the kitchen). */
async function game(): Promise<{ code: string; alice: Client; bob: Client; carol: Client }> {
  const { code, clients } = await startedRoom(app, ["Alice", "Bob", "Carol"]);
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

async function away(client: Client, observer: Client): Promise<void> {
  client.socket.disconnect();
  await settle();
  time.advance(GRACE_MS);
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

  it("room:new_game returns everyone to the lobby with characters kept and away players removed", async () => {
    const { code, alice, bob, carol } = await game();
    await away(carol, alice);
    await finish(alice, bob, bob);
    // On the end screen the away player is still there.
    expect(bob.lastRoom()!.players.map((p) => p.name)).toEqual(["Alice", "Bob", "Carol"]);

    expect(await alice.send("room:new_game")).toEqual({ ok: true });
    await waitFor(() => bob.lastRoom()?.phase === "LOBBY");
    const room = bob.lastRoom()!;
    expect(room.players.map((p) => p.name)).toEqual(["Alice", "Bob"]);
    expect(room.players.map((p) => p.characterId)).toEqual(["red", "yellow"]);
    expect(await bob.send("room:choose_character", { characterId: "green" })).toEqual({ ok: true });
    expect(
      await http<ErrorResponse>(app, "GET", `/rooms/${code}/session`, undefined, carol.token),
    ).toEqual({ status: 401, body: { code: "UNAUTHORIZED" } });
  });

  it("nobody can join while FINISHED", async () => {
    const { code, alice, bob, carol } = await game();
    await finish(alice, bob, carol);
    for (const role of ["player", "spectator"] as const) {
      expect(await joinAs(code, `New ${role}`, role)).toEqual({
        status: 409,
        body: { code: "GAME_NOT_IN_LOBBY" },
      });
    }
  });

  it("away host on the end screen is replaced by a present player", async () => {
    const { alice, bob, carol } = await game();
    await finish(alice, bob, carol);
    await away(alice, bob);
    expect(bob.lastRoom()!.hostId).toBe(bob.playerId);
    expect(await bob.send("room:new_game")).toEqual({ ok: true });
    await waitFor(() => bob.lastRoom()?.phase === "LOBBY");
    expect(bob.lastRoom()!.players.map((p) => p.name)).toEqual(["Bob", "Carol"]);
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

  it("replay requires a member token of the room", async () => {
    const { code, alice, bob, carol } = await game();
    await finish(alice, bob, carol);
    const unauthorized = { status: 401, body: { code: "UNAUTHORIZED" } };
    expect(await replay(code, undefined)).toEqual(unauthorized);
    expect(await replay(code, "nope")).toEqual(unauthorized);
    const other = await game();
    expect(await replay(code, other.alice.token)).toEqual(unauthorized);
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
    const joined = await joinAs(code, "Sam", "spectator");
    const sam = track(await connectClient(app, "Sam", joined.body.session));
    expect((await replay(code, sam.token)).status).toBe(409);
    await finish(alice, bob, carol);
    const res = await replay(code, sam.token);
    expect(res.status).toBe(200);
    expect(res.body.hands[carol.playerId]).toEqual(HANDS.Carol);
  });
});
