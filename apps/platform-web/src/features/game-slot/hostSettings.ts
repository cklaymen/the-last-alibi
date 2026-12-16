import type { HostSettings, Observable } from "@party-games/game-sdk";

/** A settable Observable<HostSettings> handed to the game in `ctx.settings`. */
export function createSettingsStore(initial: HostSettings) {
  let value = initial;
  const listeners = new Set<(value: HostSettings) => void>();
  const store: Observable<HostSettings> & { set: (next: HostSettings) => void } = {
    get: () => value,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    set: (next) => {
      if (next.locale === value.locale) return;
      value = next;
      listeners.forEach((fn) => fn(value));
    },
  };
  return store;
}
