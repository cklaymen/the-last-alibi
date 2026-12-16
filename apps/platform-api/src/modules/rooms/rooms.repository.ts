import { Injectable } from "@nestjs/common";
import type { Room } from "./domain/rooms.js";

/** In-memory rooms by code; listeners hear about every save/delete (public room list). */
@Injectable()
export class RoomsRepository {
  private readonly rooms = new Map<string, Room>();
  private readonly listeners = new Set<() => void>();

  public get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  public all(): Room[] {
    return [...this.rooms.values()];
  }

  public save(room: Room): void {
    this.rooms.set(room.code, room);
    this.changed();
  }

  public delete(code: string): void {
    if (this.rooms.delete(code)) this.changed();
  }

  public onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }
}
