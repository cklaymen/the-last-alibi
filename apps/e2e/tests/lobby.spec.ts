import { JoinPage } from "../pages/JoinPage.js";
import { expect, test } from "../fixtures/players.js";

test("the player count lists members and the host; only the host sees remove buttons", async ({ table }) => {
  const t = await table(2);
  const [ada, bob] = t.players;
  await expect(ada!.room.toggle()).toHaveAccessibleName(`#${t.code} The Last Alibi Players: 2`);
  await expect(ada!.room.bar()).toContainText("Private");
  await ada!.room.showPlayers();
  await bob!.room.showPlayers();
  await expect(ada!.room.members()).toContainText("Players (2/6)");
  await expect(ada!.room.bar().getByRole("radio")).toHaveCount(0);
  await expect(ada!.room.member("Ada")).toContainText("host");
  await expect(bob!.room.member("Bob")).toContainText("(you)");
  await expect(ada!.room.members().getByRole("button", { name: "Remove Bob" })).toBeVisible();
  await expect(bob!.room.members().getByRole("button", { name: /^Remove / })).toHaveCount(0);
  await expect(bob!.room.setting("Visibility")).toBeDisabled();
});

test("a nickname already used in the room is rejected", async ({ table, newPage }) => {
  const t = await table(1);
  const other = await newPage();
  await other.join.joinRoom("ada", t.code);
  await expect(other.page.getByRole("alert")).toContainText("already taken");
});

test("the room bar stays expanded in the game's lobby and collapses once play starts (also after a refresh)", async ({ table }) => {
  const t = await table(2);
  const [ada, bob] = t.players;
  for (const p of [ada!, bob!]) await expect(p.room.toggle()).toHaveAttribute("aria-expanded", "true");
  await expect(ada!.room.bar().getByRole("button", { name: "Copy invite link" })).toBeVisible();
  // The game's Rules button lives in the room bar; the game has no title bar of its own.
  await expect(ada!.room.bar().getByRole("button", { name: "Rules" })).toBeVisible();
  await t.start();
  for (const p of [ada!, bob!]) {
    await expect(p.room.toggle()).toHaveAttribute("aria-expanded", "false");
    await expect(p.room.bar().getByRole("button", { name: "Copy invite link" })).toBeHidden();
  }
  await bob!.page.reload();
  await bob!.game.expectInGame();
  await expect(bob!.room.toggle()).toHaveAttribute("aria-expanded", "false");
  await bob!.room.expand();
  await expect(bob!.room.bar().getByRole("button", { name: "Copy invite link" })).toBeVisible();
});

test("the host ends a running game from the room bar: everyone is back in the lobby with the bar expanded", async ({ table }) => {
  const t = await table(2);
  const [ada, bob] = t.players;
  await t.start();
  await bob!.room.expand();
  await expect(bob!.room.bar().getByRole("button", { name: "End game" })).toHaveCount(0);
  await ada!.room.expand();
  await ada!.room.bar().getByRole("button", { name: "End game" }).click();
  await ada!.page.getByRole("dialog", { name: "End the game?" }).getByRole("button", { name: "End game" }).click();
  await expect(ada!.game.startButton()).toBeEnabled();
  for (const p of [ada!, bob!]) {
    await expect(p.game.character("Ms. Red")).toBeVisible();
    await expect(p.room.toggle()).toHaveAttribute("aria-expanded", "true");
  }
});

test("the logo in a room asks before leaving; confirming leaves the room", async ({ table }) => {
  const t = await table(2);
  const [ada, bob] = t.players;
  const logo = bob!.page.getByRole("link", { name: "Party Games – home" });
  const dialog = bob!.page.getByRole("dialog", { name: "Leave room" });
  await logo.click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(bob!.room.bar()).toContainText(`#${t.code}`);
  await logo.click();
  await dialog.getByRole("button", { name: "Leave room" }).click();
  await expect(bob!.page).toHaveURL(/\/$/);
  await expect(bob!.page.getByRole("button", { name: "Create room" })).toBeVisible();
  await expect(ada!.room.toggle()).toHaveAccessibleName(`#${t.code} The Last Alibi Players: 1`);
});

test("a click on the Rules backdrop closes Rules and leaves the collapsed room bar as it was", async ({ table, isMobile }) => {
  test.skip(isMobile, "on a phone the Rules sheet fills the screen: no backdrop to click");
  const t = await table(2);
  const ada = t.players[0]!;
  await t.start();
  await expect(ada.room.toggle()).toHaveAttribute("aria-expanded", "false");
  await ada.room.bar().getByRole("button", { name: "Rules" }).click();
  const rules = ada.page.getByRole("dialog", { name: "How to play" });
  await expect(rules).toBeVisible();
  await ada.page.mouse.click(5, 5);
  await expect(rules).toBeHidden();
  await expect(ada.room.toggle()).toHaveAttribute("aria-expanded", "false");
});

test("refreshing the page keeps the member and their character", async ({ table }) => {
  const t = await table(2);
  const bob = t.players[1]!;
  await bob.game.chooseCharacter("Col. Yellow");
  await bob.page.reload();
  await expect(bob.room.bar()).toContainText(`#${t.code}`);
  await expect(bob.game.character("Col. Yellow")).toHaveAttribute("aria-pressed", "true");
});

test("home screen shows version", async ({ page }) => {
  await new JoinPage(page).open();
  await expect(page.getByText(/^Version /)).toBeVisible();
});
