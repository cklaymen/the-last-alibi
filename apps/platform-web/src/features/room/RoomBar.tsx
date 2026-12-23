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

type Props = {
  /** The game reports running play (`game.status`, ADR-26): the bar collapses while playing. */
  playing?: boolean;
  /** Receive the game's slot containers (ADR-26): `bar` on the line, `panel` among the actions. */
  slotRefs?: { bar: (el: HTMLDivElement | null) => void; panel: (el: HTMLDivElement | null) => void };
};

/**
 * Always visible in a room (also during a game). Collapsed: one line with `#<code>`, the game
 * (or "Choosing a game"), the player count and the game's `bar` slot. Expanded: members, the
 * actions (copy link, change game, leave, the game's `panel` slot) and the settings. Expanded
 * until the game reports play; the user can toggle it any time. The panel stays in the DOM
 * (hidden) so the game's slot survives collapsing.
 */
export function RoomBar({ playing = false, slotRefs }: Props) {
  const t = useT(roomMessages);
  const errorText = useErrorText();
  const { room, myId, connected, send, leave } = useRoom();
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(!playing);
  const [shown, setShown] = useState({ game: room.game, playing });
  const panelId = useId();
  const isHost = room.hostId === myId;

  // A game selected or closed, play started or stopped: collapse only while playing.
  if (shown.game !== room.game || shown.playing !== playing) {
    setShown({ game: room.game, playing });
    setExpanded(room.game === null || !playing);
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
      <div className="flex items-center gap-1 pr-2 sm:pr-4">
        <button
          type="button"
          title={t("settings")}
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((open) => !open)}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 px-2 text-left sm:px-4"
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
        <div ref={slotRefs?.bar} className="flex shrink-0 items-center gap-1 empty:hidden" />
      </div>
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
      <div id={panelId} hidden={!expanded} className="grid gap-3 px-2 pb-3 sm:px-4 lg:grid-cols-[2fr_1fr]">
        <section aria-label={t("members")} className="flex flex-col gap-2">
          <PlayerList room={room} myId={myId} onKick={kick} busy={busy} />
          <SpectatorList room={room} myId={myId} onKick={kick} busy={busy} />
        </section>
        <div className="flex flex-col gap-2">
          <RoomSettingsForm
            settings={room.settings}
            onChange={isHost ? (patch) => void run(send("room:settings", patch)) : undefined}
          />
          <div className="flex flex-wrap items-center gap-2">
            <CopyInviteLink code={room.code} />
            {isHost && room.game ? <ChangeGameButton onConfirm={() => run(send("room:change_game", {}))} /> : null}
            <div ref={slotRefs?.panel} className="contents" />
            <button type="button" className={secondaryButtonClass} onClick={leave}>
              {t("leave_room")}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
