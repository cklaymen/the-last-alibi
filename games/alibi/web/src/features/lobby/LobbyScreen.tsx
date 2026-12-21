import { useEffect, useState } from "react";
import type { CharacterId, CommandResult } from "@mystery-game/contracts";
import { useErrorText } from "../../shared/errors/index.js";
import { useT } from "@party-games/ui";
import { Button } from "@party-games/ui";
import { ErrorMessage } from "@party-games/ui";
import { ScreenLayout } from "@party-games/ui";
import { useHost } from "../../shared/host/index.js";
import { isSpectator, useGame } from "../game/index.js";
import { CharacterPicker } from "./CharacterPicker.js";
import { lobbyMessages } from "./i18n.js";
import { LastGame } from "./LastGame.js";
import { pendingCharacter } from "./pendingCharacter.js";
import { PlayerList } from "./PlayerList.js";
import { RoomSettingsPanel } from "./RoomSettingsPanel.js";

export function LobbyScreen() {
  const t = useT(lobbyMessages);
  const errorText = useErrorText();
  const { room, myId, connected, send } = useGame();
  const host = useHost();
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

  // Back as a player (new token, remounted): choose the character picked as a spectator.
  // Not in the old spectator mount, which may already see me among the players.
  const tokenRole = host.me?.role;
  useEffect(() => {
    if (watching || tokenRole === "spectator") return;
    const characterId = pendingCharacter.take(myId);
    if (characterId) void run(send("room:choose_character", { characterId }));
  }, [watching, tokenRole, myId]); // once per role

  useEffect(
    () =>
      host.events.subscribe((event) => {
        if (event.type !== "role.refused") return;
        pendingCharacter.clear();
        setErrorCode(event.code);
      }),
    [host],
  );

  /** A spectator asks the shell to become a player; a player just chooses. */
  function choose(characterId: CharacterId) {
    if (!watching) return void run(send("room:choose_character", { characterId }));
    setErrorCode(null);
    pendingCharacter.set(myId, characterId);
    host.emit({ type: "role.requested", role: "player" });
  }

  return (
    <ScreenLayout top>
      {room.lastResult ? <LastGame result={room.lastResult} myId={myId} /> : null}
      <PlayerList room={room} myId={myId} />
      <CharacterPicker players={room.players} myId={myId} onChoose={choose} />
      {watching ? null : (
        <Button variant="secondary" onClick={() => host.emit({ type: "role.requested", role: "spectator" })}>
          {t("give_up_seat")}
        </Button>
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
