import { Eye } from "lucide-react";
import { useT } from "../../shared/i18n/index.js";
import type { ActionSlotProps } from "./ActionSection.js";
import { gameScreenMessages } from "./i18n.js";

/** Action slot for spectators (no private state): a plain notice instead of controls. */
export function SpectatorBanner({ me }: ActionSlotProps) {
  const t = useT(gameScreenMessages);
  if (me) return null;
  return (
    <p role="status" className="m-0 flex items-center gap-2 font-bold">
      <Eye aria-hidden="true" className="size-5 shrink-0 text-brand-strong" />
      {t("watching")}
    </p>
  );
}
