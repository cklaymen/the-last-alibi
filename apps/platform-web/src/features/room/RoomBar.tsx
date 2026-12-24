import { useId, useState } from "react";
import { ChevronDown, Eye, Globe, Lock, Users } from "lucide-react";
import type { CommandResult } from "@party-games/platform-contracts";
import { ContentColumn, ErrorMessage, secondaryButtonClass, useT } from "@party-games/ui";
import { useErrorText } from "../../shared/errors/index.js";
import { ChangeGameButton } from "./ChangeGameButton.js";
import { CopyInviteLink } from "./CopyInviteLink.js";
import { roomMessages } from "./i18n.js";
import { MemberCount } from "./MemberCount.js";
import { PlayerList } from "./PlayerList.js";
import { useRoom } from "./RoomContext.js";
import { RoomSettingsForm } from "./RoomSettingsForm.js";
import { SpectatorList } from "./SpectatorList.js";

type Props = {
  /** The game reports running play (`game.status`, ADR-27): the bar collapses while playing. */
  playing?: boolean;
  /** Receive the game's slot containers (ADR-27): `bar` on the line, `panel` among the actions. */
  slotRefs?: { bar: (el: HTMLDivElement | null) => void; panel: (el: HTMLDivElement | null) => void };
};

/**
 * Always visible in a room (also during a game). The line: `#<code>`, the game (or "Choosing a
 * game"), the game's `bar` slot … visibility, the player and spectator counts (popovers with the
 * members; the host removes from there) and the expand button. Expanded: the actions (copy link,
 * change game, the game's `panel` slot, leave) above a centred column with the room settings.
 * Expanded until the game reports play; the user can toggle it any time. The panel stays in the
 * DOM (hidden) so the game's slot survives collapsing.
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
  const codeId = useId();
  const gameId = useId();
  const playersId = useId();
  const toggle = () => setExpanded((open) => !open);
  const visibility = t(`visibility_${room.settings.visibility}`);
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
    <section aria-label={t("room_bar")} className="relative z-30 flex flex-col border-b border-line bg-surface-2">
      {/* A click on empty line space toggles too; buttons (the counts, the game's slot) keep theirs. */}
      <div
        onClick={(e) => {
          if (!(e.target as Element).closest("button, a, select, input, dialog, [role=dialog]")) toggle();
        }}
        className="flex min-h-11 cursor-pointer items-center gap-1 px-2 sm:gap-3 sm:px-4"
      >
        <span id={codeId} className="mr-1 font-bold sm:mr-0">
          #{room.code}
        </span>
        <span id={gameId} className="min-w-0 truncate">
          {room.game ? t(`game_${room.game}`) : t("choosing_game")}
        </span>
        {/* The game's clicks (incl. its modals' backdrops, portaled here) never toggle the bar. */}
        <div
          ref={slotRefs?.bar}
          onClick={(e) => e.stopPropagation()}
          className="flex shrink-0 cursor-auto items-center gap-1 empty:hidden"
        />
        <span className="ml-auto flex shrink-0 items-center gap-1 text-sm text-muted" title={visibility}>
          {room.settings.visibility === "public" ? (
            <Globe aria-hidden="true" className="size-4" />
          ) : (
            <Lock aria-hidden="true" className="size-4" />
          )}
          <span className="sr-only sm:not-sr-only">{visibility}</span>
        </span>
        <MemberCount id={playersId} label={`${t("players")}: ${room.players.length}`} icon={Users} count={room.players.length}>
          <PlayerList room={room} myId={myId} onKick={kick} busy={busy} />
        </MemberCount>
        <MemberCount label={`${t("spectators")}: ${room.spectators.length}`} icon={Eye} count={room.spectators.length}>
          {room.spectators.length ? (
            <SpectatorList room={room} myId={myId} onKick={kick} busy={busy} />
          ) : (
            <p className="m-0 text-muted">{t("no_spectators")}</p>
          )}
        </MemberCount>
        <button
          type="button"
          title={t("settings")}
          aria-labelledby={`${codeId} ${gameId} ${playersId}`}
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={toggle}
          className="inline-flex h-9 w-7 shrink-0 items-center justify-center rounded hover:bg-surface sm:w-9"
        >
          <ChevronDown aria-hidden="true" className={`size-5 ${expanded ? "rotate-180" : ""}`} />
        </button>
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
      <div id={panelId} hidden={!expanded} className="flex flex-col gap-3 px-2 pb-3 sm:px-4">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <CopyInviteLink code={room.code} />
          {isHost && room.game ? <ChangeGameButton onConfirm={() => run(send("room:change_game", {}))} /> : null}
          <div ref={slotRefs?.panel} className="contents" />
          <button type="button" className={secondaryButtonClass} onClick={leave}>
            {t("leave_room")}
          </button>
        </div>
        <ContentColumn>
          <RoomSettingsForm
            settings={room.settings}
            onChange={isHost ? (patch) => void run(send("room:settings", patch)) : undefined}
          />
        </ContentColumn>
      </div>
    </section>
  );
}
