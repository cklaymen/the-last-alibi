import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { io, type Socket } from "socket.io-client";
import { randomInt, randomUUID } from "node:crypto";
import type {
  ClientToServerEvents,
  CommandResult,
  PrivateGameState,
  PublicGameState,
  RoomSummary,
  Scenario,
  ServerToClientEvents,
} from "@mystery-game/contracts";
import type { CharacterId } from "@mystery-game/game";
import { DEV_PLATFORM_SECRET, signGameToken, type GameTokenClaims, type MemberRole } from "@party-games/game-sdk";
import { AppModule, configureApp } from "../src/app.module.js";
import { CLOCK, TIMER, type Clock, type Timer } from "../src/modules/game/index.js";

/** Secret of the test app (also used to sign member tokens). */
export const SECRET = DEV_PLATFORM_SECRET;
export const API = "/games/alibi/api";
export const SOCKET_PATH = "/games/alibi/socket.io";

export interface TestApp {
  url: string;
  close(): Promise<void>;
}

export interface StartOptions {
  /** Fake time for both TIMER and CLOCK (default: real time). */
  time?: FakeTime;
}

/** Manually advanced Timer + Clock; `advance` fires due callbacks in order. */
export class FakeTime implements Timer, Clock {
  private current = 0;
  private tasks: { at: number; callback: () => void; cancelled: boolean }[] = [];

  public now(): number {
    return this.current;
  }

  public schedule(ms: number, callback: () => void): () => void {
    const task = { at: this.current + ms, callback, cancelled: false };
    this.tasks.push(task);
    return () => {
      task.cancelled = true;
    };
  }

  public advance(ms: number): void {
    const end = this.current + ms;
    for (;;) {
      const due = this.tasks
        .filter((t) => !t.cancelled && t.at <= end)
        .sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      due.cancelled = true;
      this.current = due.at;
      due.callback();
    }
    this.current = end;
  }

  /** Number of scheduled callbacks still pending. */
  public pending(): number {
    return this.tasks.filter((t) => !t.cancelled).length;
  }
}

export async function startApp(options: StartOptions = {}): Promise<TestApp> {
  let builder = Test.createTestingModule({
    imports: [AppModule.forRoot({ enableTestApi: true, platformSecret: SECRET })],
  });
  if (options.time) {
    builder = builder
      .overrideProvider(TIMER)
      .useValue(options.time)
      .overrideProvider(CLOCK)
      .useValue(options.time);
  }
  const moduleRef = await builder.compile();
  const app: INestApplication = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.listen(0, "127.0.0.1");
  const url = (await app.getUrl()).replace("[::1]", "127.0.0.1");
  return { url, close: () => app.close() };
}

export interface HttpResult<T> {
  status: number;
  body: T;
}

/** `path` is relative to the API prefix (`/games/alibi/api`). */
export async function http<T = unknown>(
  app: TestApp,
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown,
  token?: string,
): Promise<HttpResult<T>> {
  const res = await fetch(`${app.url}${API}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: (await res.json()) as T };
}

export type RecordedEvent =
  | { event: "room:state"; payload: RoomSummary }
  | { event: "game:state"; payload: PublicGameState }
  | { event: "game:private"; payload: PrivateGameState }
  | { event: "disconnect"; payload: string };

export interface Member {
  id: string;
  nick: string;
  role: MemberRole;
  token: string;
}

export interface Client {
  name: string;
  playerId: string;
  role: MemberRole;
  token: string;
  socket: Socket<ServerToClientEvents, ClientToServerEvents>;
  events: RecordedEvent[];
  lastRoom(): RoomSummary | undefined;
  lastPublic(): PublicGameState | undefined;
  lastPrivate(): PrivateGameState | undefined;
  send(event: keyof ClientToServerEvents, payload?: unknown): Promise<CommandResult>;
}

export function connectSocket(
  app: TestApp,
  token: string | undefined,
): Socket<ServerToClientEvents, ClientToServerEvents> {
  return io(app.url, {
    path: SOCKET_PATH,
    transports: ["websocket"],
    forceNew: true,
    reconnection: false,
    ...(token !== undefined ? { auth: { token } } : {}),
  });
}

export async function connectClient(app: TestApp, member: Member): Promise<Client> {
  const socket = connectSocket(app, member.token);
  const events: RecordedEvent[] = [];
  socket.on("room:state", (payload) => events.push({ event: "room:state", payload }));
  socket.on("game:state", (payload) => events.push({ event: "game:state", payload }));
  socket.on("game:private", (payload) => events.push({ event: "game:private", payload }));
  socket.on("disconnect", (reason) => events.push({ event: "disconnect", payload: reason }));
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve());
    socket.once("connect_error", reject);
  });
  await waitFor(() => events.some((e) => e.event === "room:state"));
  const last = <E extends RecordedEvent["event"]>(event: E) =>
    (events.filter((e) => e.event === event).at(-1)?.payload) as
      | Extract<RecordedEvent, { event: E }>["payload"]
      | undefined;
  return {
    name: member.nick,
    playerId: member.id,
    role: member.role,
    token: member.token,
    socket,
    events,
    lastRoom: () => last("room:state"),
    lastPublic: () => last("game:state"),
    lastPrivate: () => last("game:private"),
    send: (event, payload = {}) =>
      new Promise<CommandResult>((resolve) => {
        (socket.emit as (e: string, p: unknown, ack: (r: CommandResult) => void) => void)(
          event,
          payload,
          resolve,
        );
      }),
  };
}

export async function waitFor(predicate: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("waitFor timed out");
    await new Promise((r) => setTimeout(r, 10));
  }
}

/** Lets in-flight socket broadcasts arrive. */
export const settle = (ms = 50): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Presence of `playerId` as seen in the last room:state of `observer`. */
export const presenceOf = (observer: Client, playerId: string): string | undefined =>
  observer.lastRoom()?.players.find((p) => p.id === playerId)?.presence;

/** A platform call (`Authorization: Bearer <PLATFORM_SECRET>`). */
export const platform = <T = unknown>(app: TestApp, method: "POST" | "DELETE", path: string, body?: unknown) =>
  http<T>(app, method, path, body, SECRET);

export function signToken(claims: Partial<GameTokenClaims> & { sessionId: string }, secret = SECRET): Promise<string> {
  return signGameToken(
    { sub: randomUUID(), nick: "Someone", role: "player", game: "alibi", ...claims },
    secret,
  );
}

/** A member with a fresh id and a signed token (not added to the game). */
export async function member(sessionId: string, nick: string, role: MemberRole = "player"): Promise<Member> {
  const id = randomUUID();
  return { id, nick, role, token: await signToken({ sub: id, nick, role, sessionId }) };
}

export const newSessionId = (): string => randomInt(100_000, 1_000_000).toString();

/** Adds a player as the platform does (`POST /sessions/:id/players`); throws on refusal. */
export async function addPlayer(app: TestApp, code: string, m: Member): Promise<void> {
  const res = await platform(app, "POST", `/sessions/${code}/players`, { id: m.id, nick: m.nick });
  if (res.status !== 200) throw new Error(`add player failed: ${JSON.stringify(res.body)}`);
}

/**
 * Creates a session as the platform does: the first name is the host, every name a
 * player (join order); optional spectators. All members are connected.
 */
export async function createSession(
  app: TestApp,
  names: string[],
  spectatorNames: string[] = [],
): Promise<{ code: string; clients: Client[]; spectators: Client[] }> {
  const code = newSessionId();
  const players = await Promise.all(names.map((n) => member(code, n)));
  const spectators = await Promise.all(spectatorNames.map((n) => member(code, n, "spectator")));
  const hostId = players[0]?.id ?? spectators[0]?.id ?? randomUUID();
  const created = await platform(app, "POST", "/sessions", { sessionId: code, hostId });
  if (created.status !== 201) throw new Error(`create failed: ${JSON.stringify(created.body)}`);
  for (const p of players) await addPlayer(app, code, p);
  const clients: Client[] = [];
  for (const p of players) clients.push(await connectClient(app, p));
  const watching: Client[] = [];
  for (const s of spectators) watching.push(await connectClient(app, s));
  return { code, clients, spectators: watching };
}

/** Sends a session event as the platform does. */
export async function sessionEvent(app: TestApp, code: string, event: unknown): Promise<void> {
  const res = await platform(app, "POST", `/sessions/${code}/events`, event);
  if (res.status !== 200) throw new Error(`event failed: ${JSON.stringify(res.body)}`);
  await settle();
}

const SEATS: CharacterId[] = ["red", "yellow", "white", "green", "blue", "purple"];

/** Creates a session, picks characters in seat order and starts the game. */
export async function startedSession(
  app: TestApp,
  names: string[],
  spectatorNames: string[] = [],
): Promise<{ code: string; clients: Client[]; spectators: Client[] }> {
  const room = await createSession(app, names, spectatorNames);
  for (const [i, client] of room.clients.entries()) {
    const res = await client.send("room:choose_character", { characterId: SEATS[i] });
    if (!res.ok) throw new Error(`choose_character failed: ${res.code}`);
  }
  const started = await room.clients[0]!.send("room:start");
  if (!started.ok) throw new Error(`start failed: ${started.code}`);
  await waitFor(() => room.clients.every((c) => c.lastPrivate() !== undefined));
  return room;
}

export async function applyScenario(app: TestApp, code: string, scenario: Scenario): Promise<void> {
  const res = await http(app, "POST", `/testing/sessions/${code}/scenario`, scenario);
  if (res.status !== 200) throw new Error(`scenario failed: ${JSON.stringify(res.body)}`);
  await settle();
}
