import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { io, type Socket } from "socket.io-client";
import type { PublicRoom, RoomSessionResponse } from "@mystery-game/contracts";
import {
  connectClient,
  connectSocket,
  createRoom,
  FakeTime,
  http,
  settle,
  startApp,
  waitFor,
  type Client,
  type TestApp,
} from "./helpers.js";

const GRACE_MS = 5000;
const THROTTLE_MS = 1000;

let app: TestApp;
let time: FakeTime;
let open: { disconnect(): unknown }[] = [];
beforeAll(async () => {
  time = new FakeTime();
  app = await startApp({ graceMs: GRACE_MS, time });
});
afterEach(() => {
  for (const s of open) s.disconnect();
  open = [];
});
afterAll(async () => {
  await app.close();
});

interface Watcher {
  socket: Socket;
  lists: PublicRoom[][];
  last(): PublicRoom[];
  entry(code: string): PublicRoom | undefined;
}

async function watchRooms(): Promise<Watcher> {
  const socket = io(`${app.url}/rooms`, {
    transports: ["websocket"],
    forceNew: true,
    reconnection: false,
  });
  open.push(socket);
  const lists: PublicRoom[][] = [];
  socket.on("rooms:list", (list: PublicRoom[]) => lists.push(list));
  await waitFor(() => lists.length > 0);
  const last = () => lists.at(-1) ?? [];
  return { socket, lists, last, entry: (code) => last().find((r) => r.code === code) };
}

/** Fires the pending throttled broadcast and lets it arrive. */
async function flush(): Promise<void> {
  time.advance(THROTTLE_MS);
  await settle();
}

async function publicRoom(names: string[]): Promise<{ code: string; clients: Client[] }> {
  const room = await createRoom(app, names);
  open.push(...room.clients.map((c) => c.socket));
  const res = await room.clients[0]!.send("room:settings", { visibility: "public" });
  if (!res.ok) throw new Error(`settings failed: ${res.code}`);
  return room;
}

async function join(code: string, name: string, role: "player" | "spectator"): Promise<Client> {
  const res = await http<RoomSessionResponse>(app, "POST", "/rooms/join", {
    playerName: name,
    roomCode: code,
    role,
  });
  if (res.status !== 200) throw new Error(`join failed: ${JSON.stringify(res.body)}`);
  const client = await connectClient(app, name, res.body.session);
  open.push(client.socket);
  return client;
}

describe("public rooms namespace", () => {
  it("new connection receives the current public list", async () => {
    const { code } = await publicRoom(["Alice"]);
    await flush();
    const watcher = await watchRooms();
    expect(watcher.entry(code)).toEqual({
      code,
      hostName: "Alice",
      playerCount: 1,
      maxPlayers: 6,
      spectatorCount: 0,
      phase: "LOBBY",
      settings: expect.objectContaining({ visibility: "public", allowSpectators: true }),
    });
  });

  it("private rooms are never listed", async () => {
    const watcher = await watchRooms();
    const { code } = await createRoom(app, ["Alice", "Bob"]);
    await flush();
    expect(watcher.lists.flat().some((r) => r.code === code)).toBe(false);
  });

  it("list follows visibility, phase and membership changes", async () => {
    const watcher = await watchRooms();
    const { code, clients } = await publicRoom(["Alice"]);
    const [host] = clients;
    await flush();
    expect(watcher.entry(code)?.playerCount).toBe(1);

    const bob = await join(code, "Bob", "player");
    await flush();
    expect(watcher.entry(code)?.playerCount).toBe(2);

    await join(code, "Carol", "spectator");
    await flush();
    expect(watcher.entry(code)?.spectatorCount).toBe(1);

    await host!.send("room:choose_character", { characterId: "red" });
    await bob.send("room:choose_character", { characterId: "yellow" });
    expect((await host!.send("room:start")).ok).toBe(true);
    await flush();
    expect(watcher.entry(code)?.phase).toBe("IN_PROGRESS");

    // Room fields may change during the game; house rules may not.
    expect((await host!.send("room:settings", { roomCards: 2 })).ok).toBe(false);
    expect((await host!.send("room:settings", { allowSpectators: false })).ok).toBe(true);
    await flush();
    expect(watcher.entry(code)).toBeUndefined();
    expect((await host!.send("room:settings", { allowSpectators: true })).ok).toBe(true);
    await flush();
    expect(watcher.entry(code)?.phase).toBe("IN_PROGRESS");

    // A second room checks the lobby cases.
    const other = await publicRoom(["Dave", "Eve"]);
    const [dave, eve] = other.clients;
    await dave!.send("room:settings", { allowSpectators: false });
    await dave!.send("room:choose_character", { characterId: "red" });
    await eve!.send("room:choose_character", { characterId: "yellow" });
    await flush();
    expect(watcher.entry(other.code)?.settings.allowSpectators).toBe(false);
    expect((await dave!.send("room:start")).ok).toBe(true);
    await flush();
    expect(watcher.entry(other.code)).toBeUndefined();

    const third = await publicRoom(["Frank"]);
    await flush();
    expect(watcher.entry(third.code)).toBeDefined();
    await third.clients[0]!.send("room:settings", { visibility: "private" });
    await flush();
    expect(watcher.entry(third.code)).toBeUndefined();

    const fourth = await publicRoom(["Gina"]);
    await flush();
    expect(watcher.entry(fourth.code)).toBeDefined();
    fourth.clients[0]!.socket.disconnect();
    await settle();
    time.advance(GRACE_MS);
    await flush();
    expect(watcher.entry(fourth.code)).toBeUndefined();

  });

  it("changes within the throttle window produce one broadcast", async () => {
    const watcher = await watchRooms();
    await flush();
    const before = watcher.lists.length;
    const { code } = await publicRoom(["Alice"]);
    await join(code, "Bob", "player");
    await join(code, "Carol", "spectator");
    await settle();
    expect(watcher.lists.length).toBe(before);
    await flush();
    expect(watcher.lists.length).toBe(before + 1);
    expect(watcher.entry(code)).toMatchObject({ playerCount: 2, spectatorCount: 1 });
    await flush();
    expect(watcher.lists.length).toBe(before + 1);
  });

  it("entry contains only the host name", async () => {
    const watcher = await watchRooms();
    const { code } = await publicRoom(["Hostname", "Otherplayer"]);
    await join(code, "Watchername", "spectator");
    await flush();
    const raw = JSON.stringify(watcher.entry(code));
    expect(raw).toContain("Hostname");
    expect(raw).not.toContain("Otherplayer");
    expect(raw).not.toContain("Watchername");
  });

  it("orders lobby rooms with a free seat first, then by player count", async () => {
    const watcher = await watchRooms();
    const small = await publicRoom(["Solo"]);
    const big = await publicRoom(["Ann", "Ben", "Cid"]);
    await flush();
    const codes = watcher.last().map((r) => r.code);
    expect(codes.indexOf(big.code)).toBeLessThan(codes.indexOf(small.code));
  });

  it("the game namespace still requires a token", async () => {
    const socket = connectSocket(app, undefined);
    open.push(socket);
    await expect(
      new Promise((resolve, reject) => {
        socket.once("connect", () => resolve("connected"));
        socket.once("connect_error", reject);
      }),
    ).rejects.toThrow();
  });
});
