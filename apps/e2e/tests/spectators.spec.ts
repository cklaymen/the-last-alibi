import { GamePage } from "../pages/GamePage.js";
import { JoinPage } from "../pages/JoinPage.js";
import { expect, test } from "../fixtures/players.js";
import { WEB_URL } from "../fixtures/urls.js";

test("a spectator watches a running game", async ({ table, browser }) => {
  const t = await table(2);
  await t.start();

  const ctx = await browser.newContext({ locale: "en-US", baseURL: WEB_URL });
  const page = await ctx.newPage();
  await page.goto(`/room/${t.code}`);
  await expect(page.getByRole("button", { name: "Watch" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Join", exact: true })).toHaveCount(0);
  await new JoinPage(page).watchRoom("Zed", t.code);

  const game = new GamePage(page);
  await expect(game.board()).toBeVisible();
  await expect(game.spectatorBanner()).toBeVisible();
  await expect(game.section("Cards")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Roll dice" })).toHaveCount(0);
  await ctx.close();
});

test("switching to spectator frees the character in the lobby", async ({ table }) => {
  const t = await table(2);
  const [ada, bob] = t.players;
  await expect(ada!.lobby.startButton()).toBeEnabled();

  await bob!.lobby.role("I watch").click();
  await expect(bob!.lobby.role("I watch")).toBeChecked();
  await expect(bob!.page.getByRole("region", { name: "Select character" })).toHaveCount(0);
  await expect(ada!.lobby.spectators().getByText("Bob")).toBeVisible();
  await expect(ada!.lobby.players().getByText("Bob")).toHaveCount(0);
  await expect(ada!.lobby.character("Col. Yellow")).toBeEnabled();
  await expect(ada!.lobby.startButton()).toBeDisabled();
});

test("the host removes a spectator during a running game", async ({ table, browser }) => {
  const t = await table(2);
  await t.start();
  const ada = t.players[0]!;

  const ctx = await browser.newContext({ locale: "en-US", baseURL: WEB_URL });
  const page = await ctx.newPage();
  await new JoinPage(page).watchRoom("Zed", t.code);
  await expect(new GamePage(page).spectatorBanner()).toBeVisible();

  const spectators = ada.page.getByRole("region", { name: "Spectators" });
  await spectators.getByRole("button", { name: "Remove Zed" }).click();
  await expect(page.getByRole("alert")).toContainText("The host removed you from the room.");
  await expect(spectators).toHaveCount(0);
  await ctx.close();
});
