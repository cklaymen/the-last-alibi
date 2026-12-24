import type { ReactNode } from "react";

/** The one centred content width of the UI (setup screens, the room panel's settings). */
export const contentColumnClass = "mx-auto w-full max-w-103.5";

export function ContentColumn({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`${contentColumnClass} ${className}`}>{children}</div>;
}
