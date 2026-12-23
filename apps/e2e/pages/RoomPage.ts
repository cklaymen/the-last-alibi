import { expect, type Page } from "@playwright/test";

/** The shell's room bar (always visible in a room) and the game picker. Members and settings need `expand()`. */
export class RoomPage {
  constructor(readonly page: Page) {}

  bar() {
    return this.page.getByRole("region", { name: "Room", exact: true });
  }

  /** The one-line summary (`#<code>`, game, player count) that expands the bar. */
  toggle() {
    return this.bar().getByRole("button", { name: /^#\d{4,6}/ });
  }

  /** Expands the bar (collapsed while a game is played): members, actions, settings. */
  async expand(): Promise<void> {
    const toggle = this.toggle();
    await expect(toggle).toBeVisible();
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  }

  members() {
    return this.bar().getByRole("region", { name: "Members" });
  }

  /** A member row (players and spectators) by nickname. */
  member(name: string) {
    return this.members().getByRole("listitem").filter({ hasText: name });
  }

  /** A room setting ("Visibility") by its exact EN label (expand the bar first). */
  setting(label: string) {
    return this.bar().getByLabel(label, { exact: true });
  }

  async changeGame(): Promise<void> {
    await this.expand();
    await this.bar().getByRole("button", { name: "Change game" }).click();
    await this.page.getByRole("dialog", { name: "Change game" }).getByRole("button", { name: "Change game" }).click();
  }

  async leave(): Promise<void> {
    await this.expand();
    await this.bar().getByRole("button", { name: "Leave room" }).click();
  }

  /** The game card of the picker (enabled for the host only). */
  gameCard(name = "The Last Alibi") {
    return this.page.getByRole("button", { name: `Play ${name}` });
  }
}
