import { defineConfig, devices } from "@playwright/test";
import { API_PORT, WEB_PORT, WEB_URL } from "./fixtures/urls.js";

/** Game e2e: alibi-api + alibi-web (standalone dev host) only, without platform processes (ADR-24). */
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
      command: "pnpm --filter @mystery-game/api dev",
      env: { PORT: String(API_PORT), ENABLE_TEST_API: "1" },
      url: `http://127.0.0.1:${API_PORT}/games/alibi/api/health`,
      reuseExistingServer: false,
    },
    {
      command: `pnpm --filter @mystery-game/web exec vite --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      env: { ALIBI_API_URL: `http://127.0.0.1:${API_PORT}` },
      port: WEB_PORT,
      reuseExistingServer: false,
    },
  ],
});
