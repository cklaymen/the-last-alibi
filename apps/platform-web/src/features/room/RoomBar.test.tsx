import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithRoom, testRoom } from "../../test/renderWithRoom.js";
import { RoomBar } from "./RoomBar.js";

describe("RoomBar", () => {
  it("with a game: one collapsed line (#code, game, player count) that expands", async () => {
    const user = userEvent.setup();
    renderWithRoom(<RoomBar />);
    const toggle = screen.getByRole("button", { name: "#1234 The Last Alibi Players: 2" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("region", { name: "Members" })).toBeNull();
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("region", { name: "Members" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy invite link" })).toBeInTheDocument();
  });

  it("lists players (n/max) and spectators with presence and host; no role toggle", async () => {
    renderWithRoom(<RoomBar />);
    await userEvent.click(screen.getByRole("button", { expanded: false }));
    const members = screen.getByRole("region", { name: "Members" });
    expect(members).toHaveTextContent("Players (2/6)");
    expect(members).toHaveTextContent("Spectators (1)");
    const bob = within(members).getAllByRole("listitem").find((li) => li.textContent?.includes("Bob"))!;
    expect(bob).toHaveTextContent("offline");
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("the host kicks, edits settings and changes the game after confirming", async () => {
    const user = userEvent.setup();
    const { value } = renderWithRoom(<RoomBar />);
    await user.click(screen.getByRole("button", { expanded: false }));
    await user.click(screen.getByRole("button", { name: "Remove Bob" }));
    expect(value.send).toHaveBeenCalledWith("room:kick", { playerId: "p2" });
    await user.selectOptions(screen.getByLabelText("Visibility"), "public");
    expect(value.send).toHaveBeenCalledWith("room:settings", { visibility: "public" });

    await user.click(screen.getByRole("button", { name: "Change game" }));
    const dialog = screen.getByRole("dialog", { name: "Change game" });
    await user.click(within(dialog).getByRole("button", { name: "Change game" }));
    expect(value.send).toHaveBeenCalledWith("room:change_game", {});
  });

  it("others cannot kick, edit settings or change the game", async () => {
    const user = userEvent.setup();
    renderWithRoom(<RoomBar />, { myId: "p2" });
    await user.click(screen.getByRole("button", { expanded: false }));
    expect(screen.queryByRole("button", { name: /^Remove / })).toBeNull();
    expect(screen.queryByRole("button", { name: "Change game" })).toBeNull();
    expect(screen.getByLabelText("Visibility")).toBeDisabled();
  });

  it("expanded by default in the game picker, without 'Change game'", () => {
    renderWithRoom(<RoomBar />, { room: { ...testRoom, game: null } });
    expect(screen.getByRole("button", { name: "#1234 Choosing a game Players: 2" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("button", { name: "Change game" })).toBeNull();
    expect(screen.getByRole("region", { name: "Members" })).toHaveTextContent("Players (2)");
  });
});
