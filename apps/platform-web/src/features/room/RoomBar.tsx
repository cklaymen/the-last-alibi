import { useState } from "react";
import type { CommandResult } from "@party-games/platform-contracts";
import { Collapsible, ErrorMessage, secondaryButtonClass, useT } from "@party-games/ui";
import { useErrorText } from "../../shared/errors/index.js";
import { ChangeGameButton } from "./ChangeGameButton.js";
import { CopyInviteLink } from "./CopyInviteLink.js";
import { roomMessages } from "./i18n.js";
import { PlayerList } from "./PlayerList.js";
import { RoleToggle } from "./RoleToggle.js";
import { myMember, useRoom } from "./RoomContext.js";
import { RoomSettingsForm } from "./RoomSettingsForm.js";
import { SpectatorList } from "./SpectatorList.js";

/**
 * Always visible in a room (also during a game): code, invite link, "Change game" and
 * "Leave room", and a collapsible panel with members, my role and the room settings.
 */
export function RoomBar() {
  const t = useT(roomMessages);
  const errorText = useErrorText();
  const { room, myId, connected, send, leave } = useRoom();
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isHost = room.hostId === myId;
  const role = myMember(room, myId)?.role ?? "spectator";

  async function run(command: Promise<CommandResult>) {
    setErrorCode(null);
    setBusy(true);
    const result = await command;
    setBusy(false);
    if (!result.ok) setErrorCode(result.code);
  }
  const kick = isHost ? (playerId: string) => void run(send("room:kick", { playerId })) : undefined;

  return (
    <section
      aria-label={t("room_bar")}
      className="flex flex-col gap-2 border-b border-line bg-surface-2 px-2 py-2 sm:px-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="m-0 mr-auto font-bold">{t("room", { code: room.code })}</p>
        <CopyInviteLink code={room.code} />
        {isHost && room.game ? <ChangeGameButton onConfirm={() => run(send("room:change_game", {}))} /> : null}
        <button type="button" className={secondaryButtonClass} onClick={leave}>
          {t("leave_room")}
        </button>
      </div>
      {!connected ? (
        <p role="status" className="m-0 text-sm text-muted">
          {t("reconnecting")}
        </p>
      ) : null}
      {errorCode ? <ErrorMessage message={errorText(errorCode)} /> : null}
      <Collapsible id="room-members" title={t("members")}>
        <div className="flex flex-col gap-3">
          <section aria-label={t("members")} className="flex flex-col gap-2">
            <PlayerList room={room} myId={myId} onKick={kick} busy={busy} />
            <SpectatorList room={room} myId={myId} onKick={kick} busy={busy} />
          </section>
          <RoleToggle role={role} onChange={(next) => void run(send("room:set_role", { role: next }))} />
          <RoomSettingsForm
            settings={room.settings}
            onChange={isHost ? (patch) => void run(send("room:settings", patch)) : undefined}
          />
        </div>
      </Collapsible>
    </section>
  );
}
