import { Injectable } from "@nestjs/common";
import type { Game } from "@mystery-game/game";

/** Stores the authoritative domain `Game` per session id. */
export interface GameRepository {
  get(sessionId: string): Game | undefined;
  save(game: Game): void;
  delete(sessionId: string): void;
}

export const GAME_REPOSITORY = Symbol("GAME_REPOSITORY");

@Injectable()
export class InMemoryGameRepository implements GameRepository {
  private readonly games = new Map<string, Game>();

  public get(sessionId: string): Game | undefined {
    return this.games.get(sessionId);
  }

  public save(game: Game): void {
    this.games.set(game.sessionId, game);
  }

  public delete(sessionId: string): void {
    this.games.delete(sessionId);
  }
}
