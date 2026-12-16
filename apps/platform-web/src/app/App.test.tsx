import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { saveSession } from "../features/session/index.js";
import { testRoom } from "../test/renderWithRoom.js";
import { App } from "./App.js";

type Handler = (...args: unknown[]) => void;
const handlers = new Map<string, Handler>();
const ioMock = vi.fn((..._args: unknown[]) => ({
  on: (event: string, h: Handler) => handlers.set(event, h),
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
    expect(screen.getByRole("region", { name: "Room" })).toHaveTextContent("Room 1234");
    expect(screen.getByRole("button", { name: "Play The Last Alibi" })).toBeEnabled();
  });

  it("a game link to a room without a game redirects to the picker", async () => {
    await enterRoom("/games/alibi/1234");
    await waitFor(() => expect(window.location.pathname).toBe("/room/1234"));
  });

  it("with a game selected: goes to /games/<game>/<code> and mounts the game with my token", async () => {
    await enterRoom();
    act(() => handlers.get("room:state")!({ ...room, game: "alibi" }));
    expect(window.location.pathname).toBe("/games/alibi/1234");
    act(() => handlers.get("game:token")!({ game: "alibi", token: "jwt-1" }));
    await waitFor(() => expect(mount).toHaveBeenCalledTimes(1));
    const ctx = mount.mock.calls[0]![1] as { token: string; me: unknown; basePath: string; settings: { get: () => unknown } };
    expect(ctx.token).toBe("jwt-1");
    expect(ctx.me).toEqual({ id: "p1", nick: "Alice", role: "player" });
    expect(ctx.basePath).toBe("/games/alibi/1234");
    expect(ctx.settings.get()).toEqual({ locale: "en" });

    // A new token (e.g. after a role change) remounts the game.
    act(() => handlers.get("game:token")!({ game: "alibi", token: "jwt-2" }));
    await waitFor(() => expect(mount).toHaveBeenCalledTimes(2));
    expect((mount.mock.calls[1]![1] as { token: string }).token).toBe("jwt-2");
    await waitFor(() => expect(mount.mock.results[0]!.value).toHaveBeenCalled());

    // "Change game": back to the picker, the game is unmounted.
    act(() => handlers.get("room:state")!(room));
    expect(window.location.pathname).toBe("/room/1234");
    await waitFor(() => expect(mount.mock.results[1]!.value).toHaveBeenCalled());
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
