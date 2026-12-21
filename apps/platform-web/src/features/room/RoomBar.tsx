import { useId, useState } from "react";
import { ChevronDown, Users } from "lucide-react";
import type { CommandResult } from "@party-games/platform-contracts";
import { ErrorMessage, secondaryButtonClass, useT } from "@party-games/ui";
import { useErrorText } from "../../shared/errors/index.js";
import { ChangeGameButton } from "./ChangeGameButton.js";
import { CopyInviteLink } from "./CopyInviteLink.js";
import { roomMessages } from "./i18n.js";
import { PlayerList } from "./PlayerList.js";
import { useRoom } from "./RoomContext.js";
import { RoomSettingsForm } from "./RoomSettingsForm.js";
import { SpectatorList } from "./SpectatorList.js";

/**
 * Always visible in a room (also during a game). Collapsed: one line with `#<code>`, the game
 * (or "Choosing a game") and the player count. Expanded: members, the actions (copy link,
 * change game, leave) and the settings. Collapsed by default with a game, expanded in the picker.
 */
export function RoomBar() {
  const t = useT(roomMessages);
  const errorText = useErrorText();
  const { room, myId, connected, send, leave } = useRoom();
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(room.game === null);
  const [shownGame, setShownGame] = useState(room.game);
  const panelId = useId();
  const isHost = room.hostId === myId;

  // A game selected or closed: collapse with a game, expand in the picker.
  if (shownGame !== room.game) {
    setShownGame(room.game);
    setExpanded(room.game === null);
  }

  async function run(command: Promise<CommandResult>) {
    setErrorCode(null);
    setBusy(true);
    const result = await command;
    setBusy(false);
    if (!result.ok) setErrorCode(result.code);
  }
  const kick = isHost ? (playerId: string) => void run(send("room:kick", { playerId })) : undefined;

  return (
    <section aria-label={t("room_bar")} className="flex flex-col border-b border-line bg-surface-2">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => setExpanded((open) => !open)}
        className="flex min-h-11 w-full items-center gap-3 px-2 text-left sm:px-4"
      >
        <span className="font-bold">#{room.code}</span>
        <span className="min-w-0 truncate">{room.game ? t(`game_${room.game}`) : t("choosing_game")}</span>
        <span className="ml-auto flex items-center gap-1 text-muted">
          <Users aria-hidden="true" className="size-4" />
          <span className="sr-only">{t("players")}:</span>
          {room.players.length}
        </span>
        <ChevronDown aria-hidden="true" className={`size-5 shrink-0 ${expanded ? "rotate-180" : ""}`} />
      </button>
      {!connected ? (
        <p role="status" className="m-0 px-2 pb-2 text-sm text-muted sm:px-4">
          {t("reconnecting")}
        </p>
      ) : null}
      {errorCode ? (
        <div className="px-2 pb-2 sm:px-4">
          <ErrorMessage message={errorText(errorCode)} />
        </div>
      ) : null}
      {expanded ? (
        <div id={panelId} className="grid gap-4 px-2 pb-3 sm:px-4 lg:grid-cols-[2fr_1fr]">
          <section aria-label={t("members")} className="flex flex-col gap-2">
            <PlayerList room={room} myId={myId} onKick={kick} busy={busy} />
            <SpectatorList room={room} myId={myId} onKick={kick} busy={busy} />
          </section>
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <CopyInviteLink code={room.code} />
              {isHost && room.game ? <ChangeGameButton onConfirm={() => run(send("room:change_game", {}))} /> : null}
              <button type="button" className={secondaryButtonClass} onClick={leave}>
                {t("leave_room")}
              </button>
            </div>
            <RoomSettingsForm
              settings={room.settings}
              onChange={isHost ? (patch) => void run(send("room:settings", patch)) : undefined}
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
