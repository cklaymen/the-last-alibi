import { applyScenario, ENVELOPE, HANDS_3 } from "../fixtures/api.js";
import { expect, test } from "../fixtures/players.js";

// The e2e platform API runs with a short grace period (PRESENCE_GRACE_MS in playwright.config.ts).

test("a player who closes the tab during setup is shown offline and then leaves the room and the game", async ({ table }) => {
  const t = await table(2);
  const [ada, bob] = t.players;
  await ada!.room.showPlayers();
  await bob!.context.close();
  await expect(ada!.room.member("Bob")).toContainText("offline");
  await expect(ada!.room.member("Bob")).toHaveCount(0, { timeout: 15_000 });
  await expect(ada!.game.players().getByText("Bob")).toHaveCount(0);
});

test("during a game an away player's turn is skipped and they can come back", async ({ table, request }) => {
  test.setTimeout(60_000);
  const t = await table(3);
  await t.start();
  const [ada, bob, cyd] = t.players;
  await applyScenario(request, t.code, { envelope: ENVELOPE, hands: HANDS_3 });

  const url = bob!.page.url();
  await bob!.page.close();
  await ada!.room.showPlayers();
  await expect(ada!.room.member("Bob")).toContainText(/offline|away/);

  await ada!.game.action("End turn").click();
  await expect(ada!.game.log().getByText("Bob is away – turn skipped.")).toBeVisible({ timeout: 15_000 });
  await expect(cyd!.game.turnStatus()).toHaveText("Your turn");

  // Bob comes back (same browser) and is online again.
  const back = await bob!.context.newPage();
  await back.goto(url);
  await expect(back.getByRole("region", { name: "Cards" }).locator("tr[data-in-hand]").getByText("Dagger")).toBeVisible({ timeout: 15_000 });
  await ada!.room.showPlayers();
  await expect(ada!.room.member("Bob")).not.toContainText(/offline|away/);
});
