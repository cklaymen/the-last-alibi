import { expect, test } from "../fixtures/players.js";

test("a public room appears on another browser's home screen and can be joined", async ({ table, newPage }) => {
  const t = await table(1);
  const zed = await newPage();
  await zed.join.open();
  await zed.page.getByLabel("Your nickname").fill("Zed");

  await t.players[0]!.room.setting("Visibility").selectOption({ label: "Public" });
  const entry = zed.join.publicRoom(t.code);
  await expect(entry).toContainText("Ada's room");
  await expect(entry).toContainText("The Last Alibi");
  await expect(entry).toContainText("1/6 players");
  await entry.getByRole("button", { name: "Join Ada's room" }).click();
  await expect(zed.game.character("Col. Yellow")).toBeVisible();
  await t.players[0]!.room.showSpectators();
  await expect(t.players[0]!.room.member("Zed")).toBeVisible();
});

test("a private room is not listed and the list follows the setting live", async ({ table, newPage }) => {
  const t = await table(1);
  const zed = await newPage();
  await zed.join.open();
  await expect(zed.page.getByRole("region", { name: "Public rooms" })).toBeVisible();
  await expect(zed.join.publicRoom(t.code)).toHaveCount(0);

  const room = t.players[0]!.room;
  await room.setting("Visibility").selectOption({ label: "Public" });
  await expect(zed.join.publicRoom(t.code)).toBeVisible();
  await room.setting("Visibility").selectOption({ label: "Private" });
  await expect(zed.join.publicRoom(t.code)).toHaveCount(0);
});

test("joining a running public game from the list makes you a spectator", async ({ table, newPage }) => {
  const t = await table(2);
  await t.players[0]!.room.setting("Visibility").selectOption({ label: "Public" });
  await t.start();
  const zed = await newPage();
  await zed.join.open();
  await zed.page.getByLabel("Your nickname").fill("Zed");
  await zed.join.publicRoom(t.code).getByRole("button", { name: "Join Ada's room" }).click();
  await expect(zed.game.spectatorBanner()).toBeVisible();
});
