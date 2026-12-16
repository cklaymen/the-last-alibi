import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { io } from "socket.io-client";
import type { PublicRoom } from "@party-games/platform-contracts";
import { PUBLIC_ROOMS_THROTTLE_MS } from "../src/modules/public-rooms/index.js";
import { createRoom, FakeTime, join, settle, startApp, waitFor, type Client, type TestApp } from "./helpers.js";

let app: TestApp;
const time = new FakeTime();
let open: { disconnect(): unknown }[] = [];
beforeAll(async () => {
  app = await startApp({ time });
});
afterEach(() => {
  for (const s of open) s.disconnect();
  open = [];
});
afterAll(async () => {
  await app.close();
});

async function watchRooms(): Promise<{ lists: PublicRoom[][]; entry(code: string): PublicRoom | undefined }> {
  const socket = io(`${app.url}/rooms`, { transports: ["websocket"], forceNew: true, reconnection: false });
  open.push(socket);
  const lists: PublicRoom[][] = [];
  socket.on("rooms:list", (list: PublicRoom[]) => lists.push(list));
  await waitFor(() => lists.length > 0);
  return { lists, entry: (code) => lists.at(-1)?.find((r) => r.code === code) };
}

/** Fires the pending throttled broadcast and lets it arrive. */
async function flush(): Promise<void> {
  time.advance(PUBLIC_ROOMS_THROTTLE_MS);
  await settle();
}

async function room(names: string[], visibility: "public" | "private"): Promise<{ code: string; clients: Client[] }> {
  const created = await createRoom(app, names);
  open.push(...created.clients.map((c) => c.socket));
  expect(await created.clients[0]!.send("room:settings", { visibility })).toEqual({ ok: true });
  return created;
}

describe("public rooms (/rooms namespace)", () => {
  it("lists only public rooms: host, game, players / max, spectators", async () => {
    const pub = await room(["Alice", "Bob"], "public");
    const priv = await room(["Carol"], "private");
    expect((await join(app, pub.code, "Watcher", "spectator")).status).toBe(200);
    const watcher = await watchRooms();
    expect(watcher.entry(pub.code)).toEqual({
      code: pub.code,
      hostName: "Alice",
      game: "alibi",
      playerCount: 2,
      maxPlayers: 6,
      spectatorCount: 1,
    });
    expect(watcher.entry(priv.code)).toBeUndefined();
  });

  it("follows changes (throttled), also a room without a game", async () => {
    const watcher = await watchRooms();
    const pub = await room(["Dave"], "public");
    const before = watcher.lists.length;
    await settle();
    expect(watcher.lists.length).toBe(before);
    await flush();
    expect(watcher.entry(pub.code)?.playerCount).toBe(1);

    expect(await pub.clients[0]!.send("room:change_game")).toEqual({ ok: true });
    await flush();
    expect(watcher.entry(pub.code)).toMatchObject({ game: null, maxPlayers: null });

    expect(await pub.clients[0]!.send("room:settings", { visibility: "private" })).toEqual({ ok: true });
    await flush();
    expect(watcher.entry(pub.code)).toBeUndefined();
  });
});
