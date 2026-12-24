import { useState } from "react";
import { GAMES, type GameId } from "@party-games/platform-contracts";
import { ErrorMessage, ScreenLayout, useT } from "@party-games/ui";
import { useErrorText } from "../../shared/errors/index.js";
import { roomMessages } from "./i18n.js";
import { useRoom } from "./RoomContext.js";

/** Content of a room without a game: one card per catalog game; the host picks. */
export function GamePicker() {
  const t = useT(roomMessages);
  const errorText = useErrorText();
  const { room, myId, send } = useRoom();
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const isHost = room.hostId === myId;

  async function select(game: GameId) {
    setErrorCode(null);
    const result = await send("room:select_game", { game });
    if (!result.ok) setErrorCode(result.code);
  }

  return (
    <ScreenLayout
      top
      header={<h1 className="m-0 text-center text-2xl font-bold text-brand-strong">{t("choose_game")}</h1>}
    >
      {isHost ? null : <p className="m-0 text-center text-muted">{t("waiting_for_host")}</p>}
      {errorCode ? <ErrorMessage message={errorText(errorCode)} /> : null}
      <ul className="m-0 grid list-none gap-3 p-0">
        {Object.values(GAMES).map((game) => {
          const name = t(`game_${game.id}`);
          return (
            <li key={game.id}>
              <button
                type="button"
                disabled={!isHost}
                aria-label={t("play", { game: name })}
                onClick={() => void select(game.id)}
                className="flex w-full flex-col items-start gap-1 rounded border border-line bg-surface p-4 text-left hover:bg-surface-2 disabled:cursor-default disabled:hover:bg-surface"
              >
                <span className="text-xl font-bold text-brand-strong">{name}</span>
                <span className="text-sm text-muted">
                  {t("player_range", { min: game.minPlayers, max: game.maxPlayers })}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </ScreenLayout>
  );
}
