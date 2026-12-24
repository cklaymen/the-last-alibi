import { Inject, Injectable } from "@nestjs/common";
import { GAMES, type PublicRoom } from "@party-games/platform-contracts";
import { RoomsRepository, type Room } from "../rooms/index.js";

/** Builds the public room list (no names but the host's, nothing from the game). */
@Injectable()
export class PublicRoomsService {
  public constructor(@Inject(RoomsRepository) private readonly rooms: RoomsRepository) {}

  public list(): PublicRoom[] {
    return this.rooms
      .all()
      .filter((room) => room.settings.visibility === "public")
      .map(toEntry)
      .sort(
        (a, b) =>
          Number(hasFreeSeat(b)) - Number(hasFreeSeat(a)) ||
          b.playerCount - a.playerCount ||
          a.code.localeCompare(b.code),
      );
  }
}

function toEntry(room: Room): PublicRoom {
  const host = [...room.players, ...room.spectators].find((m) => m.id === room.hostId);
  return {
    code: room.code,
    hostName: host?.name ?? "",
    game: room.game,
    playerCount: room.players.length,
    maxPlayers: room.game ? GAMES[room.game].maxPlayers : null,
    spectatorCount: room.spectators.length,
  };
}

const hasFreeSeat = (room: PublicRoom): boolean => room.maxPlayers === null || room.playerCount < room.maxPlayers;
