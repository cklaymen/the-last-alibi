import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { act, screen, within } from "@testing-library/react";
import { HostContext, type HostToGameEvent } from "../../shared/host/index.js";
import userEvent from "@testing-library/user-event";
import { fakeReplay, renderWithGame, testRoom } from "../../test/renderWithGame.js";
import { LobbyScreen } from "./LobbyScreen.js";

function renderWithHost(
  ui: ReactElement,
  emit: () => void,
  over: Parameters<typeof renderWithGame>[1],
  role: "player" | "spectator" = "player",
) {
  const me = { id: over?.myId ?? "p1", nick: "", role };
  return renderWithGame(
    <HostContext.Provider value={{ emit, events: { subscribe: () => () => {} }, me }}>{ui}</HostContext.Provider>,
    over,
  );
}

const lobby = {
  ...testRoom,
  phase: "LOBBY" as const,
  players: [
    { id: "p1", name: "Alice", characterId: "red" as const, presence: "online" as const },
    { id: "p2", name: "Bob", presence: "online" as const },
  ],
};

describe("LobbyScreen", () => {
  it("host sees a disabled Start game until everyone chose", () => {
    renderWithGame(<LobbyScreen />, { room: lobby, game: null, me: null });
    const players = screen.getByRole("region", { name: "Players" });
    expect(within(players).getByText("Alice")).toBeInTheDocument();
    expect(within(players).getByRole("img", { name: "Ms. Red" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start game" })).toBeDisabled();
  });

  it("marks my character pressed, others' taken; non-host waits", async () => {
    const send = vi.fn(async () => ({ ok: false as const, code: "CHARACTER_TAKEN" as const }));
    renderWithGame(<LobbyScreen />, {
      room: { ...lobby, players: [lobby.players[0]!, { id: "p2", name: "Bob", characterId: "blue", presence: "online" }] },
      myId: "p2",
      game: null,
      me: null,
      send,
    });
    const picker = screen.getByRole("region", { name: "Select character" });
    expect(within(picker).getByRole("button", { name: "Mrs. Blue" })).toHaveAttribute("aria-pressed", "true");
    expect(within(picker).getByRole("button", { name: "Ms. Red" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Waiting for host" })).toBeDisabled();
    await userEvent.click(within(picker).getByRole("button", { name: "Mr. Green" }));
    expect(send).toHaveBeenCalledWith("room:choose_character", { characterId: "green" });
    expect(await screen.findByRole("alert")).toHaveTextContent("This character is already taken.");
  });

  it("shows offline presence", () => {
    renderWithGame(<LobbyScreen />, {
      room: { ...lobby, players: [lobby.players[0]!, { ...lobby.players[1]!, presence: "offline" }] },
      game: null,
      me: null,
    });
    const players = screen.getByRole("region", { name: "Players" });
    expect(within(players).getAllByText("offline")).toHaveLength(1);
  });

  it("shows the last game with winner and envelope", () => {
    const envelope = { suspect: "green", weapon: "rope", room: "hall" } as const;
    const { unmount } = renderWithGame(<LobbyScreen />, {
      room: { ...lobby, lastResult: { winnerId: "p1", winnerName: "Alice", reason: "ACCUSATION", envelope } },
      game: null,
      me: null,
    });
    const last = screen.getByRole("region", { name: "Last game" });
    expect(within(last).getByRole("heading", { name: "You win!" })).toBeInTheDocument();
    expect(within(last).queryByText("Last detective standing.")).toBeNull();
    const env = within(last).getByRole("region", { name: "Envelope" });
    expect(within(env).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Mr. Green", "Rope", "Hall"]);
    unmount();

    renderWithGame(<LobbyScreen />, {
      myId: "p2",
      room: { ...lobby, lastResult: { winnerId: "p1", winnerName: "Alice", reason: "LAST_STANDING", envelope } },
      game: null,
      me: null,
    });
    const last2 = screen.getByRole("region", { name: "Last game" });
    expect(within(last2).getByRole("heading", { name: "Alice wins!" })).toBeInTheDocument();
    expect(within(last2).getByText("Last detective standing.")).toBeInTheDocument();
  });

  it("Review game opens the replay", async () => {
    const envelope = { suspect: "green", weapon: "rope", room: "hall" } as const;
    const replay = fakeReplay();
    renderWithGame(
      <LobbyScreen />,
      { room: { ...lobby, lastResult: { winnerId: "p1", winnerName: "Alice", reason: "ACCUSATION", envelope } }, game: null, me: null },
      replay,
    );
    const last = screen.getByRole("region", { name: "Last game" });
    await userEvent.click(within(last).getByRole("button", { name: "Review game" }));
    expect(replay.open).toHaveBeenCalled();
  });

  it("has no last game region without a result", () => {
    renderWithGame(<LobbyScreen />, { room: lobby, game: null, me: null });
    expect(screen.queryByRole("region", { name: "Last game" })).toBeNull();
  });

  it("a spectator picking a free character asks to become a player; it is chosen once connected as a player", async () => {
    const emit = vi.fn();
    const send = vi.fn(async () => ({ ok: true as const }));
    const { rerenderWith } = renderWithHost(
      <LobbyScreen />,
      emit,
      { room: lobby, myId: "s1", game: null, me: null, send, role: "spectator" },
      "spectator",
    );
    expect(screen.queryByRole("button", { name: "Give up my seat" })).toBeNull();
    const picker = screen.getByRole("region", { name: "Select character" });
    expect(within(picker).getByRole("button", { name: "Ms. Red" })).toBeDisabled();
    await userEvent.click(within(picker).getByRole("button", { name: "Mr. Green" }));
    expect(emit).toHaveBeenCalledWith({ type: "role.requested", role: "player" });
    expect(send).not.toHaveBeenCalled();

    // The old (spectator) socket already sees me as a player: it must not choose.
    const room = { ...lobby, players: [...lobby.players, { id: "s1", name: "Zed", presence: "online" as const }] };
    rerenderWith({ room, role: "spectator" });
    expect(send).not.toHaveBeenCalled();

    // Reconnected with the player token: the game stays mounted and chooses.
    rerenderWith({ room, role: "player" });
    expect(send).toHaveBeenCalledWith("room:choose_character", { characterId: "green" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("the host removes another player from the list through the shell; a refusal is shown", async () => {
    const listeners = new Set<(e: HostToGameEvent) => void>();
    const emit = vi.fn();
    const host = { emit, events: { subscribe: (fn: (e: HostToGameEvent) => void) => (listeners.add(fn), () => listeners.delete(fn)) } };
    renderWithGame(<HostContext.Provider value={host}><LobbyScreen /></HostContext.Provider>, { room: lobby, game: null, me: null });
    const players = screen.getByRole("region", { name: "Players" });
    expect(within(players).queryByRole("button", { name: "Remove Alice" })).toBeNull();
    await userEvent.click(within(players).getByRole("button", { name: "Remove Bob" }));
    expect(emit).toHaveBeenCalledWith({ type: "member.kick.requested", memberId: "p2" });
    act(() => listeners.forEach((fn) => fn({ type: "member.kick.refused", code: "GAME_ALREADY_STARTED" })));
    expect(await screen.findByRole("alert")).toHaveTextContent("The game has already started.");
  });

  it("a guest has no remove buttons", () => {
    renderWithGame(<LobbyScreen />, { room: lobby, myId: "p2", game: null, me: null });
    expect(within(screen.getByRole("region", { name: "Players" })).queryByRole("button", { name: /^Remove / })).toBeNull();
  });

  it("shows a refused role request", async () => {
    const listeners = new Set<(e: HostToGameEvent) => void>();
    const host = { emit: vi.fn(), events: { subscribe: (fn: (e: HostToGameEvent) => void) => (listeners.add(fn), () => listeners.delete(fn)) } };
    renderWithGame(<HostContext.Provider value={host}><LobbyScreen /></HostContext.Provider>, { room: lobby, myId: "s1", game: null, me: null });
    await userEvent.click(screen.getByRole("button", { name: "Mr. Green" }));
    act(() => listeners.forEach((fn) => fn({ type: "role.refused", code: "GAME_FULL" })));
    expect(await screen.findByRole("alert")).toHaveTextContent("This room is full.");
  });

  it("a player can give up the seat", async () => {
    const emit = vi.fn();
    renderWithHost(<LobbyScreen />, emit, { room: lobby, myId: "p2", game: null, me: null });
    await userEvent.click(screen.getByRole("button", { name: "Give up my seat" }));
    expect(emit).toHaveBeenCalledWith({ type: "role.requested", role: "spectator" });
  });

  it("Start is enabled when every player chose", () => {
    const room = {
      ...lobby,
      players: [lobby.players[0]!, { id: "p2", name: "Bob", characterId: "blue" as const, presence: "online" as const }],
    };
    renderWithGame(<LobbyScreen />, { room, game: null, me: null });
    expect(screen.getByRole("button", { name: "Start game" })).toBeEnabled();
  });
});
