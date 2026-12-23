import { expect, test } from "../fixtures/players.js";

test("someone joining through the link is a spectator and becomes a player by picking a character", async ({ table, newPage }) => {
  const t = await table(1);
  const ada = t.players[0]!;
  const zed = await newPage();
  await zed.join.joinByLink("Zed", t.code);
  await ada.room.showSpectators();
  await expect(ada.room.members()).toContainText("Spectators (1)");
  await expect(zed.game.character("Ms. Red")).toBeDisabled();
  await expect(zed.page.getByRole("button", { name: "Give up my seat" })).toHaveCount(0);

  await zed.game.chooseCharacter("Col. Yellow");
  await expect(ada.game.players().getByText("Zed")).toBeVisible();
  await expect(ada.room.members()).toContainText("No spectators");
  await ada.room.showPlayers();
  await expect(ada.room.members()).toContainText("Players (2/6)");
});

test("a player gives up the seat during setup and can pick again", async ({ table }) => {
  const t = await table(2);
  const [ada, bob] = t.players;
  await bob!.page.getByRole("button", { name: "Give up my seat" }).click();
  await expect(bob!.game.character("Col. Yellow")).toHaveAttribute("aria-pressed", "false");
  await expect(ada!.game.players().getByText("Bob")).toHaveCount(0);
  await ada!.room.showSpectators();
  await expect(ada!.room.members()).toContainText("Spectators (1)");

  await bob!.game.chooseCharacter("Mrs. White");
  await expect(ada!.game.players().getByText("Bob")).toBeVisible();
  await t.start();
});

test("a spectator watches a running game and the host can remove them", async ({ table, newPage }) => {
  const t = await table(2);
  await t.start();
  const zed = await newPage();
  await zed.join.joinByLink("Zed", t.code);
  await expect(zed.game.board()).toBeVisible();
  await expect(zed.game.spectatorBanner()).toBeVisible();
  await expect(zed.game.notebook()).toHaveCount(0);

  await t.players[0]!.room.showSpectators();
  await t.players[0]!.room.members().getByRole("button", { name: "Remove Zed" }).click();
  await expect(zed.page.getByRole("alert")).toContainText("The host removed you from the room.");
  await expect(t.players[0]!.room.members()).toContainText("No spectators");
});
