import { GAMES, type MemberSummary, type RoomSummary } from "@party-games/platform-contracts";
import { useT } from "@party-games/ui";
import { roomMessages } from "./i18n.js";
import { PlayerRow } from "./PlayerRow.js";

type Props = {
  room: RoomSummary;
  myId: string;
  /** Given only to the host: removes another member from the room. */
  onKick?: ((memberId: string) => void) | undefined;
  busy?: boolean;
};

/** Players of the room in join order; "n/max" with the selected game's maximum. */
export function PlayerList({ room, myId, onKick, busy = false }: Props) {
  const t = useT(roomMessages);
  const max = room.game ? `/${GAMES[room.game].maxPlayers}` : "";
  return (
    <MemberGroup
      title={`${t("players")} (${room.players.length}${max})`}
      members={room.players}
      room={room}
      myId={myId}
      onKick={onKick}
      busy={busy}
    />
  );
}

type GroupProps = Props & { title: string; members: readonly MemberSummary[] };

export function MemberGroup({ title, members, room, myId, onKick, busy = false }: GroupProps) {
  return (
    <div>
      <h3 className="m-0 text-sm font-bold text-muted">{title}</h3>
      <ul className="m-0 grid list-none grid-cols-1 gap-x-4 p-0 min-[400px]:grid-cols-2">
        {members.map((member) => (
          <PlayerRow
            key={member.id}
            player={member}
            isMe={member.id === myId}
            isHost={member.id === room.hostId}
            onKick={onKick && member.id !== myId ? () => onKick(member.id) : undefined}
            kickDisabled={busy}
          />
        ))}
      </ul>
    </div>
  );
}
