import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PublicRoom } from "@mystery-game/contracts";
import { testSettings } from "../../test/renderWithGame.js";
import { PublicRooms } from "./PublicRooms.js";
import { SettingsSummary } from "./SettingsSummary.js";

const room = (over: Partial<PublicRoom>): PublicRoom => ({
  code: "111111", hostName: "Ada", playerCount: 2, maxPlayers: 6, spectatorCount: 0,
  phase: "LOBBY", settings: testSettings, ...over,
});

describe("PublicRooms", () => {
  it("splits rooms into waiting and in-progress sections", () => {
    render(
      <PublicRooms
        rooms={[room({ hostName: "Ada" }), room({ code: "222222", hostName: "Bob", phase: "IN_PROGRESS", spectatorCount: 3 })]}
        canJoin
        onJoin={vi.fn()}
      />,
    );
    const list = screen.getByRole("region", { name: "Public rooms" });
    const waiting = within(list).getByRole("region", { name: "Waiting for players" });
    const running = within(list).getByRole("region", { name: "Games in progress" });
    expect(within(waiting).getByText("Ada's room")).toBeInTheDocument();
    expect(within(waiting).getByText("2/6 players")).toBeInTheDocument();
    expect(within(waiting).getByRole("button", { name: "Join Ada's room" })).toBeInTheDocument();
    expect(within(waiting).getByRole("button", { name: "Watch Ada's room" })).toBeInTheDocument();
    expect(within(running).getByText("Bob's room")).toBeInTheDocument();
    expect(within(running).getByText("3 watching")).toBeInTheDocument();
    expect(within(running).getByRole("button", { name: "Watch Bob's room" })).toBeInTheDocument();
    expect(within(running).queryByRole("button", { name: "Join Bob's room" })).toBeNull();
  });

  it("hides Join when the room is full", () => {
    render(<PublicRooms rooms={[room({ playerCount: 6 })]} canJoin onJoin={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Join Ada's room" })).toBeNull();
    expect(screen.getByRole("button", { name: "Watch Ada's room" })).toBeInTheDocument();
  });

  it("disables the buttons without a valid nickname", () => {
    render(<PublicRooms rooms={[room({})]} canJoin={false} onJoin={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Join Ada's room" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Watch Ada's room" })).toBeDisabled();
  });

  it("shows the empty state", () => {
    render(<PublicRooms rooms={[]} canJoin onJoin={vi.fn()} />);
    expect(screen.getByText("No public rooms – create your own")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Waiting for players" })).toBeNull();
  });

  it("settings summary tooltip lists all settings", async () => {
    render(<SettingsSummary settings={{ ...testSettings, roomCards: 2 }} />);
    const trigger = screen.getByRole("button", { name: /Turn time limit: 90 s/ });
    expect(trigger).toHaveAccessibleName(expect.stringContaining("Face-down cards in rooms: 2"));
    await userEvent.click(trigger);
    const tip = screen.getByRole("tooltip");
    for (const text of [
      "Accusation location: Any room",
      "Accuse after suggestion in the same turn: On",
      "Suggest after staying in a room: Off",
      "Turn time limit: 90 s",
      "Time to show a card: 30 s",
      "Face-down cards in rooms: 2",
      "Automatic notes: On",
      "Visibility: Private",
      "Spectators can join a running game: On",
    ])
      expect(tip).toHaveTextContent(text);
  });
});
