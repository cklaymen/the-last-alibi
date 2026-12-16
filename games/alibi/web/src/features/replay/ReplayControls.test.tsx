import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ReplayControls } from "./ReplayControls.js";

function setup(step: number) {
  const onGoTo = vi.fn();
  const onExit = vi.fn();
  render(<ReplayControls step={step} total={6} onGoTo={onGoTo} onExit={onExit} />);
  return { onGoTo, onExit, nav: screen.getByRole("group", { name: "Replay navigation" }) };
}

describe("ReplayControls", () => {
  it("navigation buttons and arrow keys change the step", async () => {
    const { onGoTo, onExit, nav } = setup(3);
    expect(within(nav).getByText("Step 3 of 6")).toBeInTheDocument();
    await userEvent.click(within(nav).getByRole("button", { name: "First step" }));
    await userEvent.click(within(nav).getByRole("button", { name: "Previous step" }));
    await userEvent.click(within(nav).getByRole("button", { name: "Next step" }));
    await userEvent.click(within(nav).getByRole("button", { name: "Last step" }));
    expect(onGoTo.mock.calls.map(([s]) => s)).toEqual([0, 2, 4, 6]);
    onGoTo.mockClear();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(onGoTo.mock.calls.map(([s]) => s)).toEqual([2, 4]);
    await userEvent.click(within(nav).getByRole("button", { name: "Exit review" }));
    expect(onExit).toHaveBeenCalled();
  });

  it("arrow keys are ignored while typing in an input", () => {
    const { onGoTo } = setup(3);
    const input = document.createElement("input");
    document.body.append(input);
    fireEvent.keyDown(input, { key: "ArrowLeft" });
    expect(onGoTo).not.toHaveBeenCalled();
    input.remove();
  });

  it("first/previous disabled at step 0", () => {
    const { nav } = setup(0);
    expect(within(nav).getByRole("button", { name: "First step" })).toBeDisabled();
    expect(within(nav).getByRole("button", { name: "Previous step" })).toBeDisabled();
    expect(within(nav).getByRole("button", { name: "Next step" })).toBeEnabled();
  });
});
