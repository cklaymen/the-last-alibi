import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_GRACE_MS } from "../src/modules/presence/index.js";
import { connectClient, createRoom, FakeTime, http, join, settle, startApp, waitFor, type Client, type TestApp } from "./helpers.js";

let app: TestApp;
const time = new FakeTime();
let open: Client[] = [];
beforeAll(async () => {
  app = await startApp({ time });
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
const presenceOf = (observer: Client, id: string) =>
  [...(observer.lastRoom()?.players ?? []), ...(observer.lastRoom()?.spectators ?? [])].find((m) => m.id === id)
    ?.presence;

/** Disconnects `client` and waits until `observer` sees it offline. */
async function drop(client: Client, observer: Client): Promise<void> {
  await waitFor(() => presenceOf(observer, client.playerId) === "online");
  client.socket.disconnect();
  await waitFor(() => presenceOf(observer, client.playerId) === "offline");
}

describe("presence", () => {
  it("online / offline in room:state and to the game", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob"]);
    const [alice, bob] = track(clients) as [Client, Client];
    await drop(bob, alice);
    await waitFor(() => app.game.events(code).some((e) => e.type === "player.presence" && e.status === "offline"));
    expect(app.game.events(code)).toContainEqual({ type: "player.presence", playerId: bob.playerId, status: "offline" });
  });

  it("without a game an away member is removed from the room", async () => {
    const { clients } = await createRoom(app, ["Alice", "Bob"]);
    const [alice, bob] = track(clients) as [Client, Client];
    expect(await alice.send("room:change_game")).toEqual({ ok: true });
    await drop(alice, bob);
    time.advance(DEFAULT_GRACE_MS);
    await waitFor(() => bob.lastRoom()?.players.length === 1);
    expect(bob.lastRoom()!.hostId).toBe(bob.playerId);
  });

  it("game setup: the game removes an away player, so does the room", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob"]);
    const [alice, bob] = track(clients) as [Client, Client];
    await drop(bob, alice);
    time.advance(DEFAULT_GRACE_MS);
    await waitFor(() => alice.lastRoom()?.players.length === 1);
    expect(app.game.players(code)).toEqual([alice.playerId]);
  });

  it("during play an away player stays (player.presence away), back online → online", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob"]);
    const [alice, bob] = track(clients) as [Client, Client];
    app.game.start(code);
    await drop(bob, alice);
    time.advance(DEFAULT_GRACE_MS);
    await waitFor(() => presenceOf(alice, bob.playerId) === "away");
    await waitFor(() => app.game.events(code).some((e) => e.type === "player.presence" && e.status === "away"));
    expect(app.game.players(code)).toEqual([alice.playerId, bob.playerId]);

    const back = track([await connectClient(app, "Bob", { playerId: bob.playerId, token: bob.token })])[0]!;
    await waitFor(() => presenceOf(back, bob.playerId) === "online");
    await waitFor(() => app.game.events(code).length > 0 && JSON.stringify(app.game.events(code).at(-1)).includes("online"));
    expect(app.game.events(code).at(-1)).toEqual({ type: "player.presence", playerId: bob.playerId, status: "online" });
  });

  it("an away host is replaced by a present member (host.changed)", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob"]);
    const [alice, bob] = track(clients) as [Client, Client];
    app.game.start(code);
    await drop(alice, bob);
    time.advance(DEFAULT_GRACE_MS);
    await waitFor(() => bob.lastRoom()?.hostId === bob.playerId);
    await waitFor(() => app.game.events(code).some((e) => e.type === "host.changed"));
    expect(app.game.events(code)).toContainEqual({ type: "host.changed", hostId: bob.playerId });
  });

  it("a spectator is removed after the grace period, also during play; never reported to the game", async () => {
    const { code, clients } = await createRoom(app, ["Alice", "Bob"], ["Watcher"]);
    const [alice, , watcher] = track(clients) as [Client, Client, Client];
    app.game.start(code);
    await drop(watcher, alice);
    time.advance(DEFAULT_GRACE_MS);
    await waitFor(() => alice.lastRoom()?.spectators.length === 0);
    expect(app.game.events(code).some((e) => e.type === "player.presence" && e.playerId === watcher.playerId)).toBe(false);
  });

  it("a member who never connects is removed after the grace period; the last one deletes the room", async () => {
    const created = await http<{ room: { code: string } }>(app, "POST", "/rooms", { playerName: "Solo" });
    const code = created.body.room.code;
    expect((await join(app, code, "Ghost")).status).toBe(200);
    time.advance(DEFAULT_GRACE_MS);
    await settle(100);
    expect((await http(app, "GET", `/rooms/${code}`)).status).toBe(404);
    await waitFor(() => !app.game.sessions.has(code));
  });
});
