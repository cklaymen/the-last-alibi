import { GamePage } from "../pages/GamePage.js";
import { JoinPage } from "../pages/JoinPage.js";
import { expect, test } from "../fixtures/players.js";
import { WEB_URL } from "../fixtures/urls.js";

test("a public room appears on another browser's home screen and can be joined", async ({ table, browser }) => {
  const t = await table(1);
  const ctx = await browser.newContext({ locale: "en-US", baseURL: WEB_URL });
  const page = await ctx.newPage();
  const home = new JoinPage(page);
  await home.open();
  await page.getByLabel("Your nickname").fill("Zed");

  await t.players[0]!.lobby.setting("Visibility").selectOption({ label: "Public" });
  const entry = home.publicRoom(t.code);
  await expect(page.getByRole("region", { name: "Waiting for players" }).getByText(t.code)).toBeVisible();
  await expect(entry).toContainText("Ada's room");
  await expect(entry).toContainText("1/6 players");
  await entry.getByRole("button", { name: "Join Ada's room" }).click();
  await expect(page.getByText(`room: ${t.code}`)).toBeVisible();
  await expect(t.players[0]!.lobby.players().getByText("Zed")).toBeVisible();
  await ctx.close();
});

test("a private room is not listed", async ({ table, browser }) => {
  const t = await table(1);
  const ctx = await browser.newContext({ locale: "en-US", baseURL: WEB_URL });
  const page = await ctx.newPage();
  const home = new JoinPage(page);
  await home.open();
  await expect(page.getByRole("region", { name: "Public rooms" })).toBeVisible();
  await expect(home.publicRoom(t.code)).toHaveCount(0);

  // The list is live: making the room public lists it, switching back to private removes it.
  const lobby = t.players[0]!.lobby;
  await lobby.setting("Visibility").selectOption({ label: "Public" });
  await expect(home.publicRoom(t.code)).toBeVisible();
  await lobby.setting("Visibility").selectOption({ label: "Private" });
  await expect(home.publicRoom(t.code)).toHaveCount(0);
  await ctx.close();
});

test("a running public game can be watched from the list; the host can hide it during the game", async ({ table, browser }) => {
  const t = await table(2);
  await t.players[0]!.lobby.setting("Visibility").selectOption({ label: "Public" });
  await t.start();

  const ctx = await browser.newContext({ locale: "en-US", baseURL: WEB_URL });
  const page = await ctx.newPage();
  const home = new JoinPage(page);
  await home.open();
  await page.getByLabel("Your nickname").fill("Zed");
  const running = page.getByRole("region", { name: "Games in progress" }).getByRole("listitem").filter({ hasText: t.code });
  await expect(running.getByRole("button", { name: "Join Ada's room" })).toHaveCount(0);

  // The host can switch visibility during the game; the list follows live.
  const host = t.players[0]!.page;
  await host.getByText("Room settings", { exact: true }).click();
  const visibility = host.getByLabel("Visibility", { exact: true });
  await visibility.selectOption({ label: "Private" });
  await expect(running).toHaveCount(0);
  await visibility.selectOption({ label: "Public" });
  await running.getByRole("button", { name: "Watch Ada's room" }).click();
  await expect(new GamePage(page).spectatorBanner()).toBeVisible();
  await ctx.close();
});
