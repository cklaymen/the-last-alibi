import type { RoomSummary } from "@party-games/platform-contracts";
import { useT } from "@party-games/ui";
import { roomMessages } from "./i18n.js";
import { MemberGroup } from "./PlayerList.js";

type Props = {
  room: RoomSummary;
  myId: string;
  /** Given only to the host: removes another member from the room. */
  onKick?: ((memberId: string) => void) | undefined;
  busy?: boolean;
};

/** Spectators of the room (below the player list); hidden while there are none. */
export function SpectatorList({ room, myId, onKick, busy = false }: Props) {
  const t = useT(roomMessages);
  if (room.spectators.length === 0) return null;
  return (
    <MemberGroup
      title={`${t("spectators")} (${room.spectators.length})`}
      members={room.spectators}
      room={room}
      myId={myId}
      onKick={onKick}
      busy={busy}
    />
  );
}
