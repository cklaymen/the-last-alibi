/**
 * Platform e2e servers: platform-api, platform-web (MF host), alibi-api and alibi-web (remote).
 * Ports differ from the game suite and are overridable so several checkouts can run in parallel.
 */
export const PLATFORM_API_PORT = Number(process.env.E2E_PLATFORM_API_PORT ?? 3100);
export const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5174);
export const ALIBI_API_PORT = Number(process.env.E2E_ALIBI_API_PORT ?? 3120);
export const ALIBI_WEB_PORT = Number(process.env.E2E_ALIBI_WEB_PORT ?? 5194);
/** The shell; every request of the browser goes through its proxy (one origin, as with nginx). */
export const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;
export const PLATFORM_API_URL = `http://127.0.0.1:${PLATFORM_API_PORT}`;
export const ALIBI_API_URL = `http://127.0.0.1:${ALIBI_API_PORT}`;
export const ALIBI_WEB_URL = `http://127.0.0.1:${ALIBI_WEB_PORT}`;
