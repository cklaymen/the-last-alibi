import { JoinPage } from "../pages/JoinPage.js";
import { expect, test } from "../fixtures/players.js";

test("the room bar lists members with role and host; only the host sees remove buttons", async ({ table }) => {
  const t = await table(2);
  const [ada, bob] = t.players;
  await expect(ada!.room.bar()).toContainText(`Room ${t.code}`);
  await expect(ada!.room.members()).toContainText("Players (2/6)");
  await expect(ada!.room.member("Ada")).toContainText("host");
  await expect(bob!.room.member("Bob")).toContainText("(you)");
  await expect(ada!.room.members().getByRole("button", { name: "Remove Bob" })).toBeVisible();
  await expect(bob!.room.members().getByRole("button", { name: /^Remove / })).toHaveCount(0);
  await expect(bob!.room.setting("Visibility")).toBeDisabled();
});

test("a nickname already used in the room is rejected", async ({ table, newPage }) => {
  const t = await table(1);
  const other = await newPage();
  await other.join.joinRoom("ada", t.code);
  await expect(other.page.getByRole("alert")).toContainText("already taken");
});

test("refreshing the page keeps the member and their character", async ({ table }) => {
  const t = await table(2);
  const bob = t.players[1]!;
  await bob.game.chooseCharacter("Col. Yellow");
  await bob.page.reload();
  await expect(bob.room.bar()).toContainText(`Room ${t.code}`);
  await expect(bob.game.character("Col. Yellow")).toHaveAttribute("aria-pressed", "true");
});

test("home screen shows version", async ({ page }) => {
  await new JoinPage(page).open();
  await expect(page.getByText(/^Version /)).toBeVisible();
});
