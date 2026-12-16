import { expect, test as base, type Browser, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { GamePage } from "../pages/GamePage.js";
import { LobbyPage } from "../pages/LobbyPage.js";
import { createSession, sessionEvent } from "./api.js";
import { GAME_PATH, WEB_URL } from "./urls.js";

export interface PlayerHandle {
  name: string;
  page: Page;
  context: BrowserContext;
  lobby: LobbyPage;
  game: GamePage;
}

export interface Table {
  /** Session id (= room code on the platform); scenarios use it. */
  code: string;
  players: PlayerHandle[];
  spectators: PlayerHandle[];
  /** Host starts the game and waits until every player sees the board. */
  start: () => Promise<void>;
}

/** Default seats: the host plays red, so the host moves first. */
const CHARACTERS = ["Ms. Red", "Col. Yellow", "Mrs. White", "Mr. Green", "Mrs. Blue", "Prof. Purple"];
const NAMES = ["Ada", "Bob", "Cyd", "Dan", "Eve", "Fay"];

type Fixtures = {
  /**
   * Creates a test session with N players (renamed Ada, Bob, …; Ada is the host) and optional
   * spectators, opens the standalone game page with each member's token in its own browser
   * context and lets every player choose a character.
   */
  table: (n: number, opts?: { characters?: string[]; spectators?: number }) => Promise<Table>;
};

async function openMember(browser: Browser, testInfo: TestInfo, token: string, contexts: BrowserContext[]) {
  const u = testInfo.project.use;
  const context = await browser.newContext({
    ...(u.viewport ? { viewport: u.viewport } : {}),
    ...(u.userAgent ? { userAgent: u.userAgent } : {}),
    ...(u.deviceScaleFactor ? { deviceScaleFactor: u.deviceScaleFactor } : {}),
    isMobile: u.isMobile ?? false,
    hasTouch: u.hasTouch ?? false,
    baseURL: u.baseURL ?? WEB_URL,
    locale: "en-US",
  });
  contexts.push(context);
  const page = await context.newPage();
  await page.goto(`${GAME_PATH}?token=${encodeURIComponent(token)}`);
  return { page, context, lobby: new LobbyPage(page), game: new GamePage(page) };
}

export const test = base.extend<Fixtures>({
  table: async ({ browser, request }, use, testInfo) => {
    const contexts: BrowserContext[] = [];
    await use(async (n, opts) => {
      const characters = opts?.characters ?? CHARACTERS;
      const { sessionId, tokens } = await createSession(request, n, opts?.spectators ?? 0);
      const playerTokens = tokens.filter((m) => m.role === "player");
      // The platform owns nicknames; rename through its session event so specs read naturally.
      for (const [i, m] of playerTokens.entries())
        await sessionEvent(request, sessionId, { type: "player.renamed", playerId: m.id, nick: NAMES[i]! });

      const players: PlayerHandle[] = [];
      for (const [i, m] of playerTokens.entries()) {
        const member = await openMember(browser, testInfo, m.token, contexts);
        players.push({ name: NAMES[i]!, ...member });
      }
      const spectators: PlayerHandle[] = [];
      for (const m of tokens.filter((t) => t.role === "spectator"))
        spectators.push({ name: m.nick, ...(await openMember(browser, testInfo, m.token, contexts)) });

      for (let i = 0; i < n; i++) await players[i]!.lobby.chooseCharacter(characters[i]!);
      return {
        code: sessionId,
        players,
        spectators,
        start: async () => {
          const host = players[0]!;
          await expect(host.lobby.startButton()).toBeEnabled();
          await host.lobby.startButton().click();
          for (const p of players) await p.game.expectInGame();
        },
      };
    });
    for (const c of contexts) await c.close();
  },
});

export { expect };
