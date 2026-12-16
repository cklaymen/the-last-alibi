import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SessionProvider } from "../session/index.js";
import { NICKNAME_KEY } from "../nickname/index.js";
import { JoinScreen } from "./JoinScreen.js";

type Handler = (...args: unknown[]) => void;
const handlers = new Map<string, Handler>();
const close = vi.fn();
const ioMock = vi.fn((..._args: unknown[]) => ({
  on: (event: string, h: Handler) => handlers.set(event, h),
  close,
}));
vi.mock("socket.io-client", () => ({ io: (...args: unknown[]) => ioMock(...args) }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const publicRoom = {
  code: "123456", hostName: "Bob", game: "alibi", playerCount: 1, maxPlayers: 6, spectatorCount: 0,
};
const room = {
  code: "123456", hostId: "p0", game: "alibi",
  players: [{ id: "p0", name: "Bob", presence: "online" }], spectators: [],
  settings: { visibility: "public", allowSpectators: true },
};

function renderHome() {
  window.history.replaceState(null, "", "/");
  return render(<SessionProvider><JoinScreen /></SessionProvider>);
}

describe("JoinScreen (home)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    handlers.clear();
  });

  it("pre-fills the remembered nickname", () => {
    localStorage.setItem(NICKNAME_KEY, "Ada");
    renderHome();
    expect(screen.getByRole("textbox", { name: "Your nickname" })).toHaveValue("Ada");
  });

  it("subscribes to the public list on /rooms and closes it on unmount", () => {
    const { unmount } = renderHome();
    expect(String(ioMock.mock.calls.at(-1)![0])).toMatch(/\/rooms$/);
    unmount();
    expect(close).toHaveBeenCalled();
  });

  it("Join calls join as a player with the nickname and opens the game", async () => {
    localStorage.setItem(NICKNAME_KEY, "Ada");
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json({ code: "NAME_TAKEN" }, 409));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderHome();
    act(() => handlers.get("rooms:list")!([publicRoom]));

    await user.click(await screen.findByRole("button", { name: "Join Bob's room" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0]![0]).toMatch(/\/rooms\/join$/);
    expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toEqual({ playerName: "Ada", roomCode: "123456", role: "player" });
    expect(await screen.findByRole("alert")).toHaveTextContent("This nickname is already taken in this room.");

    fetchMock.mockImplementation(async () => json({ room: { ...room, spectators: [{ id: "s1", name: "Ada", presence: "online" }] }, session: { playerId: "s1", token: "t" } }));
    await user.click(screen.getByRole("button", { name: "Join Bob's room" }));
    await waitFor(() => expect(window.location.pathname).toBe("/games/alibi/123456"));
  });
});
