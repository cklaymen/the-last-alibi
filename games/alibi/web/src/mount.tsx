import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { MountGame } from "@party-games/game-sdk";
import { setLocale } from "@party-games/ui";
import { App } from "./app/App.js";

/**
 * Module Federation entry (`alibi/mount`, ADR-22/23): renders the game for the `ctx.session` member into `el`.
 * The locale follows `ctx.settings`; the theme comes from `data-theme` set by the host.
 * No CSS here: inside the shell the shell's single Tailwind build styles the game (ADR-28);
 * the standalone entry (`main.tsx`) loads `styles.css`.
 */
export const mount: MountGame = (el, ctx) => {
  setLocale(ctx.settings.get().locale);
  const unsubscribe = ctx.settings.subscribe((settings) => setLocale(settings.locale));
  const root = createRoot(el);
  root.render(
    <StrictMode>
      <App ctx={ctx} />
    </StrictMode>,
  );
  return () => {
    unsubscribe();
    root.unmount();
  };
};

export default mount;
