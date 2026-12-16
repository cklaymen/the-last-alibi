import { useEffect, useRef, useState } from "react";
import type { GameHostContext } from "@party-games/game-sdk";
import type { GameId } from "@party-games/platform-contracts";
import { ErrorMessage, useLocale, useT } from "@party-games/ui";
import { createSettingsStore } from "./hostSettings.js";
import { gameSlotMessages } from "./i18n.js";
import { loadMount } from "./remotes.js";

type Props = {
  game: GameId;
  token: string;
  me: GameHostContext["me"];
  basePath: string;
};

/**
 * Mounts the game's remote `mount` with `ctx`. Remounts when the token changes (a new
 * role means a new token); unmounts when the slot goes away. The locale follows the shell.
 */
export function GameSlot({ game, token, me, basePath }: Props) {
  const t = useT(gameSlotMessages);
  const locale = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  const [settings] = useState(() => createSettingsStore({ locale }));
  const [failed, setFailed] = useState(false);
  const ctxRef = useRef({ me, basePath });
  ctxRef.current = { me, basePath };

  useEffect(() => settings.set({ locale }), [settings, locale]);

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
        if (active) unmount = mount(el, { token, settings, ...ctxRef.current });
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
  }, [game, token, settings]);

  return (
    <>
      {failed ? <ErrorMessage message={t("load_failed")} /> : null}
      <div ref={ref} className="flex flex-1 flex-col" />
    </>
  );
}
