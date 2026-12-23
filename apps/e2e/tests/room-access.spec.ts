import { expect, test } from "../fixtures/players.js";

test("/games/alibi with a remembered nickname creates a room with the game at once", async ({ newPage }) => {
  const ada = await newPage();
  const first = await ada.join.createRoom("Ada");
  await ada.room.leave();

  await ada.page.goto("/games/alibi");
  await expect(ada.page).toHaveURL(/\/room\/\d{6}$/);
  expect(ada.page.url()).not.toContain(first);
  await expect(ada.game.character("Ms. Red")).toBeVisible();
});

test("/games/alibi without a nickname asks for it, then creates the room", async ({ newPage }) => {
  const ada = await newPage();
  await ada.page.goto("/games/alibi");
  await expect(ada.page.getByRole("heading", { name: "New room: The Last Alibi" })).toBeVisible();
  await ada.page.getByLabel("Your nickname").fill("Ada");
  await ada.page.getByRole("button", { name: "Create room" }).click();
  await expect(ada.page).toHaveURL(/\/room\/\d{6}$/);
  await expect(ada.game.character("Ms. Red")).toBeVisible();
});

test("a link to a room that does not exist shows an error", async ({ page }) => {
  await page.goto("/room/999999");
  await expect(page.getByRole("alert")).toContainText("This room does not exist.");
  await expect(page.getByRole("button", { name: "Join", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Create a new room instead" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("leaving the room goes home and the browser remembers the last nickname", async ({ table }) => {
  const t = await table(2);
  const [ada, bob] = t.players;
  await bob!.room.leave();
  await expect(bob!.page).toHaveURL(/\/$/);
  await expect(bob!.page.getByLabel("Your nickname")).toHaveValue("Bob");
  await ada!.room.showPlayers();
  await expect(ada!.room.member("Bob")).toHaveCount(0);
  await expect(ada!.game.players().getByText("Bob")).toHaveCount(0);
});

test("a member renames themselves (not to a taken name) and the game shows the new name", async ({ table }) => {
  const t = await table(2);
  const [ada, bob] = t.players;
  await bob!.page.getByRole("button", { name: "Change nickname" }).click();
  const dialog = bob!.page.getByRole("dialog", { name: "Change nickname" });
  await dialog.getByLabel("Nickname").fill("ADA");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText("already taken");
  await dialog.getByLabel("Nickname").fill("Bobby");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await ada!.room.showPlayers();
  await expect(ada!.room.member("Bobby")).toBeVisible();
  await expect(ada!.game.players().getByText("Bobby")).toBeVisible();
  await expect(bob!.page.getByRole("button", { name: "Change nickname" })).toContainText("Bobby");
});

test("the host removes a player during setup; during play the game refuses", async ({ table }) => {
  const t = await table(3);
  const [ada, bob, cyd] = t.players;
  await ada!.room.showPlayers();
  await ada!.room.members().getByRole("button", { name: "Remove Cyd" }).click();
  await expect(cyd!.page.getByRole("alert")).toContainText("The host removed you from the room.");
  await expect(cyd!.page).toHaveURL(/\/$/);
  await expect(bob!.game.players().getByText("Cyd")).toHaveCount(0);

  await ada!.game.chooseCharacter("Ms. Red");
  await bob!.game.chooseCharacter("Col. Yellow");
  await ada!.game.startButton().click();
  await ada!.game.expectInGame();
  await ada!.room.showPlayers();
  await ada!.room.members().getByRole("button", { name: "Remove Bob" }).click();
  await expect(ada!.room.bar().getByRole("alert")).toContainText("The game has already started.");
  await expect(ada!.room.member("Bob")).toBeVisible();
});
