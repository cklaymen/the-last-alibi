import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { CardId, ErrorResponse, RoomSessionResponse, Scenario } from "@mystery-game/contracts";
import {
  applyScenario,
  connectClient,
  createRoom,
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

async function joinAs(
  code: string,
  name: string,
  role: "player" | "spectator",
): Promise<{ status: number; body: RoomSessionResponse & ErrorResponse }> {
  return http(app, "POST", "/rooms/join", { playerName: name, roomCode: code, role });
}

async function spectate(code: string, name: string): Promise<Client> {
  const res = await joinAs(code, name, "spectator");
  if (res.status !== 200) throw new Error(`spectator join failed: ${JSON.stringify(res.body)}`);
  return track(await connectClient(app, name, res.body.session));
}

/** Recursively collects values of a given key. */
function valuesOfKey(value: unknown, key: string, out: unknown[] = []): unknown[] {
  if (Array.isArray(value)) value.forEach((v) => valuesOfKey(v, key, out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (k === key) out.push(v);
      valuesOfKey(v, key, out);
    }
  }
  return out;
}

const ENVELOPE = { suspect: "green", weapon: "rope", room: "study" } as const;
const HANDS: Record<string, CardId[]> = {
  Alice: ["red", "yellow", "blue", "candlestick", "revolver", "kitchen", "ballroom", "conservatory", "lounge"],
  Bob: ["white", "purple", "dagger", "lead_pipe", "wrench", "dining_room", "billiard_room", "library", "hall"],
};
const suggestionScenario: Scenario = {
  envelope: ENVELOPE,
  hands: HANDS,
  pawns: { red: { kind: "room", roomId: "kitchen" } },
  summonedTo: { Alice: "kitchen" },
  activePlayer: "Alice",
  dice: [[3, 4]],
};

function expectNoPrivateData(spectator: Client): void {
  expect(spectator.events.some((e) => e.event === "game:private")).toBe(false);
  for (const e of spectator.events) {
    expect(valuesOfKey(e.payload, "hand")).toEqual([]);
    expect(valuesOfKey(e.payload, "cardId")).toEqual([]);
    // `settings.roomCards` is the public count setting; private room cards would be an object.
    for (const v of valuesOfKey(e.payload, "roomCards")) expect(typeof v).toBe("number");
  }
}

describe("joining as spectator", () => {
  it("spectator joins over HTTP and appears in room:state spectators", async () => {
    const { code, clients } = await createRoom(app, ["Alice"]);
    const [alice] = track(clients) as [Client];
    const sam = await spectate(code, "Sam");
    await waitFor(() => alice.lastRoom()?.spectators[0]?.presence === "online");
    expect(alice.lastRoom()!.spectators).toEqual([{ id: sam.playerId, name: "Sam", presence: "online" }]);
    expect(alice.lastRoom()!.players).toHaveLength(1);
    expect(sam.lastRoom()!.spectators[0]!.id).toBe(sam.playerId);
  });

  it("joining a running game as spectator respects allowSpectators", async () => {
    const { code, clients } = await startedRoom(app, ["Alice", "Bob"]);
    track(clients);
    expect(await joinAs(code, "Paul", "player")).toEqual({
      status: 409,
      body: { code: "GAME_NOT_IN_LOBBY" },
    });
    const sam = await spectate(code, "Sam");
    expect(sam.lastPublic()).toBeDefined();

    const other = await startedRoom(app, ["Dan", "Eve"]);
    track(other.clients);
    await applyScenario(app, other.code, { settings: { allowSpectators: false } });
    const res = await joinAs(other.code, "Sam", "spectator");
    expect(res.body).toEqual({ code: "SPECTATORS_DISABLED" });
    expect(res.status).toBe(409);
  });

  it("spectator game command returns NOT_A_PLAYER", async () => {
    const { code, clients } = await startedRoom(app, ["Alice", "Bob"]);
    track(clients);
    const sam = await spectate(code, "Sam");
    expect(await sam.send("turn:roll")).toEqual({ ok: false, code: "NOT_A_PLAYER" });
  });
});

describe("spectator privacy", () => {
  it("spectator socket never receives game:private during a game", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob"]);
    const [alice, bob] = track(clients) as [Client, Client];
    const sam = await spectate(code, "Sam");
    await alice.send("room:choose_character", { characterId: "red" });
    await bob.send("room:choose_character", { characterId: "yellow" });
    expect(await alice.send("room:start")).toEqual({ ok: true });
    await waitFor(() => sam.lastPublic() !== undefined && bob.lastPrivate() !== undefined);
    await applyScenario(app, code, suggestionScenario);

    expect(await alice.send("turn:suggest", { suspect: "white", weapon: "dagger" })).toEqual({ ok: true });
    await waitFor(() => bob.lastPrivate()?.disproveRequest != null);
    expect(await bob.send("turn:disprove", { cardId: "dagger" })).toEqual({ ok: true });
    await waitFor(() => (alice.lastPrivate()?.seenCards.length ?? 0) > 0);
    expect(await alice.send("turn:end")).toEqual({ ok: true });
    await waitFor(() => bob.lastPrivate()?.availableActions.includes("roll") === true);
    expect(await bob.send("turn:roll")).toEqual({ ok: true });
    await waitFor(() => sam.lastPublic()?.turn.dice !== null);
    await settle();

    expect(sam.lastPublic()!.events.map((e) => e.event.type)).toEqual(
      expect.arrayContaining(["suggested", "card_shown", "rolled"]),
    );
    expectNoPrivateData(sam);
  });

  it("player who switched to spectator gets no game:private in the next game", async () => {
    const { clients } = await createRoom(app, ["Alice", "Bob", "Carol"]);
    const [alice, bob, carol] = track(clients) as [Client, Client, Client];
    expect(await carol.send("room:set_role", { role: "spectator" })).toEqual({ ok: true });
    await alice.send("room:choose_character", { characterId: "red" });
    await bob.send("room:choose_character", { characterId: "yellow" });
    expect(await alice.send("room:start")).toEqual({ ok: true });
    await waitFor(() => carol.lastPublic() !== undefined && bob.lastPrivate() !== undefined);
    await settle();
    expect(carol.lastPublic()!.players.map((p) => p.id)).not.toContain(carol.playerId);
    expectNoPrivateData(carol);

    // A fresh socket gets the snapshot without private state too.
    const again = track(await connectClient(app, "Carol", { playerId: carol.playerId, token: carol.token }));
    await waitFor(() => again.lastPublic() !== undefined);
    await settle();
    expectNoPrivateData(again);
  });
});

describe("room:set_role", () => {
  it("room:set_role switches roles in the lobby", async () => {
    const { clients } = await createRoom(app, ["Alice", "Bob"]);
    const [alice, bob] = track(clients) as [Client, Client];
    await bob.send("room:choose_character", { characterId: "yellow" });
    expect(await bob.send("room:set_role", { role: "spectator" })).toEqual({ ok: true });
    await waitFor(() => alice.lastRoom()?.spectators.length === 1);
    expect(alice.lastRoom()!.players.map((p) => p.id)).toEqual([alice.playerId]);
    expect(alice.lastRoom()!.spectators).toEqual([{ id: bob.playerId, name: "Bob", presence: "online" }]);

    expect(await bob.send("room:set_role", { role: "player" })).toEqual({ ok: true });
    await waitFor(() => alice.lastRoom()?.players.length === 2);
    expect(alice.lastRoom()!.players[1]).toEqual({ id: bob.playerId, name: "Bob", presence: "online" });
    expect(alice.lastRoom()!.spectators).toEqual([]);
  });

  it("room:set_role returns GAME_NOT_IN_LOBBY in a game", async () => {
    const { code, clients } = await startedRoom(app, ["Alice", "Bob"]);
    const [alice] = track(clients) as [Client];
    const sam = await spectate(code, "Sam");
    expect(await alice.send("room:set_role", { role: "spectator" })).toEqual({
      ok: false,
      code: "GAME_NOT_IN_LOBBY",
    });
    expect(await sam.send("room:set_role", { role: "player" })).toEqual({
      ok: false,
      code: "GAME_NOT_IN_LOBBY",
    });
  });

  it("spectator host can change settings and start the game", async () => {
    const { clients } = await createRoom(app, ["Alice", "Bob", "Carol"]);
    const [alice, bob, carol] = track(clients) as [Client, Client, Client];
    expect(await alice.send("room:set_role", { role: "spectator" })).toEqual({ ok: true });
    expect(await alice.send("room:settings", { autoNotes: false })).toEqual({ ok: true });
    await bob.send("room:choose_character", { characterId: "red" });
    await carol.send("room:choose_character", { characterId: "yellow" });
    expect(await alice.send("room:start")).toEqual({ ok: true });
    await waitFor(() => alice.lastPublic() !== undefined && bob.lastPrivate() !== undefined);
    expect(alice.lastPublic()!.settings.autoNotes).toBe(false);
    expect(alice.lastPublic()!.turnOrder).not.toContain(alice.playerId);
    expect(await alice.send("room:choose_character", { characterId: "white" })).toEqual({
      ok: false,
      code: "NOT_A_PLAYER",
    });
  });
});

describe("spectator removal", () => {
  it("disconnected spectator is removed after grace during a game", async () => {
    const { code, clients } = await startedRoom(app, ["Alice", "Bob"]);
    const [alice] = track(clients) as [Client];
    const sam = await spectate(code, "Sam");
    await waitFor(() => alice.lastRoom()?.spectators[0]?.presence === "online");
    sam.socket.disconnect();
    await waitFor(() => alice.lastRoom()?.spectators[0]?.presence === "offline");
    time.advance(GRACE_MS);
    await waitFor(() => alice.lastRoom()?.spectators.length === 0);
    expect(alice.lastRoom()!.phase).toBe("IN_PROGRESS");
    expect((await http(app, "GET", `/rooms/${code}/session`, undefined, sam.token)).status).toBe(401);
  });

  it("host kicks a spectator during a game", async () => {
    const { code, clients } = await startedRoom(app, ["Alice", "Bob"]);
    const [alice] = track(clients) as [Client];
    const sam = await spectate(code, "Sam");
    expect(await alice.send("room:kick", { playerId: sam.playerId })).toEqual({ ok: true });
    await waitFor(() => sam.events.some((e) => e.event === "room:kicked"));
    await waitFor(() => alice.lastRoom()?.spectators.length === 0);
  });
});
