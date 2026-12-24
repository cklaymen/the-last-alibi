import { applyScenario, ENVELOPE, HANDS_3 } from "../fixtures/api.js";
import { expect, test } from "../fixtures/players.js";

test("create room → everyone joins as a spectator and picks a character → start → move; a late joiner watches", async ({ newPage, request }) => {
  const ada = await newPage();
  const code = await ada.join.createRoom("Ada");
  await expect(ada.room.bar()).toContainText(`#${code}`);
  await ada.game.chooseCharacter("Ms. Red");

  // The invite link is the room's only address, also with a game selected.
  const bob = await newPage();
  await bob.join.joinByLink("Bob", code);
  await expect(bob.page).toHaveURL(new RegExp(`/room/${code}$`));
  await expect(bob.game.character("Ms. Red")).toBeDisabled();
  await bob.game.chooseCharacter("Col. Yellow");
  await expect(ada.game.players().getByText("Bob")).toBeVisible();

  const cyd = await newPage();
  await cyd.join.joinByLink("Cyd", code);
  await cyd.game.chooseCharacter("Mrs. White");
  await ada.game.startButton().click();
  for (const p of [ada, bob, cyd]) await p.game.expectInGame();
  await applyScenario(request, code, { envelope: ENVELOPE, hands: HANDS_3, dice: [[3, 4]] });

  await ada.game.action("Roll dice").click();
  await expect(ada.game.log().getByText(/Ada rolled 7/)).toBeVisible();

  // Joining during play: a spectator.
  const zed = await newPage();
  await zed.join.joinByLink("Zed", code);
  await expect(zed.game.spectatorBanner()).toBeVisible();
  await ada.room.showSpectators();
  await expect(ada.room.members().getByText("Spectators (1)")).toBeVisible();
});

test("'Change game' returns everyone to the picker; choosing the game again adds the players back", async ({ table }) => {
  const t = await table(2);
  const [ada, bob] = t.players;
  await expect(bob!.room.bar().getByRole("button", { name: "Change game" })).toHaveCount(0);

  await ada!.room.changeGame();
  for (const p of [ada!, bob!]) {
    await expect(p.page).toHaveURL(new RegExp(`/room/${t.code}$`));
    await expect(p.room.gameCard()).toBeVisible();
    await expect(p.room.toggle()).toHaveAttribute("aria-expanded", "true");
    await expect(p.game.character("Ms. Red")).toHaveCount(0);
  }
  await expect(bob!.room.gameCard()).toBeDisabled();
  await expect(bob!.page.getByText("Waiting for the host to choose a game.")).toBeVisible();

  await ada!.room.gameCard().click();
  for (const p of [ada!, bob!]) {
    await expect(p.page).toHaveURL(new RegExp(`/room/${t.code}$`));
    await expect(p.room.toggle()).toHaveAttribute("aria-expanded", "true");
    await expect(p.game.players().getByText("Bob")).toBeVisible();
  }
});
