import { defineConfig, devices } from "@playwright/test";
import {
  ALIBI_API_PORT,
  ALIBI_API_URL,
  ALIBI_WEB_PORT,
  ALIBI_WEB_URL,
  PLATFORM_API_PORT,
  PLATFORM_API_URL,
  WEB_PORT,
  WEB_URL,
} from "./fixtures/urls.js";

/** Platform e2e: the shell with the real alibi game loaded through Module Federation. */
export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "mobile-chromium",
      use: { ...devices["iPhone 13"], browserName: "chromium" },
    },
    {
      name: "desktop-chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
  webServer: [
    {
      command: "pnpm --filter @party-games/platform-api dev",
      env: {
        PORT: String(PLATFORM_API_PORT),
        ENABLE_TEST_API: "1",
        PRESENCE_GRACE_MS: "5000",
        GAME_API_URL_ALIBI: ALIBI_API_URL,
        WEB_ORIGIN: WEB_URL,
      },
      url: `${PLATFORM_API_URL}/api/health`,
      reuseExistingServer: false,
    },
    {
      command: "pnpm --filter @mystery-game/api dev",
      env: { PORT: String(ALIBI_API_PORT), ENABLE_TEST_API: "1" },
      url: `${ALIBI_API_URL}/games/alibi/api/health`,
      reuseExistingServer: false,
    },
    {
      command: `pnpm --filter @mystery-game/web exec vite --host 127.0.0.1 --port ${ALIBI_WEB_PORT} --strictPort`,
      env: { ALIBI_API_URL },
      port: ALIBI_WEB_PORT,
      reuseExistingServer: false,
    },
    {
      command: `pnpm --filter @party-games/platform-web exec vite --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      env: { PLATFORM_API_URL, ALIBI_API_URL, ALIBI_WEB_URL },
      port: WEB_PORT,
      reuseExistingServer: false,
    },
  ],
});
