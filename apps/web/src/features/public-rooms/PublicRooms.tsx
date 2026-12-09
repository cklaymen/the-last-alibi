import { useId } from "react";
import type { MemberRole, PublicRoom } from "@mystery-game/contracts";
import { useT } from "../../shared/i18n/index.js";
import { publicRoomsMessages } from "./i18n.js";
import { RoomEntry } from "./RoomEntry.js";

type Props = {
  rooms: readonly PublicRoom[];
  /** False while the nickname is invalid or a request is running. */
  canJoin: boolean;
  onJoin: (code: string, role: MemberRole) => void;
};

/** The public room list: "Waiting for players" (lobby) and "Games in progress" sections. */
export function PublicRooms({ rooms, canJoin, onJoin }: Props) {
  const t = useT(publicRoomsMessages);
  const headingId = useId();
  const waiting = rooms.filter((room) => room.phase === "LOBBY");
  const running = rooms.filter((room) => room.phase === "IN_PROGRESS");

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="m-0 text-lg font-bold">
        {t("public_rooms")}
      </h2>
      {rooms.length === 0 ? <p className="m-0 text-sm text-muted">{t("empty")}</p> : null}
      <RoomSection title={t("waiting")} rooms={waiting} canJoin={canJoin} onJoin={onJoin} />
      <RoomSection title={t("in_progress")} rooms={running} canJoin={canJoin} onJoin={onJoin} />
    </section>
  );
}

function RoomSection({ title, rooms, canJoin, onJoin }: Omit<Props, "rooms"> & { title: string; rooms: PublicRoom[] }) {
  const headingId = useId();
  if (rooms.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="m-0 text-sm font-bold text-muted">
        {title}
      </h3>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {rooms.map((room) => (
          <RoomEntry key={room.code} room={room} canJoin={canJoin} onJoin={onJoin} />
        ))}
      </ul>
    </section>
  );
}
