import type { RoomSummary } from "@mystery-game/contracts";
import { useT } from "../../shared/i18n/index.js";
import { lobbyMessages } from "./i18n.js";
import { PlayerRow } from "./PlayerRow.js";

type Props = {
  room: RoomSummary;
  myId: string;
  /** Given only to the host: removes another member from the room. */
  onKick?: ((memberId: string) => void) | undefined;
  busy?: boolean;
};

/** Spectators of the room (below the player list); hidden while there are none. */
export function SpectatorList({ room, myId, onKick, busy = false }: Props) {
  const t = useT(lobbyMessages);
  if (room.spectators.length === 0) return null;
  return (
    <section aria-label={t("spectators")}>
      <h2 className="m-0 mb-2 text-lg font-normal">
        {t("spectators")} ({room.spectators.length})
      </h2>
      <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 min-[400px]:grid-cols-2">
        {room.spectators.map((spectator) => (
          <PlayerRow
            key={spectator.id}
            player={spectator}
            isMe={spectator.id === myId}
            isHost={spectator.id === room.hostId}
            onKick={onKick && spectator.id !== myId ? () => onKick(spectator.id) : undefined}
            kickDisabled={busy}
          />
        ))}
      </ul>
    </section>
  );
}
