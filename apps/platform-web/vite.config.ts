import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { federation } from "@module-federation/vite";
import { GAMES } from "@party-games/platform-contracts";
import { formatBuildVersion } from "./src/app/version";

/** Dev proxy targets (one origin, like nginx in production – see the URL table in docs). */
const platformApi = process.env.PLATFORM_API_URL ?? "http://localhost:3001";
const alibiApi = process.env.ALIBI_API_URL ?? "http://localhost:3000";
const alibiWeb = process.env.ALIBI_WEB_URL ?? "http://localhost:5173";

/**
 * The shell is the Module Federation host (ADR-23): every catalog game is a remote that
 * exposes `./mount`. React is a shared singleton, so the game uses the shell's React.
 */
export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    tailwindcss(),
    federation({
      name: "platform",
      remotes: Object.fromEntries(
        Object.values(GAMES).map((game) => [
          game.id,
          { type: "module", name: game.id, entry: game.remote, entryGlobalName: game.id, shareScope: "default" },
        ]),
      ),
      shared: {
        react: { singleton: true },
        "react-dom": { singleton: true },
      },
      dts: false,
    }),
  ],
  server: {
    port: 5170,
    proxy: {
      "/api": platformApi,
      "/socket.io": { target: platformApi, ws: true },
      "/games/alibi/api": alibiApi,
      "/games/alibi/socket.io": { target: alibiApi, ws: true },
      // The game web (remoteEntry.js, modules, assets) – but not the shell route /games/alibi/<code>.
      "^/games/alibi/(?!\\d{4,6}/?(\\?|$))": { target: alibiWeb, ws: true },
    },
  },
  build: { target: "esnext" },
  define: {
    // Computed without git: `.git` is not available in the Docker build context.
    __APP_VERSION__: JSON.stringify(
      command === "serve" ? "dev" : formatBuildVersion(new Date(), process.env.GIT_SHA),
    ),
  },
}));
