import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, X } from "lucide-react";
import { useT } from "../../shared/i18n/index.js";
import { secondaryButtonClass } from "../../shared/ui/ModalDialog.js";
import { replayMessages } from "./i18n.js";

type Props = { step: number; total: number; onGoTo: (step: number) => void; onExit: () => void };

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName));

/** Replay navigation bar (takes the place of the action section); ←/→ step outside inputs. */
export function ReplayControls({ step, total, onGoTo, onExit }: Props) {
  const t = useT(replayMessages);
  const latest = useRef({ step, onGoTo });
  latest.current = { step, onGoTo };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || e.altKey || e.ctrlKey || e.metaKey) return;
      const { step: s, onGoTo: go } = latest.current;
      if (e.key === "ArrowLeft" && s > 0) go(s - 1);
      if (e.key === "ArrowRight" && s < total) go(s + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [total]);

  const nav = (label: string, Icon: typeof X, to: number, disabled: boolean) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`${secondaryButtonClass} min-w-11 px-2`}
      disabled={disabled}
      onClick={() => onGoTo(to)}
    >
      <Icon aria-hidden="true" className="size-5" />
    </button>
  );

  return (
    <section className="sticky top-0 bottom-0 z-20 flex flex-col gap-3 rounded border-2 border-line bg-surface p-3 shadow-raised lg:top-3">
      <div role="group" aria-label={t("navigation")} className="flex flex-wrap items-center gap-2">
        {nav(t("first"), ChevronsLeft, 0, step === 0)}
        {nav(t("previous"), ChevronLeft, step - 1, step === 0)}
        <span role="status" className="min-w-24 flex-1 text-center font-bold">
          {t("step", { n: step, total })}
        </span>
        {nav(t("next"), ChevronRight, step + 1, step === total)}
        {nav(t("last"), ChevronsRight, total, step === total)}
        <button type="button" className={`${secondaryButtonClass} w-full`} onClick={onExit}>
          <X aria-hidden="true" className="size-5" />
          {t("exit")}
        </button>
      </div>
    </section>
  );
}
