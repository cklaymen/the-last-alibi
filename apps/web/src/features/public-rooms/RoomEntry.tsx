import type { MemberRole, PublicRoom } from "@mystery-game/contracts";
import { useT } from "../../shared/i18n/index.js";
import { publicRoomsMessages } from "./i18n.js";
import { SettingsSummary } from "./SettingsSummary.js";

type Props = {
  room: PublicRoom;
  /** False while the nickname is invalid or a request is running. */
  canJoin: boolean;
  onJoin: (code: string, role: MemberRole) => void;
};

const buttonClass =
  "min-h-11 rounded border border-brand bg-surface px-3 text-sm font-bold text-brand-strong hover:bg-surface-2 disabled:cursor-not-allowed disabled:border-line disabled:text-muted";

/** One public room: host, code, counts, settings summary and the Join / Watch buttons. */
export function RoomEntry({ room, canJoin, onJoin }: Props) {
  const t = useT(publicRoomsMessages);
  const host = { host: room.hostName };
  const seatFree = room.phase === "LOBBY" && room.playerCount < room.maxPlayers;

  return (
    <li className="flex flex-col gap-1 rounded border border-line bg-surface p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate font-bold">{t("room_of", host)}</span>
        <span className="text-xs text-muted">{room.code}</span>
      </div>
      <div className="flex flex-wrap gap-x-3 text-sm text-muted">
        <span>{t("players", { n: String(room.playerCount), max: String(room.maxPlayers) })}</span>
        <span>{t("watching", { n: String(room.spectatorCount) })}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SettingsSummary settings={room.settings} />
        <span className="flex gap-2">
          {seatFree ? (
            <button type="button" className={buttonClass} disabled={!canJoin} aria-label={t("join_room", host)} onClick={() => onJoin(room.code, "player")}>
              {t("join")}
            </button>
          ) : null}
          <button type="button" className={buttonClass} disabled={!canJoin} aria-label={t("watch_room", host)} onClick={() => onJoin(room.code, "spectator")}>
            {t("watch")}
          </button>
        </span>
      </div>
    </li>
  );
}
