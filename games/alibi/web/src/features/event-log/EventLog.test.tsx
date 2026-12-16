import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { GameEvent } from "@mystery-game/contracts";
import { makeGame } from "../game/testFixtures.js";
import { describeEvent } from "./describe.js";
import { EventLog } from "./EventLog.js";

const triple = { suspect: "red", weapon: "rope", room: "kitchen" } as const;

const cases: [GameEvent, string][] = [
  [{ type: "game_started", firstPlayerId: "p1" }, "The game has started. Alice goes first."],
  [{ type: "rolled", playerId: "p1", dice: [3, 4] }, "Alice rolled 7 (3 + 4)."],
  [{ type: "moved", playerId: "p1", to: { kind: "room", roomId: "kitchen" } }, "Alice entered the Kitchen."],
  [{ type: "moved", playerId: "p1", to: { kind: "cell", position: { row: 1, col: 1 } } }, "Alice moved."],
  [
    { type: "passage_used", playerId: "p2", from: "kitchen", to: "study" },
    "Bob took the secret passage from the Kitchen to the Study.",
  ],
  [{ type: "suggested", playerId: "p1", suggestion: triple }, "Alice suggests Ms. Red with the Rope in the Kitchen."],
  [{ type: "cannot_disprove", playerId: "p2" }, "Bob cannot disprove."],
  [{ type: "card_shown", playerId: "p3", toPlayerId: "p1" }, "Cleo showed a card to Alice."],
  [{ type: "no_one_disproved", suggesterId: "p1" }, "Nobody could disprove."],
  [
    { type: "accused", playerId: "p2", accusation: triple, correct: true },
    "Bob accuses Ms. Red with the Rope in the Kitchen – correct!",
  ],
  [
    { type: "accused", playerId: "p2", accusation: triple, correct: false },
    "Bob accuses Ms. Red with the Rope in the Kitchen – wrong. Bob is out.",
  ],
  [{ type: "turn_ended", playerId: "p1" }, "Alice ended the turn."],
  [{ type: "turn_skipped", playerId: "p2" }, "Bob is away – turn skipped."],
  [{ type: "turn_timed_out", playerId: "p1" }, "Alice's time ran out."],
  [
    { type: "disprove_timed_out", playerId: "p3" },
    "Cleo did not choose in time – a random card was shown.",
  ],
  [{ type: "game_won", playerId: "p3", reason: "LAST_STANDING" }, "Cleo wins!"],
];

describe("EventLog", () => {
  it("renders every event type in EN, newest last", () => {
    const game = makeGame({ events: cases.map(([event], seq) => ({ seq, event })) });
    render(<EventLog game={game} />);
    const items = within(screen.getByRole("region", { name: "Event log" })).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual(cases.map(([, text], i) => `#${i + 1}${text}`));
  });

  it("suggested entry shows icons of the three cards", () => {
    const game = makeGame({ events: [{ seq: 0, event: { type: "suggested", playerId: "p1", suggestion: triple } }] });
    render(<EventLog game={game} />);
    const li = within(screen.getByRole("region", { name: "Event log" })).getByRole("listitem");
    const icons = [...li.querySelectorAll("[data-card-icon]")].map((el) => el.getAttribute("data-card-icon"));
    expect(icons).toEqual(["red", "rope", "kitchen"]);
    expect(li).toHaveTextContent("Alice suggests Ms. Red with the Rope in the Kitchen.");
  });

  it("entries are numbered", () => {
    const game = makeGame({ events: cases.slice(0, 3).map(([event], seq) => ({ seq, event })) });
    render(<EventLog game={game} />);
    const items = within(screen.getByRole("region", { name: "Event log" })).getAllByRole("listitem");
    expect(items.map((li) => li.textContent?.slice(0, 2))).toEqual(["#1", "#2", "#3"]);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("replay mode renders step buttons and marks the current step", async () => {
    const onGoTo = vi.fn();
    const game = makeGame({ events: cases.slice(0, 4).map(([event], seq) => ({ seq, event })) });
    render(
      <EventLog game={game} replay={{ step: 2, onGoTo, shownCards: [null, null, null, null], highlightPlayerId: "p1" }} />,
    );
    const log = screen.getByRole("region", { name: "Event log" });
    const buttons = within(log).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Go to step 1",
      "Go to step 2",
      "Go to step 3",
      "Go to step 4",
    ]);
    expect(buttons[1]).toHaveAttribute("aria-current", "step");
    expect(buttons[0]).not.toHaveAttribute("aria-current");
    expect(buttons[2]).toHaveAttribute("data-later", "true");
    expect(buttons[0]).not.toHaveAttribute("data-later");
    await userEvent.click(buttons[3]!);
    expect(onGoTo).toHaveBeenCalledWith(4);
  });

  it("shows the shown card in replay and highlights entries of the selected player", () => {
    const game = makeGame({
      events: [
        { seq: 0, event: { type: "card_shown", playerId: "p3", toPlayerId: "p1" } },
        { seq: 1, event: { type: "card_shown", playerId: "p3", toPlayerId: "p2" } },
      ],
    });
    render(
      <EventLog game={game} replay={{ step: 2, onGoTo: vi.fn(), shownCards: ["rope", "hall"], highlightPlayerId: "p1" }} />,
    );
    const [first, second] = within(screen.getByRole("region", { name: "Event log" })).getAllByRole("listitem");
    expect(first).toHaveTextContent("Cleo showed a card to Alice.Rope");
    expect(second).toHaveTextContent("Hall");
    expect(first).toHaveAttribute("data-highlight", "true");
    expect(second).not.toHaveAttribute("data-highlight");
  });

  it("describeEvent resolves names and cards", () => {
    const d = describeEvent(
      { type: "card_shown", playerId: "a", toPlayerId: "b" },
      { name: (id) => id.toUpperCase(), card: (id) => id },
    );
    expect(d).toEqual({ key: "card_shown", params: { name: "A", name2: "B" } });
  });
});
