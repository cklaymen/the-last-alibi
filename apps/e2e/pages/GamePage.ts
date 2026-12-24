import { expect, type Page } from "@playwright/test";

/** The alibi game inside the shell (setup and play) – only what the platform suite needs. */
export class GamePage {
  constructor(readonly page: Page) {}

  /** The game's own player list (setup) / players bar (play). */
  players() {
    return this.page.getByRole("region", { name: "Players", exact: true });
  }

  character(name: string) {
    return this.page.getByRole("region", { name: "Select character" }).getByRole("button", { name });
  }

  async chooseCharacter(name: string): Promise<void> {
    await this.character(name).click();
    await expect(this.character(name)).toHaveAttribute("aria-pressed", "true");
  }

  startButton() {
    return this.page.getByRole("button", { name: "Start game" });
  }

  board() {
    return this.page.getByRole("region", { name: "Board" });
  }

  notebook() {
    return this.page.getByRole("region", { name: "Cards" });
  }

  log() {
    return this.page.getByRole("region", { name: "Event log" });
  }

  turnStatus() {
    return this.page.getByRole("status").filter({ hasText: /turn/ });
  }

  action(name: string) {
    return this.page.getByRole("button", { name, exact: true });
  }

  async expectInGame(): Promise<void> {
    await expect(this.board()).toBeVisible();
  }

  /** Banner shown to spectators in the action section. */
  spectatorBanner() {
    return this.page.getByRole("region", { name: "Actions" }).getByText("You are watching this game");
  }
}
