import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { CardId, Scenario } from "@mystery-game/contracts";
import {
  applyScenario,
  connectClient,
  createSession,
  member,
  platform,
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

/** A spectator token of the session (the platform issues it; the game keeps no spectator list). */
async function spectate(code: string, name: string): Promise<Client> {
  return track(await connectClient(app, await member(code, name, "spectator")));
}

/** A spectator token for an existing member id (e.g. a player who switched role). */
async function spectateAs(code: string, id: string, nick: string): Promise<Client> {
  const token = await signToken({ sub: id, nick, role: "spectator", sessionId: code });
  return track(await connectClient(app, { id, nick, role: "spectator", token }));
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

describe("spectator tokens", () => {
  it("a spectator gets room:state but is not a player", async () => {
    const { code, clients } = await createSession(app, ["Alice"]);
    const [alice] = track(clients) as [Client];
    const sam = await spectate(code, "Sam");
    expect(sam.lastRoom()!.players.map((p) => p.id)).toEqual([alice.playerId]);
    expect(await sam.send("room:choose_character", { characterId: "red" })).toEqual({
      ok: false,
      code: "NOT_A_PLAYER",
    });
  });

  it("a spectator joins a running game and gets the public state; game commands are NOT_A_PLAYER", async () => {
    const { code, clients } = await startedSession(app, ["Alice", "Bob"]);
    track(clients);
    const sam = await spectate(code, "Sam");
    await waitFor(() => sam.lastPublic() !== undefined);
    expect(await sam.send("turn:roll")).toEqual({ ok: false, code: "NOT_A_PLAYER" });
    expect(await sam.send("turn:end")).toEqual({ ok: false, code: "NOT_A_PLAYER" });
    await settle();
    expectNoPrivateData(sam);
  });

  it("a spectator token with the id of a player still gets no game:private", async () => {
    const { code, clients } = await startedSession(app, ["Alice", "Bob"]);
    const [, bob] = track(clients) as [Client, Client];
    const asSpectator = await spectateAs(code, bob.playerId, "Bob");
    await waitFor(() => asSpectator.lastPublic() !== undefined);
    await settle();
    expectNoPrivateData(asSpectator);
    expect(await asSpectator.send("turn:roll")).toEqual({ ok: false, code: "NOT_A_PLAYER" });
  });
});

describe("spectator privacy", () => {
  it("spectator socket never receives game:private during a game", async () => {
    const { code, clients } = await createSession(app, ["Alice", "Bob"]);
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

  it("a player who became a spectator (removed with reason spectate) gets no game:private", async () => {
    const { code, clients } = await createSession(app, ["Alice", "Bob", "Carol"]);
    const [alice, bob, carol] = track(clients) as [Client, Client, Client];
    expect((await platform(app, "DELETE", `/sessions/${code}/players/${carol.playerId}?reason=spectate`)).status).toBe(200);
    // The old player socket is closed; the platform reissues a spectator token.
    await waitFor(() => carol.events.some((e) => e.event === "disconnect"));
    const again = await spectateAs(code, carol.playerId, "Carol");

    await alice.send("room:choose_character", { characterId: "red" });
    await bob.send("room:choose_character", { characterId: "yellow" });
    expect(await alice.send("room:start")).toEqual({ ok: true });
    await waitFor(() => again.lastPublic() !== undefined && bob.lastPrivate() !== undefined);
    await settle();
    expect(again.lastPublic()!.players.map((p) => p.id)).not.toContain(carol.playerId);
    expectNoPrivateData(again);
  });
});

describe("spectating host", () => {
  it("a host who is not a player can change settings and start the game", async () => {
    const { code, clients, spectators } = await createSession(app, ["Bob", "Carol"], ["Alice"]);
    const [bob, carol] = track(clients) as [Client, Client];
    const [alice] = track(spectators) as [Client];
    await platform(app, "POST", `/sessions/${code}/events`, { type: "host.changed", hostId: alice.playerId });
    await waitFor(() => bob.lastRoom()?.hostId === alice.playerId);
    expect(await alice.send("room:settings", { autoNotes: false })).toEqual({ ok: true });
    await bob.send("room:choose_character", { characterId: "red" });
    await carol.send("room:choose_character", { characterId: "yellow" });
    expect(await alice.send("room:start")).toEqual({ ok: true });
    await waitFor(() => alice.lastPublic() !== undefined && bob.lastPrivate() !== undefined);
    expect(alice.lastPublic()!.settings.autoNotes).toBe(false);
    expect(alice.lastPublic()!.turnOrder).not.toContain(alice.playerId);
  });
});
