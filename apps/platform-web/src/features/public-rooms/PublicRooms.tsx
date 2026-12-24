import { useId } from "react";
import type { PublicRoom } from "@party-games/platform-contracts";
import { useT } from "@party-games/ui";
import { publicRoomsMessages } from "./i18n.js";
import { RoomEntry } from "./RoomEntry.js";

type Props = {
  rooms: readonly PublicRoom[];
  /** False while the nickname is invalid or a request is running. */
  canJoin: boolean;
  onJoin: (code: string) => void;
};

/** The public room list (the server sorts it: free seats first). */
export function PublicRooms({ rooms, canJoin, onJoin }: Props) {
  const t = useT(publicRoomsMessages);
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="m-0 text-lg font-bold">
        {t("public_rooms")}
      </h2>
      {rooms.length === 0 ? <p className="m-0 text-sm text-muted">{t("empty")}</p> : null}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {rooms.map((room) => (
          <RoomEntry key={room.code} room={room} canJoin={canJoin} onJoin={onJoin} />
        ))}
      </ul>
    </section>
  );
}
