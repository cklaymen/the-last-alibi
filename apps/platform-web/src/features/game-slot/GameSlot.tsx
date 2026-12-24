import { useEffect, useRef, useState } from "react";
import type { GameSlots, HostSession, GameToHostEvent, HostToGameEvent } from "@party-games/game-sdk";
import type { GameId } from "@party-games/platform-contracts";
import { ErrorMessage, useLocale, useT } from "@party-games/ui";
import { createStore } from "./store.js";
import { gameSlotMessages } from "./i18n.js";
import { loadMount } from "./remotes.js";

type Props = {
  game: GameId;
  token: string;
  me: HostSession["me"];
  basePath: string;
  /** The room bar's containers for the game's controls (ADR-27); read at mount. */
  slots: GameSlots;
  /** Handles a game → shell event (ADR-25); a returned event goes back to the game. */
  onEvent: (event: GameToHostEvent) => Promise<HostToGameEvent | null>;
};

/**
 * Mounts the game's remote `mount` with `ctx` once per game; a new token or role goes to
 * `ctx.session` (no remount). Unmounts when the slot goes away. The locale follows the shell.
 * Events (ADR-25): `ctx.emit` → `onEvent`, its answer → `ctx.events`.
 */
export function GameSlot({ game, token, me, basePath, slots, onEvent }: Props) {
  const t = useT(gameSlotMessages);
  const locale = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  const [settings] = useState(() => createStore({ locale }, (a, b) => a.locale === b.locale));
  const [session] = useState(() =>
    createStore(
      { token, me },
      (a, b) => a.token === b.token && a.me.id === b.me.id && a.me.nick === b.me.nick && a.me.role === b.me.role,
    ),
  );
  const [failed, setFailed] = useState(false);
  const [listeners] = useState(() => new Set<(event: HostToGameEvent) => void>());
  const ctxRef = useRef({ basePath, slots, onEvent });
  ctxRef.current = { basePath, slots, onEvent };

  useEffect(() => settings.set({ locale }), [settings, locale]);
  useEffect(() => session.set({ token, me }), [session, token, me]);

  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    // A fresh element per mount: the previous game root is unmounted after this commit.
    const el = document.createElement("div");
    el.className = "flex flex-1 flex-col";
    container.appendChild(el);
    let unmount: (() => void) | null = null;
    let active = true;
    loadMount[game]().then(
      (mount) => {
        if (!active) return;
        const { basePath: path, slots: gameSlots } = ctxRef.current;
        unmount = mount(el, {
          session,
          settings,
          basePath: path,
          slots: gameSlots,
          emit: (event) =>
            void ctxRef.current.onEvent(event).then((reply) => reply && listeners.forEach((fn) => fn(reply))),
          events: {
            subscribe(fn) {
              listeners.add(fn);
              return () => listeners.delete(fn);
            },
          },
        });
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
      // Unmounting another React root synchronously during this commit is not allowed.
      queueMicrotask(() => {
        unmount?.();
        el.remove();
      });
    };
  }, [game, session, settings, listeners]);

  return (
    <>
      {failed ? <ErrorMessage message={t("load_failed")} /> : null}
      <div ref={ref} className="flex flex-1 flex-col" />
    </>
  );
}
