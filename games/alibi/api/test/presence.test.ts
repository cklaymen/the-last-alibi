import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { CardId, Scenario } from "@mystery-game/contracts";
import {
  applyScenario,
  presenceOf,
  sessionEvent,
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

const track = (clients: Client[]): Client[] => {
  open.push(...clients);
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

const presence = (code: string, playerId: string, status: "online" | "offline" | "away") =>
  sessionEvent(app, code, { type: "player.presence", playerId, status });

/** Presence is reported by the platform (`player.presence`); sockets do not change it. */
describe("presence during a game", () => {
  it("players start online; offline is shown without changing turns", async () => {
    const { code, clients } = await startedSession(app, ["Alice", "Bob"]);
    const [alice, bob] = track(clients) as [Client, Client];
    expect(presenceOf(alice, bob.playerId)).toBe("online");
    await presence(code, bob.playerId, "offline");
    await waitFor(() => presenceOf(alice, bob.playerId) === "offline");
    expect(alice.lastPublic()!.players.find((p) => p.id === bob.playerId)!.presence).toBe("offline");
  });

  it("away player: auto-disprove, turn skipped, normal turns again once online", async () => {
    const { code, clients } = await startedSession(app, ["Alice", "Bob", "Carol"]);
    const [alice, bob, carol] = track(clients) as [Client, Client, Client];
    await applyScenario(app, code, scenario);

    await presence(code, bob.playerId, "away");
    await waitFor(() => presenceOf(alice, bob.playerId) === "away");
    expect(alice.lastPublic()!.players.find((p) => p.id === bob.playerId)!.presence).toBe("away");

    // Bob holds white + dagger → the server shows one for him.
    expect(await alice.send("turn:suggest", { suspect: "white", weapon: "dagger" })).toEqual({ ok: true });
    await waitFor(() => (alice.lastPrivate()?.seenCards.length ?? 0) === 1);
    const seen = alice.lastPrivate()!.seenCards[0]!;
    expect(seen.fromPlayerId).toBe(bob.playerId);
    expect(["white", "dagger"]).toContain(seen.cardId);
    expect(alice.lastPublic()!.turn.pendingSuggestion).toBeNull();

    // Alice ends the turn → Bob's turn is skipped → Carol.
    expect(await alice.send("turn:end")).toEqual({ ok: true });
    await waitFor(() => carol.lastPublic()?.turn.playerId === carol.playerId);
    expect(carol.lastPublic()!.events.slice(-2).map((e) => e.event)).toEqual([
      { type: "turn_ended", playerId: alice.playerId },
      { type: "turn_skipped", playerId: bob.playerId },
    ]);

    await presence(code, bob.playerId, "online");
    await waitFor(() => presenceOf(carol, bob.playerId) === "online");

    // Carol → Alice → Bob plays normally again.
    expect(await carol.send("turn:end")).toEqual({ ok: true });
    await waitFor(() => alice.lastPublic()?.turn.playerId === alice.playerId);
    expect(await alice.send("turn:end")).toEqual({ ok: true });
    await waitFor(() => bob.lastPublic()?.turn.playerId === bob.playerId);
    expect(bob.lastPrivate()!.availableActions.length).toBeGreaterThan(0);
  });

  it("an active player who becomes away is skipped right away", async () => {
    const { code, clients } = await startedSession(app, ["Alice", "Bob", "Carol"]);
    const [alice, bob, carol] = track(clients) as [Client, Client, Client];
    await applyScenario(app, code, { activePlayer: "Bob" });
    await presence(code, bob.playerId, "away");
    await waitFor(() => carol.lastPublic()?.turn.playerId === carol.playerId);
    expect(carol.lastPublic()!.events.at(-1)!.event).toEqual({ type: "turn_skipped", playerId: bob.playerId });
    expect(alice.lastRoom()!.phase).toBe("IN_PROGRESS");
  });

  it("disconnecting a socket does not change presence (the platform reports it)", async () => {
    const { clients } = await startedSession(app, ["Alice", "Bob"]);
    const [alice, bob] = track(clients) as [Client, Client];
    bob.socket.disconnect();
    await new Promise((r) => setTimeout(r, 100));
    expect(presenceOf(alice, bob.playerId)).toBe("online");
  });
});
