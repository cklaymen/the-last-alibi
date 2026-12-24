import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { federation } from "@module-federation/vite";

/** alibi-api for the dev proxy (the game calls its API on the page's origin). */
const apiTarget = process.env.ALIBI_API_URL ?? "http://localhost:3000";

/**
 * Module Federation remote `alibi` exposing only `./mount` (ADR-23) and a standalone page
 * (`index.html` → dev host, ADR-24). Served under `/games/alibi/` in production (nginx).
 */
export default defineConfig({
  base: "/games/alibi/",
  plugins: [
    react(),
    tailwindcss(),
    federation({
      name: "alibi",
      filename: "remoteEntry.js",
      exposes: { "./mount": "./src/mount.tsx" },
      shared: {
        react: { singleton: true },
        "react-dom": { singleton: true },
      },
      dts: false,
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      "/games/alibi/api": apiTarget,
      "/games/alibi/socket.io": { target: apiTarget, ws: true },
    },
  },
  build: { target: "esnext" },
});
