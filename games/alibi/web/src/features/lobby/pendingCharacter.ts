import type { CharacterId } from "@mystery-game/contracts";

/**
 * The character a spectator clicked. Becoming a player gives a new token, so the shell
 * remounts the game; this module state survives that and the new lobby chooses it (ADR-25).
 */
let pending: { memberId: string; characterId: CharacterId } | null = null;

export const pendingCharacter = {
  set(memberId: string, characterId: CharacterId): void {
    pending = { memberId, characterId };
  },
  /** Returns and forgets my pending character. */
  take(memberId: string): CharacterId | null {
    if (pending?.memberId !== memberId) return null;
    const { characterId } = pending;
    pending = null;
    return characterId;
  },
  clear(): void {
    pending = null;
  },
};
