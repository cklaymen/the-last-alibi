import { Inject, Injectable } from "@nestjs/common";
import type { PublicRoom } from "@mystery-game/contracts";
import type { Game } from "@mystery-game/game";
import { GAME_REPOSITORY, type GameRepository } from "../game/index.js";

/** Builds the public room list from the repository (no names but the host's). */
@Injectable()
export class PublicRoomsService {
  public constructor(@Inject(GAME_REPOSITORY) private readonly games: GameRepository) {}

  public list(): PublicRoom[] {
    return this.games
      .all()
      .filter(isListed)
      .map(toEntry)
      .sort(
        (a, b) =>
          Number(hasFreeSeat(b)) - Number(hasFreeSeat(a)) ||
          b.playerCount - a.playerCount ||
          a.code.localeCompare(b.code),
      );
  }
}

/** Public rooms in the lobby, or in progress with spectators allowed. */
function isListed(game: Game): boolean {
  if (game.settings.visibility !== "public") return false;
  return game.phase === "LOBBY" || (game.phase === "IN_PROGRESS" && game.settings.allowSpectators);
}

function toEntry(game: Game): PublicRoom {
  const host = [...game.players, ...game.spectators].find((m) => m.id === game.hostId);
  return {
    code: game.roomCode,
    hostName: host?.name ?? "",
    playerCount: game.players.length,
    maxPlayers: game.maxPlayers,
    spectatorCount: game.spectators.length,
    phase: game.phase === "LOBBY" ? "LOBBY" : "IN_PROGRESS",
    settings: game.settings,
  };
}

const hasFreeSeat = (room: PublicRoom): boolean =>
  room.phase === "LOBBY" && room.playerCount < room.maxPlayers;
