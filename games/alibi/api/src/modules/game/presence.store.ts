import { Injectable } from "@nestjs/common";
import type { Presence } from "@mystery-game/contracts";
import type { PlayerId } from "@mystery-game/game";

/**
 * Presence of players per session as reported by the platform (`player.presence`
 * events); the platform owns connections and the grace period. Unknown = online.
 */
@Injectable()
export class PresenceStore {
  private readonly sessions = new Map<string, Map<string, Presence>>();

  public status(sessionId: string, playerId: string): Presence {
    return this.sessions.get(sessionId)?.get(playerId) ?? "online";
  }

  public set(sessionId: string, playerId: string, status: Presence): void {
    let session = this.sessions.get(sessionId);
    if (!session) this.sessions.set(sessionId, (session = new Map()));
    session.set(playerId, status);
  }

  public away(sessionId: string): PlayerId[] {
    return [...(this.sessions.get(sessionId) ?? new Map<string, Presence>())]
      .filter(([, status]) => status === "away")
      .map(([id]) => id as PlayerId);
  }

  public forget(sessionId: string, playerId: string): void {
    this.sessions.get(sessionId)?.delete(playerId);
  }

  public forgetSession(sessionId: string): void {
    this.sessions.delete(sessionId);
  }
}
