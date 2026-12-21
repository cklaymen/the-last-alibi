import { useMemo, useSyncExternalStore } from "react";
import { gameIds, type GameId } from "@party-games/platform-contracts";

/**
 * Tiny History-API router: `/`, `/room/<code>` (the room: game picker or the game) and
 * `/games/<game>` (create a room with that game). `navigate()` notifies subscribers;
 * `popstate` (back/forward) does too.
 */
export type Route = { name: "home" } | { name: "room"; code: string } | { name: "new-game"; game: GameId };

const ROOM_PATH = /^\/room\/(\d{4,6})\/?$/;
const GAME_PATH = /^\/games\/([a-z0-9-]+)$/;

const isGameId = (value: string): value is GameId => (gameIds as readonly string[]).includes(value);

export function parseRoute(pathname: string): Route {
  const room = ROOM_PATH.exec(pathname);
  if (room) return { name: "room", code: room[1]! };
  const game = GAME_PATH.exec(pathname);
  if (game && isGameId(game[1]!)) return { name: "new-game", game: game[1] };
  return { name: "home" };
}

/** Room code of a room route; null elsewhere. */
export const routeCode = (route: Route): string | null => (route.name === "room" ? route.code : null);

export const homePath = "/";
export const roomPath = (code: string) => `/room/${encodeURIComponent(code)}`;
export const newGamePath = (game: GameId) => `/games/${game}`;

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export function navigate(path: string, { replace = false }: { replace?: boolean } = {}): void {
  if (path === window.location.pathname) return;
  if (replace) window.history.replaceState(null, "", path);
  else window.history.pushState(null, "", path);
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("popstate", notify);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("popstate", notify);
  };
}

const getPathname = () => window.location.pathname;

/** The current route; re-renders on navigate() and back/forward. */
export function useRoute(): Route {
  const pathname = useSyncExternalStore(subscribe, getPathname);
  return useMemo(() => parseRoute(pathname), [pathname]);
}
