import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { RevealedCards } from "./RevealedCards.js";
import { makeReplay } from "./testFixtures.js";

const row = (card: string) =>
  within(screen.getByRole("region", { name: "Revealed cards" })).getByRole("listitem", { name: card });

describe("RevealedCards", () => {
  it("lists every card with its owner", () => {
    render(<RevealedCards replay={makeReplay()} step={0} perspective="p1" onPerspective={vi.fn()} />);
    expect(row("Dagger")).toHaveTextContent("Bob");
    expect(row("Wrench")).toHaveTextContent("Envelope");
    expect(row("Ms. Red")).toHaveTextContent("Face down in Kitchen");
    expect(within(screen.getByRole("region", { name: "Revealed cards" })).getAllByRole("listitem")).toHaveLength(21);
  });

  it("marks cards known by the selected player", async () => {
    const onPerspective = vi.fn();
    const { rerender } = render(
      <RevealedCards replay={makeReplay()} step={3} perspective="p1" onPerspective={onPerspective} />,
    );
    expect(row("Rope")).toHaveTextContent("known");
    expect(row("Dagger")).not.toHaveTextContent("known");
    expect(row("Dagger")).toHaveAttribute("data-known", "false");

    rerender(<RevealedCards replay={makeReplay()} step={4} perspective="p1" onPerspective={onPerspective} />);
    expect(row("Dagger")).toHaveTextContent("known");
    expect(row("Dagger")).toHaveAttribute("data-known", "true");

    const select = screen.getByRole("combobox", { name: "Player's knowledge" });
    expect(select).toHaveValue("p1");
    await userEvent.selectOptions(select, "Cleo");
    expect(onPerspective).toHaveBeenCalledWith("p3");
  });
});
