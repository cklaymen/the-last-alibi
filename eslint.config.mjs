// @ts-check
// Architecture lint: layer direction and feature boundaries (docs/technical/architecture.md §2).
// Run with `pnpm lint`. Only architectural rules live here; style/quality rules are out of scope.
import boundaries from "eslint-plugin-boundaries";
import tseslint from "typescript-eslint";

/**
 * Element descriptors. Order matters: the first matching descriptor wins, so the
 * specific folders come before the package-wide catch-alls. Workspace imports such as
 * `@mystery-game/game` resolve to `games/alibi/game/dist`, which the catch-alls cover.
 */
const elements = [
  // packages/ui – shared UI of the platform and its games (consumed from source)
  { type: "ui", pattern: "packages/ui" },
  // packages/game-sdk – platform ↔ game contract (ADR-22); packages/game-dev-host – standalone game page (ADR-24)
  { type: "game-sdk", pattern: "packages/game-sdk" },
  { type: "game-dev-host", pattern: "packages/game-dev-host" },
  // packages/platform-contracts – platform HTTP/socket schemas, errors, game catalog
  { type: "platform-contracts", pattern: "packages/platform-contracts" },
  // apps/platform-api – NestJS (rooms, members, presence, public list, game sessions)
  { type: "platform-api-shared", pattern: "apps/platform-api/src/shared" },
  { type: "platform-api-module", pattern: "apps/platform-api/src/modules/*", capture: ["module"] },
  { type: "platform-api", pattern: "apps/platform-api" },
  // apps/platform-web – React shell, Module Federation host (ADR-23)
  { type: "platform-web-shared", pattern: "apps/platform-web/src/shared" },
  { type: "platform-web-feature", pattern: "apps/platform-web/src/features/*", capture: ["feature"] },
  { type: "platform-web-app", pattern: "apps/platform-web/src/app" },
  { type: "platform-web", pattern: "apps/platform-web" },
  // games/alibi/game – pure domain
  { type: "game-shared", pattern: "games/alibi/game/src/shared" },
  { type: "game-module", pattern: "games/alibi/game/src/*", capture: ["module"] },
  { type: "game", pattern: "games/alibi/game" },
  // games/alibi/contracts
  { type: "contracts", pattern: "games/alibi/contracts" },
  // games/alibi/api – NestJS
  { type: "api-shared", pattern: "games/alibi/api/src/shared" },
  { type: "api-module", pattern: "games/alibi/api/src/modules/*", capture: ["module"] },
  { type: "api", pattern: "games/alibi/api" },
  // games/alibi/web – React
  { type: "web-shared", pattern: "games/alibi/web/src/shared" },
  { type: "web-feature", pattern: "games/alibi/web/src/features/*", capture: ["feature"] },
  { type: "web-app", pattern: "games/alibi/web/src/app" },
  { type: "web", pattern: "games/alibi/web" },
  // games/alibi/e2e – standalone game Playwright suite
  { type: "game-e2e", pattern: "games/alibi/e2e" },
  // apps/e2e – Playwright
  { type: "e2e", pattern: "apps/e2e" },
];

const files = [
  {
    category: "test",
    pattern: ["**/*.test.ts", "**/*.test.tsx", "**/test/**", "**/testFixtures.ts"],
  },
];

/** Shorthands for selectors. */
const el = (/** @type {string} */ type) => ({ to: { element: { type } } });
/** Public API of an element: its `index.ts` (or `index.tsx`). */
const entry = (/** @type {string} */ type) => ({
  to: { element: { type, fileInternalPath: "index.{ts,tsx}" } },
});

const policies = [
  // ── packages/ui ───────────────────────────────────────────────────────────
  { from: { element: { type: "ui" } }, allow: [el("ui")] },
  { from: { element: { type: "game-sdk" } }, allow: [el("game-sdk")] },
  { from: { element: { type: "game-dev-host" } }, allow: [el("game-dev-host"), el("game-sdk")] },

  // ── platform (never imports games/*) ─────────────────────────────────────
  { from: { element: { type: "platform-contracts" } }, allow: [el("platform-contracts")] },
  { from: { element: { type: "platform-api-shared" } }, allow: [el("platform-api-shared"), el("platform-contracts")] },
  {
    from: { element: { type: "platform-api-module" } },
    allow: [el("platform-api-shared"), el("platform-contracts"), el("game-sdk"), entry("platform-api-module")],
  },
  {
    from: { element: { type: "platform-api" } },
    allow: [el("platform-api"), el("platform-api-shared"), el("platform-api-module"), el("platform-contracts"), el("game-sdk")],
  },

  { from: { element: { type: "platform-web-shared" } }, allow: [el("platform-web-shared"), el("ui"), el("platform-contracts")] },
  {
    from: { element: { type: "platform-web-feature" } },
    allow: [el("platform-web-shared"), el("ui"), el("platform-contracts"), el("game-sdk"), entry("platform-web-feature")],
  },
  {
    // Tests may reach into other features (fixtures, i18n dictionaries) and the web test helpers.
    from: { element: { type: "platform-web-feature" }, file: { categories: "test" } },
    allow: [el("platform-web-feature"), el("platform-web")],
  },
  {
    from: { element: { type: "platform-web-app" } },
    allow: [el("platform-web-app"), el("platform-web-shared"), el("ui"), el("platform-contracts"), entry("platform-web-feature")],
  },
  {
    from: { element: { type: "platform-web-app" }, file: { categories: "test" } },
    allow: [el("platform-web-feature"), el("platform-web")],
  },
  {
    // src/main.tsx, vite config and test helpers.
    from: { element: { type: "platform-web" } },
    allow: [el("platform-web"), el("platform-web-app"), el("platform-web-shared"), el("platform-web-feature"), el("ui"), el("platform-contracts"), el("game-sdk")],
  },

  // ── games/alibi/game ────────────────────────────────────────────────────────
  { from: { element: { type: "game-shared" } }, allow: [el("game-shared")] },
  {
    from: { element: { type: "game-module" } },
    allow: [
      el("game-shared"),
      entry("game-module"),
      // The board module exposes its static layout file as its public API.
      { to: { element: { type: "game-module", captured: { module: "board" }, fileInternalPath: "layout.ts" } } },
    ],
  },
  { from: { element: { type: "game" } }, allow: [el("game"), el("game-shared"), el("game-module")] },

  // ── games/alibi/contracts (may import identifiers from game) ─────────────────
  { from: { element: { type: "contracts" } }, allow: [el("contracts"), el("game")] },

  // ── games/alibi/api ──────────────────────────────────────────────────────────────
  { from: { element: { type: "api-shared" } }, allow: [el("api-shared"), el("contracts"), el("game"), el("game-sdk")] },
  {
    from: { element: { type: "api-module" } },
    allow: [el("api-shared"), el("contracts"), el("game"), el("game-sdk"), entry("api-module")],
  },
  {
    from: { element: { type: "api" } },
    allow: [el("api"), el("api-shared"), el("api-module"), el("contracts"), el("game"), el("game-sdk")],
  },

  // ── games/alibi/web ──────────────────────────────────────────────────────────────
  // web-shared may use game-sdk: shared/host is the shell ↔ game event channel of `ctx` (ADR-25).
  { from: { element: { type: "web-shared" } }, allow: [el("web-shared"), el("ui"), el("contracts"), el("game"), el("game-sdk")] },
  {
    from: { element: { type: "web-feature" } },
    allow: [el("web-shared"), el("ui"), el("contracts"), el("game"), entry("web-feature")],
  },
  {
    // Tests may reach into other features (fixtures, i18n dictionaries) and the web test helpers.
    from: { element: { type: "web-feature" }, file: { categories: "test" } },
    allow: [el("web-feature"), el("web")],
  },
  {
    from: { element: { type: "web-app" } },
    allow: [el("web-app"), el("web-shared"), el("ui"), el("contracts"), el("game"), el("game-sdk"), el("web"), entry("web-feature")],
  },
  {
    from: { element: { type: "web-app" }, file: { categories: "test" } },
    allow: [el("web-feature")],
  },
  {
    // src/main.tsx (standalone, dev host) and src/mount.tsx (MF remote entry, ADR-22/23).
    from: { element: { type: "web" } },
    allow: [el("web"), el("web-app"), el("web-shared"), el("ui"), el("web-feature"), el("contracts"), el("game"), el("game-sdk"), el("game-dev-host")],
  },

  // ── apps/e2e (black box: talks to the apps, shares only contracts) ────────
  { from: { element: { type: "e2e" } }, allow: [el("e2e"), el("platform-contracts"), el("game-sdk"), el("contracts")] },
  { from: { element: { type: "game-e2e" } }, allow: [el("game-e2e"), el("contracts"), el("game-sdk")] },
];

/**
 * The web may import only static data from the domain (ids, board layout, option
 * lists) – never rule functions. Type imports are always allowed.
 */
const webAllowedGameValues = [
  "characterIds",
  "weaponIds",
  "roomIds",
  "ROWS",
  "COLS",
  "ROOM_RECTS",
  "CENTER_RECT",
  "DOORS",
  "SECRET_PASSAGES",
  "SEAT_ORDER",
  "START_POSITIONS",
  "CELLS",
  "MAX_ROOM_CARDS",
  "turnTimeLimits",
  "disproveTimeLimits",
  "DEFAULT_ROOM_SETTINGS",
];

export default tseslint.config(
  {
    ignores: [".claude/**", "**/dist/**", "**/node_modules/**", "**/coverage/**", "**/.turbo/**", "**/playwright-report/**", "**/test-results/**"],
  },
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    languageOptions: { parser: tseslint.parser },
    plugins: { boundaries },
    settings: {
      "boundaries/elements": elements,
      "boundaries/files": files,
      "boundaries/legacy-templates": false,
      "import/resolver": {
        typescript: {
          project: ["apps/*/tsconfig.json", "packages/*/tsconfig.json", "games/*/*/tsconfig.json"],
          alwaysTryTypes: true,
          noWarnOnMultipleProjects: true,
        },
      },
    },
    rules: {
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          policies,
          message:
            "Architecture boundary violated (see docs/technical/architecture.md §2): import another feature/module only through its index.ts and respect the layer direction.",
        },
      ],
    },
  },
  {
    files: ["games/alibi/web/src/**/*.{ts,tsx}"],
    plugins: { "@typescript-eslint": tseslint.plugin },
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@mystery-game/game",
              allowImportNames: webAllowedGameValues,
              allowTypeImports: true,
              message:
                "The web may import only static data from @mystery-game/game (ids, board layout, option lists). Rules run on the server; use me.availableActions / me.reachable.",
            },
          ],
        },
      ],
    },
  },
);
