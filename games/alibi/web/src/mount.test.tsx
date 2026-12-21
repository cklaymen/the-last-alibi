import { afterEach, describe, expect, it, vi } from "vitest";
import { act, screen } from "@testing-library/react";
import type { GameHostContext, HostSettings } from "@party-games/game-sdk";
import { getLocale } from "@party-games/ui";
import { testRoom } from "./test/renderWithGame.js";
import { mount } from "./mount.js";

type Handler = (...args: unknown[]) => void;
const handlers = new Map<string, Handler>();
const ioMock = vi.fn((..._args: unknown[]) => ({
  on: (event: string, h: Handler) => handlers.set(event, h),
  connect: vi.fn(),
  removeAllListeners: vi.fn(),
  close: vi.fn(),
}));
vi.mock("socket.io-client", () => ({ io: (...args: unknown[]) => ioMock(...args) }));

function hostContext(locale: HostSettings["locale"] = "en") {
  let settings: HostSettings = { locale };
  const listeners = new Set<(s: HostSettings) => void>();
  const ctx: GameHostContext = {
    token: "tok",
    me: { id: "p1", nick: "Alice", role: "player" },
    basePath: "/room/1234",
    emit: vi.fn(),
    events: { subscribe: () => () => {} },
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
  return { ctx, setLocale, listeners };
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
    expect(screen.getByRole("button", { name: "Rules" })).toBeInTheDocument();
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
