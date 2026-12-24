import type { PublicRoom } from "@party-games/platform-contracts";
import { useT } from "@party-games/ui";
import { publicRoomsMessages } from "./i18n.js";

type Props = {
  room: PublicRoom;
  /** False while the nickname is invalid or a request is running. */
  canJoin: boolean;
  onJoin: (code: string) => void;
};

const buttonClass =
  "min-h-11 rounded border border-brand bg-surface px-3 text-sm font-bold text-brand-strong hover:bg-surface-2 disabled:cursor-not-allowed disabled:border-line disabled:text-muted";

/** One public room: host, code, game, counts and "Join" (the game may make me a spectator). */
export function RoomEntry({ room, canJoin, onJoin }: Props) {
  const t = useT(publicRoomsMessages);
  const host = { host: room.hostName };
  const players =
    room.maxPlayers === null
      ? t("players_no_max", { n: room.playerCount })
      : t("players", { n: room.playerCount, max: room.maxPlayers });

  return (
    <li className="flex flex-col gap-1 rounded border border-line bg-surface p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate font-bold">{t("room_of", host)}</span>
        <span className="text-xs text-muted">{room.code}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-x-3 text-sm text-muted">
          <span>{room.game ? t(`game_${room.game}`) : t("no_game")}</span>
          <span>{players}</span>
          <span>{t("watching", { n: room.spectatorCount })}</span>
        </div>
        <button
          type="button"
          className={buttonClass}
          disabled={!canJoin}
          aria-label={t("join_room", host)}
          onClick={() => onJoin(room.code)}
        >
          {t("join")}
        </button>
      </div>
    </li>
  );
}
