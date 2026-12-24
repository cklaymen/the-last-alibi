import { afterEach, describe, expect, it, vi } from "vitest";
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { GameHostContext, HostSession, HostSettings } from "@party-games/game-sdk";
import { getLocale } from "@party-games/ui";
import { testRoom } from "./test/renderWithGame.js";
import { mount } from "./mount.js";

type Handler = (...args: unknown[]) => void;
const handlers = new Map<string, Handler>();
const ioMock = vi.fn((..._args: unknown[]) => ({
  on: (event: string, h: Handler) => handlers.set(event, h),
  timeout: () => ({
    emit: (event: string, payload: unknown, ack: (err: unknown, result: unknown) => void) => {
      emitted.push([event, payload]);
      ack(null, { ok: true });
    },
  }),
  connect: vi.fn(),
  removeAllListeners: vi.fn(),
  close: vi.fn(),
}));
vi.mock("socket.io-client", () => ({ io: (...args: unknown[]) => ioMock(...args) }));

const emitted: unknown[][] = [];

function hostContext(locale: HostSettings["locale"] = "en", meId = "p1") {
  let settings: HostSettings = { locale };
  const listeners = new Set<(s: HostSettings) => void>();
  let session: HostSession = { token: "tok", me: { id: meId, nick: "Alice", role: "player" } };
  const sessionListeners = new Set<(s: HostSession) => void>();
  const ctx: GameHostContext = {
    session: {
      get: () => session,
      subscribe: (fn) => {
        sessionListeners.add(fn);
        return () => sessionListeners.delete(fn);
      },
    },
    basePath: "/room/1234",
    emit: vi.fn(),
    events: { subscribe: () => () => {} },
    slots: {
      bar: document.body.appendChild(document.createElement("div")),
      panel: document.body.appendChild(document.createElement("div")),
    },
    settings: {
      get: () => settings,
      subscribe: (fn) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    },
  };
  const setLocale = (next: HostSettings["locale"]) => {
    settings = { locale: next };
    listeners.forEach((fn) => fn(settings));
  };
  const setSession = (next: HostSession) => {
    session = next;
    sessionListeners.forEach((fn) => fn(session));
  };
  return { ctx, setLocale, listeners, setSession };
}

describe("mount", () => {
  let unmount: (() => void) | undefined;
  afterEach(() => {
    act(() => unmount?.());
    unmount = undefined;
    handlers.clear();
    document.body.innerHTML = "";
  });

  function mountGame(ctx: GameHostContext) {
    const el = document.body.appendChild(document.createElement("div"));
    act(() => {
      unmount = mount(el, ctx);
    });
  }

  it("connects to the game socket with the host token and renders the lobby", () => {
    const { ctx } = hostContext();
    mountGame(ctx);
    expect(ioMock).toHaveBeenLastCalledWith({ path: "/games/alibi/socket.io", auth: { token: "tok" } });
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    act(() => handlers.get("room:state")!({ ...testRoom, phase: "LOBBY" }));
    expect(screen.getByRole("button", { name: "Start game" })).toBeInTheDocument();
  });

  it("puts Rules in the host's bar slot, without its own title bar (ADR-27)", () => {
    const { ctx } = hostContext();
    mountGame(ctx);
    act(() => handlers.get("room:state")!({ ...testRoom, phase: "LOBBY" }));
    expect(within(ctx.slots.bar).getByRole("button", { name: "Rules" })).toBeInTheDocument();
    expect(screen.queryByText("The Last Alibi")).toBeNull();
  });

  it("reports game.status: not playing in the lobby, playing once started (also on mount mid-game)", () => {
    const { ctx } = hostContext();
    mountGame(ctx);
    act(() => handlers.get("room:state")!({ ...testRoom, phase: "LOBBY" }));
    expect(ctx.emit).toHaveBeenLastCalledWith({ type: "game.status", playing: false });
    act(() => handlers.get("room:state")!({ ...testRoom, phase: "IN_PROGRESS" }));
    expect(ctx.emit).toHaveBeenLastCalledWith({ type: "game.status", playing: true });
    act(() => unmount!());
    unmount = undefined;
    const second = hostContext();
    mountGame(second.ctx);
    act(() => handlers.get("room:state")!({ ...testRoom, phase: "IN_PROGRESS" }));
    expect(second.ctx.emit).toHaveBeenCalledWith({ type: "game.status", playing: true });
  });

  it("the host ends a running game from the panel slot after confirming; others see no button", async () => {
    const { ctx } = hostContext();
    mountGame(ctx);
    act(() => handlers.get("room:state")!({ ...testRoom, phase: "LOBBY" }));
    expect(within(ctx.slots.panel).queryByRole("button", { name: "End game" })).toBeNull();
    act(() => handlers.get("room:state")!({ ...testRoom, phase: "IN_PROGRESS" }));
    await userEvent.click(within(ctx.slots.panel).getByRole("button", { name: "End game" }));
    const dialog = screen.getByRole("dialog", { name: "End the game?" });
    expect(dialog).toHaveTextContent("The game ends for everyone and returns to the lobby.");
    await userEvent.click(within(dialog).getByRole("button", { name: "End game" }));
    expect(emitted).toContainEqual(["room:end_game", {}]);

    act(() => unmount!());
    unmount = undefined;
    const guest = hostContext("en", "p2");
    mountGame(guest.ctx);
    act(() => handlers.get("room:state")!({ ...testRoom, phase: "IN_PROGRESS" }));
    expect(within(guest.ctx.slots.panel).queryByRole("button", { name: "End game" })).toBeNull();
  });

  it("a new session (new role) reconnects with the new token without remounting the game", () => {
    const { ctx, setSession } = hostContext();
    mountGame(ctx);
    act(() => handlers.get("room:state")!({ ...testRoom, phase: "LOBBY" }));
    const startButton = screen.getByRole("button", { name: "Start game" });
    act(() => setSession({ token: "tok-2", me: { id: "p1", nick: "Alice", role: "spectator" } }));
    expect(ioMock).toHaveBeenLastCalledWith({ path: "/games/alibi/socket.io", auth: { token: "tok-2" } });
    // Same DOM node: the tree was kept (the last room state is still shown while reconnecting).
    expect(screen.getByRole("button", { name: "Start game" })).toBe(startButton);
  });

  it("follows the host locale and stops listening after unmount", () => {
    const { ctx, setLocale, listeners } = hostContext("pl");
    mountGame(ctx);
    expect(getLocale()).toBe("pl");
    act(() => setLocale("en"));
    expect(getLocale()).toBe("en");
    act(() => unmount!());
    unmount = undefined;
    expect(listeners.size).toBe(0);
  });

  it("shows the refusal when the token is rejected", () => {
    mountGame(hostContext().ctx);
    act(() => handlers.get("connect_error")!(new Error("UNAUTHORIZED")));
    expect(screen.getByRole("alert")).toHaveTextContent("Your session has expired.");
  });
});
