import type { APIRequestContext } from "@playwright/test";
import { applyScenario, ENVELOPE, HANDS_2, room } from "../fixtures/api.js";
import { expect, test, type Table } from "../fixtures/players.js";
import { JoinPage } from "../pages/JoinPage.js";
import { WEB_URL } from "../fixtures/urls.js";

// A whole game per test (start, suggestion, disproof, accusation) plus checks.
test.describe.configure({ timeout: 60_000 });

/** Ada suggests in the Hall, Bob shows the Hall, then Ada accuses correctly. */
async function playToTheEnd(t: Table, request: APIRequestContext) {
  await t.start();
  const [ada, bob] = t.players;
  await applyScenario(request, t.code, {
    envelope: ENVELOPE,
    hands: HANDS_2,
    pawns: { red: room("hall") },
    summonedTo: { Ada: "hall" },
    activePlayer: "Ada",
  });
  await ada!.game.suggest("Prof. Purple", "Wrench");
  await bob!.page.getByRole("region", { name: "Show a card" }).getByRole("button", { name: "Hall" }).click();
  await expect(ada!.game.actions().getByText("Bob showed you a card:")).toBeVisible();
  await ada!.game.accuse("Prof. Purple", "Wrench", "Study");
}

test("end screen shows the result and New game only to the host", async ({ table, request }) => {
  const t = await table(2);
  await playToTheEnd(t, request);
  const [ada, bob] = t.players;

  await expect(ada!.game.actions().getByRole("heading", { name: "You win!" })).toBeVisible();
  await expect(ada!.game.board()).toBeVisible();
  await expect(ada!.game.action("New game")).toBeVisible();
  const bobActions = bob!.game.actions();
  await expect(bobActions.getByRole("heading", { name: "Ada wins!" })).toBeVisible();
  const envelope = bobActions.getByRole("region", { name: "Envelope" });
  for (const card of ["Prof. Purple", "Wrench", "Study"]) await expect(envelope.getByText(card)).toBeVisible();
  await expect(bobActions.getByText("Waiting for the host to start a new game")).toBeVisible();
  await expect(bob!.game.action("New game")).toHaveCount(0);
  await expect(bob!.game.action("Review game")).toBeVisible();

  // the end screen survives a reload
  await bob!.page.reload();
  await expect(bob!.game.actions().getByRole("heading", { name: "Ada wins!" })).toBeVisible();
});

test("replay steps through the game and reveals the shown card", async ({ table, request }) => {
  const t = await table(2);
  await playToTheEnd(t, request);
  const bob = t.players[1]!;

  await bob.game.action("Review game").click();
  const nav = bob.game.replayNav();
  await expect(nav.getByText(/^Step 0 of \d+$/)).toBeVisible();
  await expect(nav.getByRole("button", { name: "Previous step" })).toBeDisabled();
  await expect(bob.game.section("Cards")).toHaveCount(0);

  await nav.getByRole("button", { name: "Last step" }).click();
  const shown = bob.game.logEntry("Bob showed a card to Ada.");
  await expect(shown.getByText("Hall", { exact: true })).toBeVisible();
  await expect(bob.game.pawn("Prof. Purple")).toHaveAccessibleName("Prof. Purple – Hall");

  await shown.getByRole("button").click();
  await expect(shown.getByRole("button")).toHaveAttribute("aria-current", "step");
  const stepText = await nav.getByRole("status").textContent();
  await bob.page.keyboard.press("ArrowLeft");
  await expect(nav.getByRole("status")).not.toHaveText(stepText ?? "");
  await expect(shown.getByRole("button")).not.toHaveAttribute("aria-current", "step");

  await nav.getByRole("button", { name: "First step" }).click();
  await expect(bob.game.pawn("Prof. Purple")).not.toHaveAccessibleName("Prof. Purple – Hall");

  await nav.getByRole("button", { name: "Exit review" }).click();
  await expect(bob.game.actions().getByRole("heading", { name: "Ada wins!" })).toBeVisible();
});

test("Player's knowledge marks a card shown to that player only from that step on", async ({ table, request }) => {
  const t = await table(2);
  await playToTheEnd(t, request);
  const bob = t.players[1]!;

  await bob.game.action("Review game").click();
  const knowledge = bob.page.getByLabel("Player's knowledge");
  await expect(knowledge.locator("option:checked")).toHaveText("Bob");
  await expect(bob.game.revealedCard("Hall")).toContainText("Bob");
  await expect(bob.game.revealedCard("Wrench")).toContainText("Envelope");
  await expect(bob.game.revealedCard("Hall")).toContainText("known");

  await knowledge.selectOption({ label: "Ada" });
  await expect(bob.game.revealedCard("Hall")).not.toContainText("known");
  await expect(bob.game.revealedCard("Kitchen")).toContainText("known");

  const shown = bob.game.logEntry("Bob showed a card to Ada.");
  await expect(shown).toHaveAttribute("data-highlight", "true");
  await shown.getByRole("button").click();
  await expect(bob.game.revealedCard("Hall")).toContainText("known");
  await bob.page.keyboard.press("ArrowLeft");
  await expect(bob.game.revealedCard("Hall")).not.toContainText("known");

  await knowledge.selectOption({ label: "Bob" });
  await bob.game.replayNav().getByRole("button", { name: "Last step" }).click();
  await expect(bob.game.revealedCard("Kitchen")).not.toContainText("known");
});

test("New game returns to the lobby where characters can be changed and a new player can join", async ({
  table,
  request,
  browser,
}) => {
  const t = await table(2);
  await playToTheEnd(t, request);
  const [ada, bob] = t.players;

  await ada!.game.action("New game").click();
  for (const p of [ada!, bob!])
    await expect(p.page.getByRole("region", { name: "Last game" }).getByRole("heading", { name: /wins?!/ })).toBeVisible();
  await bob!.lobby.chooseCharacter("Mr. Green");

  const ctx = await browser.newContext({ locale: "en-US", baseURL: WEB_URL });
  const page = await ctx.newPage();
  await new JoinPage(page).joinRoom("Dan", t.code);
  await expect(ada!.lobby.players().getByText("Dan")).toBeVisible();
  await ctx.close();
});

test("Review game is available from the lobby until the next start", async ({ table, request }) => {
  const t = await table(2);
  await playToTheEnd(t, request);
  const [ada, bob] = t.players;
  await ada!.game.action("New game").click();

  const last = bob!.page.getByRole("region", { name: "Last game" });
  await last.getByRole("button", { name: "Review game" }).click();
  await expect(bob!.game.replayNav()).toBeVisible();
  await expect(bob!.game.revealedCard("Hall")).toContainText("Bob");
  await bob!.game.replayNav().getByRole("button", { name: "Exit review" }).click();
  await expect(last).toBeVisible();

  await t.start();
  await expect(bob!.page.getByRole("button", { name: "Review game" })).toHaveCount(0);
});
