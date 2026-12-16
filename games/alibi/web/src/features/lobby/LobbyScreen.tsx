import { useState } from "react";
import type { CommandResult } from "@mystery-game/contracts";
import { useErrorText } from "../../shared/errors/index.js";
import { useT } from "../../shared/i18n/index.js";
import { Button } from "../../shared/ui/Button.js";
import { ErrorMessage } from "../../shared/ui/ErrorMessage.js";
import { ScreenLayout } from "../../shared/ui/ScreenLayout.js";
import { isSpectator, useGame } from "../game/index.js";
import { CharacterPicker } from "./CharacterPicker.js";
import { lobbyMessages } from "./i18n.js";
import { LastGame } from "./LastGame.js";
import { PlayerList } from "./PlayerList.js";
import { RoleToggle } from "./RoleToggle.js";
import { RoomSettingsPanel } from "./RoomSettingsPanel.js";
import { SpectatorList } from "./SpectatorList.js";

export function LobbyScreen() {
  const t = useT(lobbyMessages);
  const errorText = useErrorText();
  const { room, myId, connected, send, leave } = useGame();
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [kicking, setKicking] = useState(false);

  const isHost = room.hostId === myId;
  const watching = isSpectator(room, myId);
  const canStart =
    room.players.length >= 2 && room.players.every((p) => p.characterId != null);

  async function run(command: Promise<CommandResult>) {
    setErrorCode(null);
    const result = await command;
    if (!result.ok) setErrorCode(result.code);
  }

  async function kick(playerId: string) {
    setKicking(true);
    await run(send("room:kick", { playerId }));
    setKicking(false);
  }

  return (
    <ScreenLayout
      header={
        <p className="m-0 text-center text-[28px] text-brand-strong">
          {t("room", { code: room.code })}
        </p>
      }
    >
      {room.lastResult ? <LastGame result={room.lastResult} myId={myId} /> : null}
      <PlayerList
        room={room}
        myId={myId}
        onKick={isHost ? (playerId) => void kick(playerId) : undefined}
        busy={kicking}
      />
      <SpectatorList
        room={room}
        myId={myId}
        onKick={isHost ? (memberId) => void kick(memberId) : undefined}
        busy={kicking}
      />
      <RoleToggle
        role={watching ? "spectator" : "player"}
        onChange={(role) => void run(send("room:set_role", { role }))}
      />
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
      <Button variant="secondary" onClick={leave}>
        {t("leave_room")}
      </Button>
    </ScreenLayout>
  );
}
