import type { MouseEvent } from "react";
import { homePath, navigate } from "../lib/router/index.js";

/** Name of the platform (placeholder identity – change here only). */
export const PLATFORM_TITLE = "Party Games";

const line = { x: 2, textLength: 60, lengthAdjust: "spacingAndGlyphs", fill: "currentColor", fontSize: 21, fontWeight: 800 } as const;

/**
 * Square logo: "PARTY" above "GAMES", both stretched to the same width (`textLength`).
 * A link home (client-side navigation on a plain click); `label` is its accessible name.
 * `onHome` replaces that navigation (in a room: confirm leaving first).
 */
export function PlatformLogo({ label, onHome }: { label: string; onHome?: (() => void) | undefined }) {
  function onClick(e: MouseEvent<HTMLAnchorElement>) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (onHome) onHome();
    else navigate(homePath);
  }
  return (
    <a href={homePath} aria-label={label} onClick={onClick} className="block shrink-0 rounded text-brand-strong">
      <svg viewBox="0 0 64 44" className="block h-10 w-auto" aria-hidden="true" focusable="false">
        <text y="19" {...line}>
          PARTY
        </text>
        <text y="41" {...line}>
          GAMES
        </text>
      </svg>
    </a>
  );
}
