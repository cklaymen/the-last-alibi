import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { fakeReplay } from "../../test/renderWithGame.js";
import { ReplayContext, type ReplayContextValue } from "../replay/index.js";
import { makeReplay } from "../replay/testFixtures.js";
import { GameContext, type GameContextValue } from "./GameContext.js";
import { GameScreen, ReplayScreen } from "./GameScreen.js";
import { makeGame, makeMe, makeSettings } from "./testFixtures.js";

function renderScreen(overrides: Partial<GameContextValue> = {}, replay: ReplayContextValue = fakeReplay(), ui = <GameScreen />) {
  const value: GameContextValue = {
    room: { id: "g1", code: "ABCD", hostId: "p1", maxPlayers: 6, phase: "IN_PROGRESS", players: [], spectators: [], lastResult: null, settings: makeSettings() },
    myId: "p1",
    game: makeGame(),
    me: makeMe(),
    connected: true,
    send: vi.fn().mockResolvedValue({ ok: true }),
    leave: vi.fn(),
    ...overrides,
  };
  return render(
    <GameContext.Provider value={value}>
      <ReplayContext.Provider value={replay}>{ui}</ReplayContext.Provider>
    </GameContext.Provider>,
  );
}

describe("GameScreen", () => {
  const withSpectator = (hostId: string): GameContextValue["room"] => ({
    id: "g1", code: "ABCD", hostId, maxPlayers: 6, phase: "IN_PROGRESS", players: [],
    spectators: [{ id: "s1", name: "Zed", presence: "online" }], lastResult: null, settings: makeSettings(),
  });

  it("host sees the spectator list and removes a spectator via room:kick", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    renderScreen({ room: withSpectator("p1"), send });
    const list = screen.getByRole("region", { name: "Spectators" });
    await userEvent.click(within(list).getByRole("button", { name: "Remove Zed" }));
    expect(send).toHaveBeenCalledWith("room:kick", { playerId: "s1" });
  });

  it("non-host sees spectators without a remove button; no list without spectators", () => {
    const { unmount } = renderScreen({ room: withSpectator("p2") });
    expect(within(screen.getByRole("region", { name: "Spectators" })).getByText("Zed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove Zed" })).toBeNull();
    unmount();
    renderScreen();
    expect(screen.queryByRole("region", { name: "Spectators" })).toBeNull();
  });

  it("shows a loading text until both states exist", () => {
    renderScreen({ me: null });
    expect(screen.getByText("Loading game…")).toBeInTheDocument();
  });

  it("renders board, players, hand and event log", () => {
    renderScreen();
    expect(screen.getByRole("region", { name: "Board" })).toBeInTheDocument();
    const players = within(screen.getByRole("region", { name: "Players" })).getAllByRole("listitem");
    expect(players).toHaveLength(3);
    expect(players[0]).toHaveAttribute("aria-current", "true");
    const notebook = screen.getByRole("region", { name: "Cards" });
    const hand = [...notebook.querySelectorAll("tr[data-in-hand] th")].map((th) => th.textContent);
    expect(hand).toEqual(["Mr. GreenIn hand", "RopeIn hand", "HallIn hand"]);
    expect(screen.getByRole("region", { name: "Event log" })).toBeInTheDocument();
    expect(screen.queryByText(/You are out/)).toBeNull();
  });

  it("renders Actions, Event log and Cards in this DOM order", () => {
    renderScreen();
    const regions = screen
      .getAllByRole("region")
      .map((el) => el.getAttribute("aria-label"))
      .filter((name) => name === "Actions" || name === "Event log" || name === "Cards");
    expect(regions).toEqual(["Actions", "Event log", "Cards"]);
    expect(screen.queryByRole("button", { name: "Cards" })).toBeNull();
  });

  it("\"Room settings\" is the last section, collapsed by default, house rules read-only when expanded", async () => {
    renderScreen();
    const summaries = [...document.querySelectorAll("summary")].map((el) => el.textContent);
    expect(summaries.at(-1)).toBe("Room settings");
    const details = document.querySelectorAll("details");
    const last = details[details.length - 1]!;
    expect(last.open).toBe(false);
    await userEvent.click(screen.getByText("Room settings"));
    expect(last.open).toBe(true);
    expect(screen.getByRole("combobox", { name: "Turn time limit" })).toBeDisabled();
  });

  it("host can change only the room fields during the game; others cannot", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const { unmount } = renderScreen({ send });
    await userEvent.click(screen.getByText("Room settings"));
    expect(screen.getByRole("combobox", { name: "Turn time limit" })).toBeDisabled();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Visibility" }), "Public");
    expect(send).toHaveBeenCalledWith("room:settings", { visibility: "public" });
    await userEvent.click(screen.getByRole("checkbox", { name: "Spectators can join a running game" }));
    expect(send).toHaveBeenCalledWith("room:settings", { allowSpectators: false });
    unmount();

    renderScreen({ myId: "p2" });
    await userEvent.click(screen.getByText("Room settings"));
    expect(screen.getByRole("combobox", { name: "Visibility" })).toBeDisabled();
  });

  it("Actions has data-attention=\"action\" on my turn", () => {
    renderScreen({ me: makeMe({ availableActions: ["roll", "accuse"] }) });
    expect(screen.getByRole("region", { name: "Actions" })).toHaveAttribute("data-attention", "action");
  });

  it("Actions has data-attention=\"none\" when I have nothing to do", () => {
    renderScreen();
    expect(screen.getByRole("region", { name: "Actions" })).toHaveAttribute("data-attention", "none");
  });

  it("shows the eliminated banner and my envelope", () => {
    const game = makeGame();
    game.players[0] = { ...game.players[0]!, eliminated: true };
    renderScreen({
      game,
      me: makeMe({ envelope: { suspect: "purple", weapon: "dagger", room: "study" } }),
    });
    expect(screen.getByText("You are out – you still have to show cards.")).toBeInTheDocument();
    const env = screen.getByRole("region", { name: "Envelope" });
    expect(env).toHaveTextContent("Prof. Purple");
    expect(env).toHaveTextContent("Dagger");
    expect(env).toHaveTextContent("Study");
    const players = within(screen.getByRole("region", { name: "Players" })).getAllByRole("listitem");
    expect(players[0]).toHaveAccessibleName(/ – eliminated$/);
  });

  it("spectator sees the banner, no Cards section, no action buttons", () => {
    renderScreen({
      myId: "s1",
      me: null,
      room: { id: "g1", code: "ABCD", hostId: "p1", maxPlayers: 6, phase: "IN_PROGRESS", players: [], spectators: [{ id: "s1", name: "Zed", presence: "online" }], lastResult: null, settings: makeSettings() },
    });
    expect(screen.getByRole("region", { name: "Board" })).toBeInTheDocument();
    const actions = screen.getByRole("region", { name: "Actions" });
    expect(within(actions).getByText("You are watching this game")).toBeInTheDocument();
    expect(within(actions).queryAllByRole("button")).toHaveLength(0);
    expect(actions).toHaveAttribute("data-attention", "none");
    expect(screen.queryByRole("region", { name: "Cards" })).toBeNull();
    expect(screen.getByRole("region", { name: "Event log" })).toBeInTheDocument();
  });

  const finished = makeGame({
    status: "FINISHED",
    winner: { playerId: "p2", reason: "ACCUSATION" },
    envelope: { suspect: "purple", weapon: "wrench", room: "study" },
  });

  it("finished game shows the end panel; New game only for the host", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const replay = fakeReplay();
    const { unmount } = renderScreen({ game: finished, send }, replay);
    const actions = screen.getByRole("region", { name: "Actions" });
    expect(within(actions).getByRole("heading", { name: "Bob wins!" })).toBeInTheDocument();
    expect(within(within(actions).getByRole("region", { name: "Envelope" })).getByText("Prof. Purple")).toBeInTheDocument();
    await userEvent.click(within(actions).getByRole("button", { name: "Review game" }));
    expect(replay.open).toHaveBeenCalled();
    await userEvent.click(within(actions).getByRole("button", { name: "New game" }));
    expect(send).toHaveBeenCalledWith("room:new_game", {});
    unmount();

    renderScreen({ game: finished, myId: "p2", me: makeMe({ playerId: "p2" }) });
    const other = screen.getByRole("region", { name: "Actions" });
    expect(within(other).getByRole("heading", { name: "You win!" })).toBeInTheDocument();
    expect(within(other).queryByRole("button", { name: "New game" })).toBeNull();
    expect(within(other).getByText("Waiting for the host to start a new game")).toBeInTheDocument();
  });

  it("finished game: a spectator sees the result without the watching banner", () => {
    renderScreen({
      game: finished,
      myId: "s1",
      me: null,
      room: { id: "g1", code: "ABCD", hostId: "p1", maxPlayers: 6, phase: "FINISHED", players: [], spectators: [{ id: "s1", name: "Zed", presence: "online" }], lastResult: null, settings: makeSettings() },
    });
    const actions = screen.getByRole("region", { name: "Actions" });
    expect(within(actions).getByRole("heading", { name: "Bob wins!" })).toBeInTheDocument();
    expect(within(actions).queryByText("You are watching this game")).toBeNull();
  });

  it("replay screen: navigation replaces actions, revealed cards replace Cards", async () => {
    const replay = fakeReplay({ replay: makeReplay(), step: 4, perspective: "p1" });
    renderScreen({ game: null, me: null }, replay, <ReplayScreen />);
    const nav = screen.getByRole("group", { name: "Replay navigation" });
    expect(within(nav).getByText("Step 4 of 6")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Cards" })).toBeNull();
    expect(screen.getByRole("region", { name: "Revealed cards" })).toBeInTheDocument();
    const log = screen.getByRole("region", { name: "Event log" });
    expect(within(log).getAllByRole("button")).toHaveLength(6);
    expect(within(log).getByRole("button", { name: "Go to step 4" })).toHaveAttribute("aria-current", "step");
    await userEvent.click(within(nav).getByRole("button", { name: "Exit review" }));
    expect(replay.close).toHaveBeenCalled();
  });
});
