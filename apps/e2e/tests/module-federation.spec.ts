import { expect, test } from "../fixtures/players.js";

// Review Focus 4: one React instance for shell and game; the game's CSS does not restyle the shell.

test("the game loads into the shell with a single React and without restyling the shell", async ({ newPage }) => {
  const ada = await newPage();
  const errors: string[] = [];
  ada.page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  ada.page.on("pageerror", (error) => errors.push(error.message));

  const header = ada.page.locator("header").first();
  const styleOf = () =>
    header.evaluate((el) => {
      const s = getComputedStyle(el);
      const title = getComputedStyle(el.querySelector("a svg text")!);
      return [s.backgroundColor, s.borderBottomColor, s.paddingLeft, title.fontSize, title.fontFamily, title.color].join("|");
    });

  await ada.join.open();
  const before = await styleOf();
  await ada.join.createRoom("Ada");
  await expect(ada.game.character("Ms. Red")).toBeVisible();
  await ada.game.chooseCharacter("Ms. Red"); // the game's hooks work (same React as the shell)
  expect(await styleOf()).toBe(before);
  expect(errors.filter((e) => /invalid hook call|more than one copy of react/i.test(e))).toEqual([]);
});
