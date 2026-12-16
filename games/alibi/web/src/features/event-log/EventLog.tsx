import { useEffect, useRef } from "react";
import type { GameEvent, PublicGameState } from "@mystery-game/contracts";
import type { CardId } from "@mystery-game/game";
import { CardIcon, CardTile, cardMessages } from "../cards/index.js";
import { playerName } from "../players/index.js";
import { useT } from "../../shared/i18n/index.js";
import { describeEvent } from "./describe.js";
import { eventLogMessages } from "./i18n.js";

/** Cards named by a suggestion / accusation entry (shown as icons before the sentence). */
function triple(event: GameEvent): CardId[] | null {
  const t = event.type === "suggested" ? event.suggestion : event.type === "accused" ? event.accusation : null;
  return t ? [t.suspect, t.weapon, t.room] : null;
}

/** Replay mode: entries become "Go to step n" buttons. */
export type EventLogReplay = {
  /** Current step (entry `seq` is step `seq + 1`). */
  step: number;
  onGoTo: (step: number) => void;
  /** Card shown in each entry (by index), null when none. */
  shownCards: (CardId | null)[];
  /** Entries where this player gave or received a card are highlighted. */
  highlightPlayerId: string;
};

const involves = (event: GameEvent, playerId: string) =>
  event.type === "card_shown" && (event.playerId === playerId || event.toPlayerId === playerId);

/**
 * Public event log, oldest first, numbered `#1…#N`; scrolls to the newest entry
 * (in replay: to the current step). The visible heading comes from the surrounding
 * `Collapsible` on the game screen.
 */
export function EventLog({ game, replay }: { game: PublicGameState; replay?: EventLogReplay | undefined }) {
  const t = useT(eventLogMessages);
  const card = useT(cardMessages);
  const scroller = useRef<HTMLDivElement>(null);
  const count = game.events.length;
  const step = replay?.step;

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const current = el.querySelector<HTMLElement>("[aria-current=step]");
    // Scroll only the log itself (scrollIntoView would also move the page).
    if (current) el.scrollTop = current.offsetTop - el.clientHeight / 2;
    else if (step === undefined) el.scrollTop = el.scrollHeight;
  }, [count, step]);

  const ctx = { name: (id: string) => playerName(game, id), card: (id: Parameters<typeof card>[0]) => card(id) };

  return (
    <section aria-label={t("region")} className="flex min-h-0 flex-col gap-2">
      <div ref={scroller} className="relative max-h-64 overflow-y-auto rounded border border-line bg-surface lg:max-h-72">
        {count === 0 ? (
          <p className="m-0 p-3 text-sm text-muted">{t("empty")}</p>
        ) : (
          <ol className="m-0 flex list-none flex-col p-0 text-sm">
            {game.events.map(({ seq, event }, index) => {
              const { key, params } = describeEvent(event, ctx);
              const cards = triple(event);
              const n = seq + 1;
              const shown = replay?.shownCards[index] ?? null;
              const highlight = replay !== undefined && involves(event, replay.highlightPlayerId);
              const body = (
                <>
                  <span className="w-8 shrink-0 text-muted tabular-nums">#{n}</span>
                  {cards && (
                    <span aria-hidden="true" className="flex shrink-0 items-center gap-0.5 pt-0.5">
                      {cards.map((id) => (
                        <CardIcon key={id} id={id} size={16} />
                      ))}
                    </span>
                  )}
                  <span className="flex min-w-0 flex-col gap-1">
                    {t(key, params)}
                    {shown && <CardTile id={shown} compact />}
                  </span>
                </>
              );
              return (
                <li
                  key={seq}
                  data-highlight={highlight || undefined}
                  className="border-b border-line last:border-b-0 data-[highlight]:border-l-4 data-[highlight]:border-l-brand data-[highlight]:bg-surface-2"
                >
                  {replay ? (
                    <button
                      type="button"
                      aria-label={t("go_to_step", { n })}
                      aria-current={replay.step === n ? "step" : undefined}
                      data-later={n > replay.step || undefined}
                      onClick={() => replay.onGoTo(n)}
                      className="flex w-full items-start gap-2 px-3 py-2 text-left aria-[current=step]:font-bold aria-[current=step]:outline-2 aria-[current=step]:-outline-offset-2 aria-[current=step]:outline-brand data-[later]:opacity-50"
                    >
                      {body}
                    </button>
                  ) : (
                    <div className="flex items-start gap-2 px-3 py-2">{body}</div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
