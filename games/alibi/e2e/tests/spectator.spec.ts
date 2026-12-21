import { expect, test } from "../fixtures/players.js";

test("a spectator watches a running game without cards or actions", async ({ table }) => {
  const t = await table(2, { spectators: 1 });
  const zed = t.spectators[0]!;
  await expect(zed.page.getByRole("button", { name: "Ms. Red" })).toBeDisabled();
  await t.start();

  await expect(zed.game.board()).toBeVisible();
  await expect(zed.game.spectatorBanner()).toBeVisible();
  await expect(zed.game.section("Cards")).toHaveCount(0);
  await expect(zed.page.getByRole("button", { name: "Roll dice" })).toHaveCount(0);
});

test("a spectator picks a free character and becomes a player; a player can give up the seat", async ({ table }) => {
  const t = await table(2, { spectators: 1 });
  const [ada] = t.players;
  const zed = t.spectators[0]!;
  await expect(zed.page.getByRole("button", { name: "Give up my seat" })).toHaveCount(0);

  await zed.lobby.chooseCharacter("Mrs. White");
  await expect(ada!.lobby.players().getByText("Spectator 1")).toBeVisible();
  await expect(ada!.lobby.players().getByRole("img", { name: "Mrs. White" })).toBeVisible();

  await zed.page.getByRole("button", { name: "Give up my seat" }).click();
  await expect(zed.page.getByRole("button", { name: "Mrs. White" })).toHaveAttribute("aria-pressed", "false");
  await expect(ada!.lobby.players().getByText("Spectator 1")).toHaveCount(0);
});
