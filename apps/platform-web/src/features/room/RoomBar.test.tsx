import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithRoom, testRoom } from "../../test/renderWithRoom.js";
import { RoomBar } from "./RoomBar.js";

describe("RoomBar", () => {
  it("lists players (n/max) and spectators with role, presence and host", () => {
    renderWithRoom(<RoomBar />);
    const members = screen.getByRole("region", { name: "Members" });
    expect(members).toHaveTextContent("Players (2/6)");
    expect(members).toHaveTextContent("Spectators (1)");
    const bob = within(members).getAllByRole("listitem").find((li) => li.textContent?.includes("Bob"))!;
    expect(bob).toHaveTextContent("offline");
    expect(screen.getByRole("radio", { name: "I play" })).toBeChecked();
  });

  it("the host kicks, edits settings and changes the game after confirming", async () => {
    const user = userEvent.setup();
    const { value } = renderWithRoom(<RoomBar />);
    await user.click(screen.getByRole("button", { name: "Remove Bob" }));
    expect(value.send).toHaveBeenCalledWith("room:kick", { playerId: "p2" });
    await user.selectOptions(screen.getByLabelText("Visibility"), "public");
    expect(value.send).toHaveBeenCalledWith("room:settings", { visibility: "public" });

    await user.click(screen.getByRole("button", { name: "Change game" }));
    const dialog = screen.getByRole("dialog", { name: "Change game" });
    await user.click(within(dialog).getByRole("button", { name: "Change game" }));
    expect(value.send).toHaveBeenCalledWith("room:change_game", {});
  });

  it("others cannot kick, edit settings or change the game; a refused role change shows the reason", async () => {
    const user = userEvent.setup();
    const send = vi.fn(async () => ({ ok: false as const, code: "GAME_ALREADY_STARTED" as const }));
    renderWithRoom(<RoomBar />, { myId: "p2", send });
    expect(screen.queryByRole("button", { name: /^Remove / })).toBeNull();
    expect(screen.queryByRole("button", { name: "Change game" })).toBeNull();
    expect(screen.getByLabelText("Visibility")).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: "I watch" }));
    expect(send).toHaveBeenCalledWith("room:set_role", { role: "spectator" });
    expect(await screen.findByRole("alert")).toHaveTextContent("The game has already started.");
  });

  it("no 'Change game' without a game", () => {
    renderWithRoom(<RoomBar />, { room: { ...testRoom, game: null } });
    expect(screen.queryByRole("button", { name: "Change game" })).toBeNull();
    expect(screen.getByRole("region", { name: "Members" })).toHaveTextContent("Players (2)");
  });
});
