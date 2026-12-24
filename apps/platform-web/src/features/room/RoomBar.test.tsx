import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithRoom, testRoom } from "../../test/renderWithRoom.js";
import { RoomBar } from "./RoomBar.js";
import { RoomContext } from "./RoomContext.js";

const toggle = () => screen.getByRole("button", { name: /^#1234/ });

describe("RoomBar", () => {
  it("before play: expanded; collapses when play starts and expands when it stops", () => {
    const { rerender, value } = renderWithRoom(<RoomBar playing={false} />);
    expect(screen.getByRole("button", { name: "#1234 The Last Alibi Players: 2" })).toHaveAttribute("aria-expanded", "true");
    const wrap = (playing: boolean) => <RoomContext.Provider value={value}><RoomBar playing={playing} /></RoomContext.Provider>;
    rerender(wrap(true));
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    rerender(wrap(false));
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
  });

  it("the line: code, game, the game's slot, visibility, counts, then the expand button last", () => {
    const bar = vi.fn();
    renderWithRoom(<RoomBar playing slotRefs={{ bar, panel: vi.fn() }} />);
    const line = toggle().parentElement!;
    const slot = bar.mock.calls.at(-1)![0] as HTMLElement;
    const order = [
      within(line).getByText("#1234"),
      within(line).getByText("The Last Alibi"),
      slot,
      within(line).getByText("Private"),
      screen.getByRole("button", { name: "Players: 2" }),
      screen.getByRole("button", { name: "Spectators: 1" }),
      toggle(),
    ];
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(toggle()).toHaveAttribute("title", "Room settings");
  });

  it("a click on empty line space toggles; a click on a count does not", async () => {
    const user = userEvent.setup();
    renderWithRoom(<RoomBar playing />);
    await user.click(screen.getByText("The Last Alibi"));
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    await user.click(screen.getByRole("button", { name: "Players: 2" }));
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
  });

  it("the counts open member lists; the host removes from there", async () => {
    const user = userEvent.setup();
    const { value } = renderWithRoom(<RoomBar playing />);
    await user.click(screen.getByRole("button", { name: "Players: 2" }));
    const players = screen.getByRole("dialog", { name: "Players: 2" });
    expect(players).toHaveTextContent("Players (2/6)");
    const bob = within(players).getAllByRole("listitem").find((li) => li.textContent?.includes("Bob"))!;
    expect(bob).toHaveTextContent("offline");
    await user.click(within(players).getByRole("button", { name: "Remove Bob" }));
    expect(value.send).toHaveBeenCalledWith("room:kick", { playerId: "p2" });
    await user.click(screen.getByRole("button", { name: "Spectators: 1" }));
    expect(screen.getByRole("dialog", { name: "Spectators: 1" })).toHaveTextContent("Zed");
  });

  it("panel: actions above the visibility setting, no member lists; the host edits and changes the game", async () => {
    const user = userEvent.setup();
    const { value } = renderWithRoom(<RoomBar />);
    const copy = screen.getByRole("button", { name: "Copy invite link" });
    const visibility = screen.getByLabelText("Visibility");
    expect(copy.compareDocumentPosition(visibility) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("Players (2/6)")).toBeNull();
    await user.selectOptions(visibility, "public");
    expect(value.send).toHaveBeenCalledWith("room:settings", { visibility: "public" });
    await user.click(screen.getByRole("button", { name: "Change game" }));
    const dialog = screen.getByRole("dialog", { name: "Change game" });
    await user.click(within(dialog).getByRole("button", { name: "Change game" }));
    expect(value.send).toHaveBeenCalledWith("room:change_game", {});
  });

  it("others cannot kick, edit settings or change the game", async () => {
    const user = userEvent.setup();
    renderWithRoom(<RoomBar />, { myId: "p2" });
    expect(screen.queryByRole("button", { name: "Change game" })).toBeNull();
    expect(screen.getByLabelText("Visibility")).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Players: 2" }));
    expect(screen.queryByRole("button", { name: /^Remove / })).toBeNull();
  });

  it("in the game picker: expanded, 'Choosing a game', no 'Change game'; the panel slot stays when collapsed", () => {
    const panel = vi.fn();
    renderWithRoom(<RoomBar slotRefs={{ bar: vi.fn(), panel }} />, { room: { ...testRoom, game: null } });
    expect(screen.getByRole("button", { name: "#1234 Choosing a game Players: 2" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("button", { name: "Change game" })).toBeNull();
    expect((panel.mock.calls.at(-1)![0] as HTMLElement).isConnected).toBe(true);
  });
});
