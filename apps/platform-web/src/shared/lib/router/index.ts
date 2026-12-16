import { useMemo, useSyncExternalStore } from "react";
import { gameIds, type GameId } from "@party-games/platform-contracts";

/**
 * Tiny History-API router: `/`, `/room/<code>` (game picker) and `/games/<game>/<code>` (the game).
 * `navigate()` notifies subscribers; `popstate` (back/forward) does too.
 */
export type Route =
  | { name: "home" }
  | { name: "room"; code: string }
  | { name: "game"; game: GameId; code: string };

const ROOM_PATH = /^\/room\/(\d{4,6})\/?$/;
const GAME_PATH = /^\/games\/([a-z0-9-]+)\/(\d{4,6})\/?$/;

const isGameId = (value: string): value is GameId => (gameIds as readonly string[]).includes(value);

export function parseRoute(pathname: string): Route {
  const room = ROOM_PATH.exec(pathname);
  if (room) return { name: "room", code: room[1]! };
  const game = GAME_PATH.exec(pathname);
  if (game && isGameId(game[1]!)) return { name: "game", game: game[1], code: game[2]! };
  return { name: "home" };
}

/** Room code of a room or game route; null at home. */
export const routeCode = (route: Route): string | null => (route.name === "home" ? null : route.code);

export const homePath = "/";
export const roomPath = (code: string) => `/room/${encodeURIComponent(code)}`;
export const gamePath = (game: GameId, code: string) => `/games/${game}/${encodeURIComponent(code)}`;
/** Where a room belongs: the game picker without a game, otherwise the game. */
export const roomStatePath = (code: string, game: GameId | null) =>
  game ? gamePath(game, code) : roomPath(code);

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
