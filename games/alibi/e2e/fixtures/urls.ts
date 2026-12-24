/**
 * Standalone game e2e servers (alibi-api + alibi-web, no platform). Ports differ from the
 * platform suite (apps/e2e) and are overridable so several checkouts can run in parallel.
 */
export const API_PORT = Number(process.env.E2E_ALIBI_API_PORT ?? 3110);
export const WEB_PORT = Number(process.env.E2E_ALIBI_WEB_PORT ?? 5184);
export const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;
/** alibi-api HTTP base (called directly from the tests, not through the web proxy). */
export const API_URL = `http://127.0.0.1:${API_PORT}/games/alibi/api`;
/** The standalone page (dev host) of the alibi web. */
export const GAME_PATH = "/games/alibi/";
