import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NICKNAME_KEY } from "../features/nickname/index.js";
import { saveSession } from "../features/session/index.js";
import { testRoom } from "../test/renderWithRoom.js";
import { App } from "./App.js";

type Handler = (...args: unknown[]) => void;
const handlers = new Map<string, Handler>();
const emitted: unknown[][] = [];
const ioMock = vi.fn((..._args: unknown[]) => ({
  on: (event: string, h: Handler) => handlers.set(event, h),
  timeout: () => ({
    emit: (event: string, payload: unknown, ack: (err: unknown, result: unknown) => void) => {
      emitted.push([event, payload]);
      ack(null, { ok: false, code: "GAME_FULL" });
    },
  }),
  connect: vi.fn(),
  removeAllListeners: vi.fn(),
  close: vi.fn(),
}));
vi.mock("socket.io-client", () => ({ io: (...args: unknown[]) => ioMock(...args) }));
const mount = vi.fn((_el: HTMLElement, _ctx: unknown) => vi.fn());
vi.mock("../features/game-slot/remotes.js", () => ({ loadMount: { alibi: async () => mount } }));

const room = { ...testRoom, game: null };

async function enterRoom(path = "/room/1234") {
  saveSession({ roomCode: "1234", token: "tok", playerId: "p1" });
  window.history.replaceState(null, "", path);
  vi.stubGlobal("fetch", vi.fn(async () =>
    new Response(JSON.stringify({ room, session: { playerId: "p1", token: "tok" } }), { status: 200 }),
  ));
  render(<App />);
  return screen.findByRole("button", { name: "Change nickname" });
}

describe("App shell", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    handlers.clear();
    mount.mockClear();
  });

  it("shows my nickname, the room bar and the game picker in a room without a game", async () => {
    expect(await enterRoom()).toHaveTextContent("Alice");
    await waitFor(() =>
      expect(ioMock).toHaveBeenLastCalledWith({ path: "/socket.io", auth: { token: "tok" } }),
    );
    expect(screen.getByRole("region", { name: "Room" })).toHaveTextContent("#1234");
    expect(screen.getByRole("button", { name: "Play The Last Alibi" })).toBeEnabled();
  });

  it("/games/<game> with a remembered nickname creates a room with that game and opens /room/<code>", async () => {
    localStorage.setItem(NICKNAME_KEY, "Alice");
    window.history.replaceState(null, "", "/games/alibi");
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify({ room: { ...room, game: "alibi" }, session: { playerId: "p1", token: "tok" } }), { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe("/room/1234"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toMatch(/\/rooms$/);
    expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toEqual({ playerName: "Alice", game: "alibi" });
  });

  it("/games/<game> without a nickname asks for it first", async () => {
    localStorage.removeItem(NICKNAME_KEY);
    window.history.replaceState(null, "", "/games/alibi");
    const fetchMock = vi.fn(async () => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);
    expect(screen.getByRole("heading", { name: "New room: The Last Alibi" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create room" })).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("with a game selected: stays at /room/<code> and mounts the game with my token", async () => {
    await enterRoom();
    act(() => handlers.get("room:state")!({ ...room, game: "alibi" }));
    expect(window.location.pathname).toBe("/room/1234");
    act(() => handlers.get("game:token")!({ game: "alibi", role: "player", token: "jwt-1" }));
    await waitFor(() => expect(mount).toHaveBeenCalledTimes(1));
    const ctx = mount.mock.calls[0]![1] as {
      session: { get: () => { token: string; me: unknown } };
      basePath: string;
      settings: { get: () => unknown };
    };
    expect(ctx.session.get()).toEqual({ token: "jwt-1", me: { id: "p1", nick: "Alice", role: "player" } });
    expect(ctx.basePath).toBe("/room/1234");
    expect(ctx.settings.get()).toEqual({ locale: "en" });

    // A reconnect brings a fresh token with the same role: nothing changes for the game.
    act(() => handlers.get("game:token")!({ game: "alibi", role: "player", token: "jwt-1b" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(mount).toHaveBeenCalledTimes(1);

    // A new role (a new token) goes to ctx.session; the game is not remounted.
    act(() => handlers.get("game:token")!({ game: "alibi", role: "spectator", token: "jwt-2" }));
    await waitFor(() => expect(ctx.session.get().token).toBe("jwt-2"));
    expect(ctx.session.get().me).toEqual({ id: "p1", nick: "Alice", role: "spectator" });
    expect(mount).toHaveBeenCalledTimes(1);

    // "Change game": back to the picker, the game is unmounted.
    act(() => handlers.get("room:state")!(room));
    expect(window.location.pathname).toBe("/room/1234");
    await waitFor(() => expect(mount.mock.results[0]!.value).toHaveBeenCalled());
  });

  it("role.requested from the game → room:set_role; a refusal goes back as role.refused (ADR-25)", async () => {
    await enterRoom();
    act(() => handlers.get("room:state")!({ ...room, game: "alibi" }));
    act(() => handlers.get("game:token")!({ game: "alibi", role: "player", token: "jwt-1" }));
    await waitFor(() => expect(mount).toHaveBeenCalledTimes(1));
    const ctx = mount.mock.calls[0]![1] as {
      emit: (event: unknown) => void;
      events: { subscribe: (fn: (event: unknown) => void) => () => void };
    };
    const seen: unknown[] = [];
    ctx.events.subscribe((e) => seen.push(e));
    ctx.emit({ type: "role.requested", role: "player" });
    await waitFor(() => expect(seen).toEqual([{ type: "role.refused", code: "GAME_FULL" }]));
    expect(emitted).toContainEqual(["room:set_role", { role: "player" }]);
  });

  it("game slots live in the room bar; game.status collapses and expands the bar (ADR-27)", async () => {
    await enterRoom();
    act(() => handlers.get("room:state")!({ ...room, game: "alibi" }));
    act(() => handlers.get("game:token")!({ game: "alibi", role: "player", token: "jwt-1" }));
    await waitFor(() => expect(mount).toHaveBeenCalledTimes(1));
    const ctx = mount.mock.calls[0]![1] as { emit: (event: unknown) => void; slots: { bar: HTMLElement; panel: HTMLElement } };
    const bar = screen.getByRole("region", { name: "Room" });
    expect(bar.contains(ctx.slots.bar)).toBe(true);
    expect(bar.contains(ctx.slots.panel)).toBe(true);
    const toggle = within(bar).getByRole("button", { name: /^#1234/ });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    act(() => ctx.emit({ type: "game.status", playing: true }));
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    act(() => ctx.emit({ type: "game.status", playing: false }));
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    act(() => ctx.emit({ type: "game.status", playing: true }));
    act(() => handlers.get("room:state")!(room));
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });

  it("the logo is a link home; in a room it confirms leaving first", async () => {
    await enterRoom();
    const logo = screen.getByRole("link", { name: "Party Games – home" });
    await userEvent.click(logo);
    expect(window.location.pathname).toBe("/room/1234");
    const dialog = screen.getByRole("dialog", { name: "Leave room" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Leave room" }));
    expect(emitted).toContainEqual(["room:leave", {}]);
    await waitFor(() => expect(window.location.pathname).toBe("/"));
    expect(screen.getByRole("link", { name: "Party Games – home" })).toBeInTheDocument();
  });

  it("member.kick.requested from the game → room:kick; a refusal goes back as member.kick.refused", async () => {
    await enterRoom();
    act(() => handlers.get("room:state")!({ ...room, game: "alibi" }));
    act(() => handlers.get("game:token")!({ game: "alibi", role: "player", token: "jwt-1" }));
    await waitFor(() => expect(mount).toHaveBeenCalledTimes(1));
    const ctx = mount.mock.calls[0]![1] as {
      emit: (event: unknown) => void;
      events: { subscribe: (fn: (event: unknown) => void) => () => void };
    };
    const seen: unknown[] = [];
    ctx.events.subscribe((e) => seen.push(e));
    ctx.emit({ type: "member.kick.requested", memberId: "p2" });
    await waitFor(() => expect(seen).toEqual([{ type: "member.kick.refused", code: "GAME_FULL" }]));
    expect(emitted).toContainEqual(["room:kick", { playerId: "p2" }]);
  });

  it("room:kicked → home with an alert", async () => {
    await enterRoom();
    act(() => handlers.get("room:kicked")!());
    expect(window.location.pathname).toBe("/");
    expect(screen.getByRole("alert")).toHaveTextContent("The host removed you from the room.");
    expect(screen.getByRole("button", { name: "Create room" })).toBeInTheDocument();
  });

  it("UNAUTHORIZED on connect → join-by-link form for the same room", async () => {
    await enterRoom();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    act(() => handlers.get("connect_error")!(new Error("UNAUTHORIZED")));
    expect(window.location.pathname).toBe("/room/1234");
    expect(screen.getByRole("heading", { name: "Join room 1234" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Your session has expired.");
  });
});
