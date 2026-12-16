import { expect, type Page } from "@playwright/test";

/** Home screen (create / join / public list) and the join-by-link screen. */
export class JoinPage {
  constructor(private readonly page: Page) {}

  async open(): Promise<void> {
    await this.page.goto("/");
  }

  /** Creates a room (the only catalog game is selected right away) and returns its code. */
  async createRoom(nickname: string): Promise<string> {
    await this.open();
    await this.page.getByLabel("Your nickname").fill(nickname);
    await this.page.getByRole("button", { name: "Create room" }).click();
    await expect(this.page).toHaveURL(/\/games\/alibi\/\d{6}$/);
    return this.page.url().match(/(\d{6})$/)![1]!;
  }

  async joinRoom(nickname: string, code: string): Promise<void> {
    await this.open();
    await this.page.getByLabel("Your nickname").fill(nickname);
    await this.page.getByRole("button", { name: "Join room" }).click();
    await this.page.getByLabel("Room code").fill(code);
    await this.page.getByRole("button", { name: "Join room" }).click();
  }

  /** Opens the invite link and joins with the given button ("Join" or "Watch"). */
  async joinByLink(nickname: string, code: string, button: "Join" | "Watch" = "Join"): Promise<void> {
    await this.page.goto(`/room/${code}`);
    await this.page.getByLabel("Your nickname").fill(nickname);
    await this.page.getByRole("button", { name: button, exact: true }).click();
  }

  /** Entry of the public room list on the home screen, by room code. */
  publicRoom(code: string) {
    return this.page.getByRole("region", { name: "Public rooms" }).getByRole("listitem").filter({ hasText: code });
  }
}
