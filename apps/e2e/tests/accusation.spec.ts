import { applyScenario, cell, ENVELOPE, HANDS_2, HANDS_3, room } from "../fixtures/api.js";
import { expect, test } from "../fixtures/players.js";

test("a correct accusation ends the game: end screen, then New game returns to the room's lobby", async ({ table, request }) => {
  test.slow(); // a whole game, a reload and a new start
  const t = await table(2);
  await t.start();
  const [ada, bob] = t.players;
  await applyScenario(request, t.code, { envelope: ENVELOPE, hands: HANDS_2, pawns: { red: room("kitchen") } });
  await ada!.game.accuse("Prof. Purple", "Wrench", "Study");

  await expect(ada!.game.actions().getByRole("heading", { name: "You win!" })).toBeVisible();
  await expect(bob!.game.actions().getByRole("heading", { name: "Ada wins!" })).toBeVisible();
  const endEnvelope = bob!.game.actions().getByRole("region", { name: "Envelope" });
  await expect(endEnvelope.getByText("Prof. Purple")).toBeVisible();
  // a non-host keeps the end screen after a reload, too
  await bob!.page.reload();
  await expect(bob!.game.actions().getByRole("heading", { name: "Ada wins!" })).toBeVisible();

  await ada!.game.action("New game").click();
  const adaLast = ada!.page.getByRole("region", { name: "Last game" });
  const bobLast = bob!.page.getByRole("region", { name: "Last game" });
  await expect(adaLast.getByRole("heading", { name: "You win!" })).toBeVisible();
  await expect(bobLast.getByRole("heading", { name: "Ada wins!" })).toBeVisible();
  const envelope = bobLast.getByRole("region", { name: "Envelope" });
  await expect(envelope.getByText("Prof. Purple")).toBeVisible();
  await expect(envelope.getByText("Wrench")).toBeVisible();
  await expect(envelope.getByText("Study")).toBeVisible();
  for (const p of [ada!, bob!]) {
    await expect(p.page.getByText(`room: ${t.code}`)).toBeVisible();
    await expect(p.page).toHaveURL(new RegExp(`/room/${t.code}$`));
  }
  await expect(bob!.page.getByRole("button", { name: "Waiting for host" })).toBeVisible();

  await t.start();
});

test("a wrong accusation eliminates the player; the game continues", async ({ table, request }) => {
  const t = await table(3);
  await t.start();
  const [ada, bob, cyd] = t.players;
  await applyScenario(request, t.code, { envelope: ENVELOPE, hands: HANDS_3, pawns: { red: room("kitchen") } });
  await ada!.game.accuse("Ms. Red", "Rope", "Kitchen");

  await expect(ada!.page.getByText("You are out – you still have to show cards.")).toBeVisible();
  const envelope = ada!.page.getByRole("region", { name: "Envelope" });
  await expect(envelope.getByText("Prof. Purple")).toBeVisible();
  await expect(bob!.page.getByRole("region", { name: "Envelope" })).toHaveCount(0);
  await expect(cyd!.game.log().getByText(/Ada accuses Ms\. Red with the Rope in the Kitchen – wrong/)).toBeVisible();
  await expect(bob!.game.turnStatus()).toHaveText("Your turn");
  await expect(ada!.game.action("Roll dice")).toHaveCount(0);
});

test("in a two-player game a wrong accusation makes the other player win", async ({ table, request }) => {
  const t = await table(2);
  await t.start();
  const [ada, bob] = t.players;
  await applyScenario(request, t.code, { envelope: ENVELOPE, hands: HANDS_2, pawns: { red: room("kitchen") } });
  await ada!.game.accuse("Ms. Red", "Rope", "Kitchen");
  const bobEnd = bob!.game.actions();
  await expect(bobEnd.getByRole("heading", { name: "You win!" })).toBeVisible();
  await expect(bobEnd.getByText("Last detective standing.")).toBeVisible();
  await expect(ada!.game.actions().getByRole("heading", { name: "Bob wins!" })).toBeVisible();
});

test("Accuse button hidden on a corridor", async ({ table, request }) => {
  const t = await table(2);
  await t.start();
  const [ada] = t.players;
  await applyScenario(request, t.code, { envelope: ENVELOPE, hands: HANDS_2, pawns: { red: cell(24, 7) } });
  await expect(ada!.game.action("Roll dice")).toBeVisible();
  await expect(ada!.game.action("Accuse")).toHaveCount(0);

  await applyScenario(request, t.code, { pawns: { red: room("kitchen") }, activePlayer: "Ada" });
  await expect(ada!.game.action("Accuse")).toBeVisible();
});

test("named room: room is locked to the current room", async ({ table, request }) => {
  const t = await table(2);
  await t.start();
  const [ada] = t.players;
  await applyScenario(request, t.code, {
    envelope: ENVELOPE,
    hands: HANDS_2,
    pawns: { red: room("study") },
    settings: { accusationPlace: "named_room" },
  });
  await ada!.game.action("Accuse").click();
  const rooms = ada!.page
    .getByRole("dialog", { name: "Make an accusation" })
    .getByRole("radiogroup", { name: "Room" });
  const study = rooms.getByRole("radio", { name: "Study" });
  await expect(study).toBeChecked();
  await expect(study).toBeDisabled();
  await expect(rooms.getByRole("radio", { name: "Kitchen" })).toBeDisabled();

  await ada!.game.pick("Make an accusation", "Suspect", "Prof. Purple");
  await ada!.game.pick("Make an accusation", "Weapon", "Wrench");
  await ada!.page.getByRole("button", { name: "Confirm accusation" }).click();
  await expect(ada!.game.actions().getByRole("heading", { name: "You win!" })).toBeVisible();
});
