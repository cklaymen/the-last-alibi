import { expect, test } from "../fixtures/players.js";

test("a spectator watches a running game without cards or actions", async ({ table }) => {
  const t = await table(2, { spectators: 1 });
  const zed = t.spectators[0]!;
  await expect(zed.page.getByRole("region", { name: "Select character" })).toHaveCount(0);
  await t.start();

  await expect(zed.game.board()).toBeVisible();
  await expect(zed.game.spectatorBanner()).toBeVisible();
  await expect(zed.game.section("Cards")).toHaveCount(0);
  await expect(zed.page.getByRole("button", { name: "Roll dice" })).toHaveCount(0);
});
