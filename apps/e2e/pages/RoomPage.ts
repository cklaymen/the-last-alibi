import type { Page } from "@playwright/test";

/** The shell's room bar (always visible in a room) and the game picker. */
export class RoomPage {
  constructor(readonly page: Page) {}

  bar() {
    return this.page.getByRole("region", { name: "Room", exact: true });
  }

  members() {
    return this.bar().getByRole("region", { name: "Members" });
  }

  /** A member row (players and spectators) by nickname. */
  member(name: string) {
    return this.members().getByRole("listitem").filter({ hasText: name });
  }

  /** "I play" / "I watch" radio of my role. */
  role(name: "I play" | "I watch") {
    return this.bar().getByRole("radiogroup", { name: "My role" }).getByRole("radio", { name });
  }

  /** A room setting ("Visibility", "Spectators can join") by its exact EN label. */
  setting(label: string) {
    return this.bar().getByLabel(label, { exact: true });
  }

  async changeGame(): Promise<void> {
    await this.bar().getByRole("button", { name: "Change game" }).click();
    await this.page.getByRole("dialog", { name: "Change game" }).getByRole("button", { name: "Change game" }).click();
  }

  async leave(): Promise<void> {
    await this.bar().getByRole("button", { name: "Leave room" }).click();
  }

  /** The game card of the picker (enabled for the host only). */
  gameCard(name = "The Last Alibi") {
    return this.page.getByRole("button", { name: `Play ${name}` });
  }
}
