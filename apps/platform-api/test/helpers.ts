import "reflect-metadata";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { io, type Socket } from "socket.io-client";
import { DEV_PLATFORM_SECRET, type SessionEvent } from "@party-games/game-sdk";
import type {
  ClientToServerEvents,
  CommandResult,
  GameToken,
  RoomSessionResponse,
  RoomSummary,
  ServerToClientEvents,
} from "@party-games/platform-contracts";
import { AppModule, configureApp } from "../src/app.module.js";
import { TIMER, type Timer } from "../src/modules/presence/index.js";

export const SECRET = DEV_PLATFORM_SECRET;

// ── Fake game API (HTTP, session API of @party-games/game-sdk) ─────────────

export interface FakeRequest {
  method: string;
  path: string;
  authorization: string | undefined;
  body: unknown;
}

interface FakeSession {
  hostId: string;
  players: string[];
  started: boolean;
}

/**
 * Minimal game: max `maxPlayers` players; once `start(sessionId)` is called players can only
 * leave (`reason=left`). Records every request (events included).
 */
export class FakeGameApi {
  public readonly requests: FakeRequest[] = [];
  public readonly sessions = new Map<string, FakeSession>();
  public maxPlayers = 6;
  /** Runs before a request is handled: may delay it, or answer instead of the fake (e.g. a 500). */
  public intercept: ((req: FakeRequest) => Promise<{ status: number; json: unknown } | undefined>) | undefined;
  private server: Server | undefined;
  public url = "";

  public async listen(): Promise<void> {
    this.server = createServer((req, res) => {
      void readBody(req).then(async (body) => {
        const request = { method: req.method ?? "", path: new URL(req.url ?? "", "http://x").pathname, authorization: req.headers.authorization, body };
        const { status, json } =
          (await this.intercept?.(request)) ?? this.handle(req.method ?? "", req.url ?? "", body, req.headers.authorization);
        res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(json));
      });
    });
    await new Promise<void>((resolve) => this.server!.listen(0, "127.0.0.1", resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  public close(): Promise<void> {
    return new Promise((resolve) => this.server?.close(() => resolve()) ?? resolve());
  }

  public start(sessionId: string): void {
    this.sessions.get(sessionId)!.started = true;
  }

  public players(sessionId: string): string[] {
    return this.sessions.get(sessionId)?.players ?? [];
  }

  /** Events posted to `/sessions/:id/events`. */
  public events(sessionId: string): SessionEvent[] {
    return this.requests
      .filter((r) => r.path === `/games/alibi/api/sessions/${sessionId}/events`)
      .map((r) => r.body as SessionEvent);
  }

  private handle(method: string, url: string, body: unknown, authorization: string | undefined) {
    const { pathname, searchParams } = new URL(url, "http://x");
    this.requests.push({ method, path: pathname, authorization, body });
    if (authorization !== `Bearer ${SECRET}`) return reply(401, { code: "UNAUTHORIZED" });
    const parts = pathname.replace("/games/alibi/api/sessions", "").split("/").filter(Boolean);
    const [id, sub, playerId] = parts;
    if (method === "POST" && parts.length === 0) {
      const { sessionId, hostId } = body as { sessionId: string; hostId: string };
      if (!this.sessions.has(sessionId)) this.sessions.set(sessionId, { hostId, players: [], started: false });
      return reply(201, { ok: true });
    }
    const session = id ? this.sessions.get(id) : undefined;
    if (sub === "events") {
      if (session && (body as SessionEvent).type === "session.closed") this.sessions.delete(id!);
      return reply(200, { ok: true });
    }
    if (!session) return reply(404, { code: "ROOM_NOT_FOUND" });
    if (method === "POST" && sub === "players") {
      const player = body as { id: string };
      if (session.started) return reply(409, { code: "GAME_ALREADY_STARTED" });
      if (session.players.length >= this.maxPlayers) return reply(409, { code: "GAME_FULL" });
      if (!session.players.includes(player.id)) session.players.push(player.id);
      return reply(200, { ok: true });
    }
    if (method === "DELETE" && sub === "players" && playerId) {
      if (!session.players.includes(playerId)) return reply(404, { code: "PLAYER_NOT_FOUND" });
      if (session.started && searchParams.get("reason") !== "left")
        return reply(409, { code: "GAME_ALREADY_STARTED" });
      if (!session.started) session.players = session.players.filter((p) => p !== playerId);
      return reply(200, { ok: true });
    }
    return reply(404, { code: "INVALID_PAYLOAD" });
  }
}

const reply = (status: number, json: unknown) => ({ status, json });

async function readBody(req: IncomingMessage): Promise<unknown> {
  let raw = "";
  for await (const chunk of req) raw += String(chunk);
  return raw ? (JSON.parse(raw) as unknown) : undefined;
}

// ── Platform app ───────────────────────────────────────────────────────────

export interface TestApp {
  url: string;
  game: FakeGameApi;
  close(): Promise<void>;
}

/** Manually advanced Timer; `advance` fires due callbacks in order. */
export class FakeTime implements Timer {
  private current = 0;
  private tasks: { at: number; callback: () => void; cancelled: boolean }[] = [];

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
      const due = this.tasks.filter((t) => !t.cancelled && t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      due.cancelled = true;
      this.current = due.at;
      due.callback();
    }
    this.current = end;
  }
}

export async function startApp(options: { time?: FakeTime } = {}): Promise<TestApp> {
  const game = new FakeGameApi();
  await game.listen();
  let builder = Test.createTestingModule({
    imports: [AppModule.forRoot({ platformSecret: SECRET, gameApiUrls: { alibi: game.url } })],
  });
  if (options.time) builder = builder.overrideProvider(TIMER).useValue(options.time);
  const moduleRef = await builder.compile();
  const app: INestApplication = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.listen(0, "127.0.0.1");
  const url = (await app.getUrl()).replace("[::1]", "127.0.0.1");
  return {
    url,
    game,
    close: async () => {
      await app.close();
      await game.close();
    },
  };
}

export interface HttpResult<T> {
  status: number;
  body: T;
}

/** `path` is relative to the API prefix (`/api`). */
export async function http<T = unknown>(
  app: TestApp,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  token?: string,
): Promise<HttpResult<T>> {
  const res = await fetch(`${app.url}/api${path}`, {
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
  | { event: "game:token"; payload: GameToken }
  | { event: "room:kicked"; payload: undefined }
  | { event: "disconnect"; payload: string };

export interface Client {
  name: string;
  playerId: string;
  token: string;
  socket: Socket<ServerToClientEvents, ClientToServerEvents>;
  events: RecordedEvent[];
  lastRoom(): RoomSummary | undefined;
  lastToken(): GameToken | undefined;
  send(event: keyof ClientToServerEvents, payload?: unknown): Promise<CommandResult>;
}

export function connectSocket(app: TestApp, token: string | undefined): Socket<ServerToClientEvents, ClientToServerEvents> {
  return io(app.url, {
    transports: ["websocket"],
    forceNew: true,
    reconnection: false,
    ...(token !== undefined ? { auth: { token } } : {}),
  });
}

export async function connectClient(app: TestApp, name: string, session: RoomSessionResponse["session"]): Promise<Client> {
  const socket = connectSocket(app, session.token);
  const events: RecordedEvent[] = [];
  socket.on("room:state", (payload) => events.push({ event: "room:state", payload }));
  socket.on("game:token", (payload) => events.push({ event: "game:token", payload }));
  socket.on("room:kicked", () => events.push({ event: "room:kicked", payload: undefined }));
  socket.on("disconnect", (reason) => events.push({ event: "disconnect", payload: reason }));
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve());
    socket.once("connect_error", reject);
  });
  await waitFor(() => events.some((e) => e.event === "room:state"));
  const last = <E extends RecordedEvent["event"]>(event: E) =>
    events.filter((e) => e.event === event).at(-1)?.payload as Extract<RecordedEvent, { event: E }>["payload"] | undefined;
  return {
    name,
    playerId: session.playerId,
    token: session.token,
    socket,
    events,
    lastRoom: () => last("room:state"),
    lastToken: () => last("game:token"),
    send: (event, payload = {}) =>
      new Promise<CommandResult>((resolve) => {
        (socket.emit as (e: string, p: unknown, ack: (r: CommandResult) => void) => void)(event, payload, resolve);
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

/** Lets in-flight socket broadcasts and game calls arrive. */
export const settle = (ms = 50): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Joins as a spectator (everyone does); `becomePlayer` moves a connected client to the players. */
export async function join(app: TestApp, code: string, name: string): Promise<HttpResult<RoomSessionResponse>> {
  return http<RoomSessionResponse>(app, "POST", "/rooms/join", { playerName: name, roomCode: code });
}

export async function becomePlayer(client: Client): Promise<CommandResult> {
  return client.send("room:set_role", { role: "player" });
}

/**
 * Creates a room (the game is selected automatically) and connects every member; `names`
 * (host first) then become players in that order, `spectators` stay spectators.
 */
export async function createRoom(
  app: TestApp,
  names: string[],
  spectators: string[] = [],
): Promise<{ code: string; clients: Client[] }> {
  const [host, ...rest] = names;
  const created = await http<RoomSessionResponse>(app, "POST", "/rooms", { playerName: host });
  const code = created.body.room.code;
  const sessions = [created.body.session];
  for (const name of [...rest, ...spectators]) sessions.push((await join(app, code, name)).body.session);
  const all = [...names, ...spectators];
  const clients: Client[] = [];
  for (const [i, session] of sessions.entries()) clients.push(await connectClient(app, all[i] ?? "", session));
  for (const client of clients.slice(0, names.length)) await becomePlayer(client);
  return { code, clients };
}
