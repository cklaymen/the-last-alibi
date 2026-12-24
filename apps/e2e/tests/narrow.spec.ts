import { expect, test } from "../fixtures/players.js";

test("at 375 px in Polish the header (logo, nickname, switches) and the room bar with Rules fit", async ({ table }) => {
  const t = await table(2);
  const { page } = t.players[0]!;
  await page.setViewportSize({ width: 375, height: 812 });
  await t.start();
  await page.getByRole("button", { name: "Polski" }).click();
  const header = page.locator("header").first();
  await expect(header.getByRole("link", { name: "Party Games – strona główna" })).toBeVisible();
  const nickname = header.getByRole("button", { name: "Zmień pseudonim" });
  await expect(nickname).toBeVisible();
  expect((await nickname.innerText()).trim().length).toBeGreaterThan(0);
  const bar = page.getByRole("region", { name: "Pokój", exact: true });
  await expect(bar.getByRole("button", { name: "Zasady" })).toBeVisible();
  const line = await bar.getByRole("button", { name: /^#\d{4,6}/ }).boundingBox();
  expect(line!.height).toBeLessThanOrEqual(48);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
