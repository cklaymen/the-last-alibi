import { expect, test } from "../fixtures/players.js";

test("rules button in the game bar opens \"How to play\"", async ({ table }) => {
  const page = (await table(2)).players[0]!.page;
  await page.getByRole("button", { name: "Rules" }).click();
  const dialog = page.getByRole("dialog", { name: "How to play" });
  await expect(dialog).toContainText("Goal: find out who did it");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});

test("in the lobby a guest sees the host's turn limit as a room setting", async ({ table }) => {
  const t = await table(2);
  const [ada, bob] = t.players;
  await ada!.lobby.setting("Turn time limit").selectOption({ label: "30 s" });
  await expect(bob!.lobby.selected("Turn time limit")).toHaveText("30 s");
  await bob!.page.getByRole("button", { name: "Rules" }).click();
  await expect(
    bob!.page.getByRole("dialog", { name: "How to play" }).getByRole("listitem").filter({ hasText: "30 s per turn" }),
  ).toContainText("Room setting");
});
