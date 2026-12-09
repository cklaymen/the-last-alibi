import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SessionProvider } from "../session/index.js";
import { NICKNAME_KEY } from "../nickname/index.js";
import { JoinRoomScreen } from "./JoinRoomScreen.js";
import { JoinScreen } from "./JoinScreen.js";

const room = {
  id: "g", code: "1234", hostId: "p0", maxPlayers: 6, phase: "LOBBY", lastResult: null,
  players: [{ id: "p1", name: "Ada", presence: "online" }], spectators: [],
};
const info = { code: "1234", phase: "LOBBY", playerCount: 1, maxPlayers: 6, allowSpectators: true };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function renderAt(ui: React.ReactElement, path = "/room/1234") {
  window.history.replaceState(null, "", path);
  return render(<SessionProvider>{ui}</SessionProvider>);
}

describe("JoinRoomScreen (join by link)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("pre-fills the remembered nickname and joins the room from the URL", async () => {
    localStorage.setItem(NICKNAME_KEY, "Ada");
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
      url.endsWith("/rooms/join")
        ? json({ room, session: { playerId: "p1", token: "t" } })
        : json(info),
    );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderAt(<JoinRoomScreen code="1234" />);

    expect(screen.getByRole("heading", { name: "Join room 1234" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Your nickname" })).toHaveValue("Ada");
    expect(fetchMock.mock.calls[0]![0]).toMatch(/\/rooms\/1234$/);

    await user.click(await screen.findByRole("button", { name: "Join" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [, init] = fetchMock.mock.calls[1]!;
    expect(JSON.parse(init!.body as string)).toEqual({ playerName: "Ada", roomCode: "1234", role: "player" });
    expect(window.location.pathname).toBe("/room/1234");
    expect(localStorage.getItem(NICKNAME_KEY)).toBe("Ada");
  });

  it("shows ROOM_NOT_FOUND up front and disables joining", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ code: "ROOM_NOT_FOUND" }, 404)));
    renderAt(<JoinRoomScreen code="1234" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("This room does not exist.");
    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Watch" })).toBeNull();
  });

  it("lobby shows Join and Watch; Watch joins as a spectator", async () => {
    localStorage.setItem(NICKNAME_KEY, "Zed");
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
      url.endsWith("/rooms/join")
        ? json({ room: { ...room, spectators: [{ id: "s1", name: "Zed", presence: "online" }] }, session: { playerId: "s1", token: "t" } })
        : json(info),
    );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderAt(<JoinRoomScreen code="1234" />);
    expect(await screen.findByRole("button", { name: "Join" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Watch" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1]![1]!.body as string)).toEqual({ playerName: "Zed", roomCode: "1234", role: "spectator" });
  });

  it("running game with spectators allowed shows only Watch", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ ...info, phase: "IN_PROGRESS" })));
    renderAt(<JoinRoomScreen code="1234" />);
    expect(await screen.findByRole("button", { name: "Watch" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
  });

  it("running game without spectators explains why nobody can join", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ ...info, phase: "IN_PROGRESS", allowSpectators: false })));
    renderAt(<JoinRoomScreen code="1234" />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Watch" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
  });

  it("'Create a new room instead' goes to /", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({})));
    const user = userEvent.setup();
    renderAt(<JoinRoomScreen code="1234" />);
    await user.click(screen.getByRole("button", { name: "Create a new room instead" }));
    expect(window.location.pathname).toBe("/");
  });
});

describe("JoinScreen (home)", () => {
  it("pre-fills the remembered nickname", () => {
    localStorage.setItem(NICKNAME_KEY, "Ada");
    renderAt(<JoinScreen />, "/");
    expect(screen.getByRole("textbox", { name: "Your nickname" })).toHaveValue("Ada");
  });
});
