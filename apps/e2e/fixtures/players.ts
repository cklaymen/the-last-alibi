import { expect, test as base, type Browser, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { GamePage } from "../pages/GamePage.js";
import { JoinPage } from "../pages/JoinPage.js";
import { RoomPage } from "../pages/RoomPage.js";
import { WEB_URL } from "./urls.js";

export interface PlayerHandle {
  name: string;
  page: Page;
  context: BrowserContext;
  room: RoomPage;
  game: GamePage;
}

export interface Table {
  code: string;
  players: PlayerHandle[];
  /** The host starts and everyone sees the board. */
  start: () => Promise<void>;
}

/** Default seats: the host plays red, so the host moves first. */
const CHARACTERS = ["Ms. Red", "Col. Yellow", "Mrs. White", "Mr. Green", "Mrs. Blue", "Prof. Purple"];
const NAMES = ["Ada", "Bob", "Cyd", "Dan", "Eve", "Fay"];

type Fixtures = {
  /**
   * Creates a room with N players (separate browser contexts) in the game setup: each joins
   * (as a spectator) and becomes a player by picking a character; every room bar is expanded.
   */
  table: (n: number) => Promise<Table>;
  /** A fresh browser context with the project's device settings (closed after the test). */
  newPage: () => Promise<{ page: Page; context: BrowserContext; join: JoinPage; room: RoomPage; game: GamePage }>;
};

async function contextFor(browser: Browser, testInfo: TestInfo): Promise<BrowserContext> {
  const u = testInfo.project.use;
  return browser.newContext({
    ...(u.viewport ? { viewport: u.viewport } : {}),
    ...(u.userAgent ? { userAgent: u.userAgent } : {}),
    ...(u.deviceScaleFactor ? { deviceScaleFactor: u.deviceScaleFactor } : {}),
    isMobile: u.isMobile ?? false,
    hasTouch: u.hasTouch ?? false,
    baseURL: u.baseURL ?? WEB_URL,
    locale: "en-US",
  });
}

export const test = base.extend<Fixtures>({
  newPage: async ({ browser }, use, testInfo) => {
    const contexts: BrowserContext[] = [];
    await use(async () => {
      const context = await contextFor(browser, testInfo);
      contexts.push(context);
      const page = await context.newPage();
      return { page, context, join: new JoinPage(page), room: new RoomPage(page), game: new GamePage(page) };
    });
    for (const c of contexts) await c.close();
  },
  table: async ({ newPage }, use) => {
    await use(async (n) => {
      const players: PlayerHandle[] = [];
      let code = "";
      for (let i = 0; i < n; i++) {
        const { page, context, join, room, game } = await newPage();
        const name = NAMES[i]!;
        if (i === 0) code = await join.createRoom(name);
        else await join.joinRoom(name, code);
        await game.chooseCharacter(CHARACTERS[i]!);
        await room.expand();
        players.push({ name, page, context, room, game });
      }
      return {
        code,
        players,
        start: async () => {
          const host = players[0]!;
          await expect(host.game.startButton()).toBeEnabled();
          await host.game.startButton().click();
          for (const p of players) await p.game.expectInGame();
        },
      };
    });
  },
});

export { expect };
