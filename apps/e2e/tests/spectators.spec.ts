import { expect, test } from "../fixtures/players.js";

test("someone joining with 'Watch' during setup is a spectator", async ({ table, newPage }) => {
  const t = await table(1);
  const zed = await newPage();
  await zed.join.joinByLink("Zed", t.code, "Watch");
  await expect(zed.room.role("I watch")).toBeChecked();
  await expect(zed.game.players()).toBeVisible();
  await expect(zed.game.character("Ms. Red")).toHaveCount(0);
  await expect(t.players[0]!.room.members()).toContainText("Spectators (1)");
});

test("switching roles during setup; during play the game refuses", async ({ table }) => {
  const t = await table(2);
  const [ada, bob] = t.players;
  await bob!.room.role("I watch").click();
  await expect(bob!.room.role("I watch")).toBeChecked();
  await expect(bob!.game.character("Col. Yellow")).toHaveCount(0);
  await expect(ada!.game.players().getByText("Bob")).toHaveCount(0);

  await bob!.room.role("I play").click();
  await expect(bob!.game.character("Col. Yellow")).toBeVisible();
  await t.start();
  await bob!.room.role("I watch").click();
  await expect(bob!.room.bar().getByRole("alert")).toContainText("The game has already started.");
  await expect(bob!.room.role("I play")).toBeChecked();
});

test("a spectator watches a running game and the host can remove them", async ({ table, newPage }) => {
  const t = await table(2);
  await t.start();
  const zed = await newPage();
  await zed.join.joinByLink("Zed", t.code, "Watch");
  await expect(zed.game.board()).toBeVisible();
  await expect(zed.game.spectatorBanner()).toBeVisible();
  await expect(zed.game.notebook()).toHaveCount(0);

  await t.players[0]!.room.members().getByRole("button", { name: "Remove Zed" }).click();
  await expect(zed.page.getByRole("alert")).toContainText("The host removed you from the room.");
  await expect(t.players[0]!.room.members()).not.toContainText("Spectators");
});

test("with spectators off, joining a running game is refused with the game's reason", async ({ table, newPage }) => {
  const t = await table(2);
  await t.players[0]!.room.setting("Spectators can join").click();
  await expect(t.players[0]!.room.setting("Spectators can join")).not.toBeChecked();
  await t.start();
  const zed = await newPage();
  await zed.page.goto(`/room/${t.code}`);
  await expect(zed.page.getByRole("button", { name: "Watch" })).toHaveCount(0);
  await zed.page.getByLabel("Your nickname").fill("Zed");
  await zed.page.getByRole("button", { name: "Join", exact: true }).click();
  await expect(zed.page.getByRole("alert")).toContainText("The game has already started.");
});
