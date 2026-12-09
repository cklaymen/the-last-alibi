import { Trophy } from "lucide-react";
import { EnvelopeCards } from "../cards/index.js";
import { lobbyMessages } from "../lobby/index.js";
import { playerName } from "../players/index.js";
import { ReviewButton } from "../replay/index.js";
import { CommandError, useCommand } from "../turn/index.js";
import { useT } from "../../shared/i18n/index.js";
import { primaryButtonClass } from "../../shared/ui/ModalDialog.js";
import type { ActionSlotProps } from "./ActionSection.js";
import { useGame } from "./GameContext.js";
import { gameScreenMessages } from "./i18n.js";

/** Action slot of a FINISHED game: result, envelope, "Review game", host-only "New game". */
export function EndPanel(props: ActionSlotProps) {
  return props.game.status === "FINISHED" && props.game.winner ? <EndResult {...props} /> : null;
}

function EndResult({ game, myId, send }: ActionSlotProps) {
  const t = useT(gameScreenMessages);
  const last = useT(lobbyMessages);
  const { room } = useGame();
  const newGame = useCommand(send);
  const { playerId, reason } = game.winner!;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Trophy aria-hidden="true" className="size-6 shrink-0 text-brand-strong" />
        <h2 className="m-0 text-2xl font-bold text-brand-strong">
          {playerId === myId ? last("you_win") : last("other_wins", { name: playerName(game, playerId) })}
        </h2>
      </div>
      {reason === "LAST_STANDING" && <p className="m-0 text-muted">{last("last_standing")}</p>}
      {game.envelope && <EnvelopeCards envelope={game.envelope} caption={last("solution")} compact />}
      <ReviewButton />
      {room.hostId === myId ? (
        <button
          type="button"
          className={primaryButtonClass}
          disabled={newGame.busy}
          onClick={() => void newGame.run("room:new_game", {})}
        >
          {t("new_game")}
        </button>
      ) : (
        <p role="status" className="m-0 text-muted">
          {t("waiting_new_game")}
        </p>
      )}
      <CommandError message={newGame.error} />
    </div>
  );
}
