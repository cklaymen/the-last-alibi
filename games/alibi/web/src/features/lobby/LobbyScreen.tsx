import { useState } from "react";
import type { CommandResult } from "@mystery-game/contracts";
import { useErrorText } from "../../shared/errors/index.js";
import { useT } from "@party-games/ui";
import { Button } from "@party-games/ui";
import { ErrorMessage } from "@party-games/ui";
import { ScreenLayout } from "@party-games/ui";
import { isSpectator, useGame } from "../game/index.js";
import { CharacterPicker } from "./CharacterPicker.js";
import { lobbyMessages } from "./i18n.js";
import { LastGame } from "./LastGame.js";
import { PlayerList } from "./PlayerList.js";
import { RoomSettingsPanel } from "./RoomSettingsPanel.js";

export function LobbyScreen() {
  const t = useT(lobbyMessages);
  const errorText = useErrorText();
  const { room, myId, connected, send } = useGame();
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const isHost = room.hostId === myId;
  const watching = isSpectator(room, myId);
  const canStart =
    room.players.length >= 2 && room.players.every((p) => p.characterId != null);

  async function run(command: Promise<CommandResult>) {
    setErrorCode(null);
    const result = await command;
    if (!result.ok) setErrorCode(result.code);
  }

  return (
    <ScreenLayout>
      {room.lastResult ? <LastGame result={room.lastResult} myId={myId} /> : null}
      <PlayerList room={room} myId={myId} />
      {watching ? null : (
        <CharacterPicker
          players={room.players}
          myId={myId}
          onChoose={(characterId) => void run(send("room:choose_character", { characterId }))}
        />
      )}
      <RoomSettingsPanel />
      {!connected ? (
        <p role="status" className="m-0 text-center text-sm text-muted">
          {t("reconnecting")}
        </p>
      ) : null}
      {errorCode ? <ErrorMessage message={errorText(errorCode)} /> : null}
      {isHost ? (
        <>
          {!canStart ? (
            <p className="m-0 text-center text-sm text-muted">{t("start_hint")}</p>
          ) : null}
          <Button disabled={!canStart} onClick={() => void run(send("room:start", {}))}>
            {t("start_game")}
          </Button>
        </>
      ) : (
        <Button disabled>{t("waiting_for_host")}</Button>
      )}
    </ScreenLayout>
  );
}
