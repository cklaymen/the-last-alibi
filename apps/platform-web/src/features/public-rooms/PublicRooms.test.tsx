import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PublicRoom } from "@party-games/platform-contracts";
import { PublicRooms } from "./PublicRooms.js";

const room = (over: Partial<PublicRoom>): PublicRoom => ({
  code: "111111", hostName: "Ada", game: "alibi", playerCount: 2, maxPlayers: 6, spectatorCount: 0, ...over,
});

describe("PublicRooms", () => {
  it("lists host, game, players / max, spectators and one Join button per room", async () => {
    const onJoin = vi.fn();
    render(
      <PublicRooms
        rooms={[room({}), room({ code: "222222", hostName: "Bob", game: null, maxPlayers: null, spectatorCount: 3 })]}
        canJoin
        onJoin={onJoin}
      />,
    );
    const list = screen.getByRole("region", { name: "Public rooms" });
    const [ada, bob] = within(list).getAllByRole("listitem");
    expect(ada).toHaveTextContent("Ada's room");
    expect(ada).toHaveTextContent("The Last Alibi");
    expect(ada).toHaveTextContent("2/6 players");
    expect(bob).toHaveTextContent("Choosing a game");
    expect(bob).toHaveTextContent("2 players");
    expect(bob).toHaveTextContent("3 watching");
    expect(within(list).getAllByRole("button")).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Join Bob's room" }));
    expect(onJoin).toHaveBeenCalledWith("222222");
  });

  it("disables Join without a valid nickname", () => {
    render(<PublicRooms rooms={[room({})]} canJoin={false} onJoin={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Join Ada's room" })).toBeDisabled();
  });

  it("shows the empty state", () => {
    render(<PublicRooms rooms={[]} canJoin onJoin={vi.fn()} />);
    expect(screen.getByText("No public rooms – create your own")).toBeInTheDocument();
  });
});
