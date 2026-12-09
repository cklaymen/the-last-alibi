import { Injectable } from "@nestjs/common";
import type { Game } from "@mystery-game/game";

/** Stores the authoritative domain `Game` per room code. */
export interface GameRepository {
  get(roomCode: string): Game | undefined;
  /** Every stored room. */
  all(): Game[];
  save(game: Game): void;
  delete(roomCode: string): void;
  /** `listener` runs after every `save`/`delete`; returns an unsubscribe function. */
  onChange(listener: () => void): () => void;
}

export const GAME_REPOSITORY = Symbol("GAME_REPOSITORY");

@Injectable()
export class InMemoryGameRepository implements GameRepository {
  private readonly games = new Map<string, Game>();
  private readonly listeners = new Set<() => void>();

  public get(roomCode: string): Game | undefined {
    return this.games.get(roomCode);
  }

  public all(): Game[] {
    return [...this.games.values()];
  }

  public save(game: Game): void {
    this.games.set(game.roomCode, game);
    this.changed();
  }

  public delete(roomCode: string): void {
    this.games.delete(roomCode);
    this.changed();
  }

  public onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }
}
