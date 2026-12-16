import { Eye } from "lucide-react";
import type { ReplayResponse } from "@mystery-game/contracts";
import { characterIds, roomIds, weaponIds, type CardId } from "@mystery-game/game";
import { CardTile, cardMessages } from "../cards/index.js";
import { orderedPlayers, playerName } from "../players/index.js";
import { useT } from "../../shared/i18n/index.js";
import { replayMessages } from "./i18n.js";

type Props = {
  replay: ReplayResponse;
  step: number;
  /** Player whose knowledge at `step` is marked. */
  perspective: string;
  onPerspective: (playerId: string) => void;
};

const allCards: readonly CardId[] = [...characterIds, ...weaponIds, ...roomIds];

/** Replay "Cards" section: every card with its owner; cards the selected player knew are marked. */
export function RevealedCards({ replay, step, perspective, onPerspective }: Props) {
  const t = useT(replayMessages);
  const card = useT(cardMessages);
  const known = new Set(replay.frames[step]?.known[perspective] ?? []);
  const { suspect, weapon, room } = replay.envelope;

  const owner = (id: CardId): string => {
    if (id === suspect || id === weapon || id === room) return t("envelope");
    const holder = Object.entries(replay.hands).find(([, cards]) => cards.includes(id));
    if (holder) return playerName(replay.game, holder[0]);
    const faceDown = replay.roomCards.find((r) => r.cardId === id);
    return faceDown ? t("face_down", { room: card(faceDown.roomId) }) : "";
  };

  return (
    <section aria-label={t("revealed")} className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm font-bold">
        {t("knowledge")}
        <select
          value={perspective}
          onChange={(e) => onPerspective(e.target.value)}
          className="min-h-11 rounded border border-line bg-surface px-2 font-normal text-fg"
        >
          {orderedPlayers(replay.game).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {allCards.map((id) => {
          const isKnown = known.has(id);
          return (
            <li
              key={id}
              aria-label={card(id)}
              data-known={isKnown}
              className={`flex items-center gap-2 ${isKnown ? "" : "opacity-50"}`}
            >
              <span className="min-w-0 flex-1">
                <CardTile id={id} compact />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm">{owner(id)}</span>
              <span className="flex w-20 shrink-0 items-center gap-1 text-sm font-bold text-brand-strong">
                {isKnown && (
                  <>
                    <Eye aria-hidden="true" className="size-4" />
                    {t("known")}
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
