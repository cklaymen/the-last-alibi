import type { Observable } from "@party-games/game-sdk";

/**
 * A settable Observable handed to the game (`ctx.settings`, `ctx.session`); `set` notifies only
 * when `same` says the value changed.
 */
export function createStore<T>(initial: T, same: (a: T, b: T) => boolean) {
  let value = initial;
  const listeners = new Set<(value: T) => void>();
  const store: Observable<T> & { set: (next: T) => void } = {
    get: () => value,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    set: (next) => {
      if (same(next, value)) return;
      value = next;
      listeners.forEach((fn) => fn(value));
    },
  };
  return store;
}
