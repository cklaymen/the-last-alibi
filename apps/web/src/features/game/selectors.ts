import type { PrivateGameState, RoomSummary } from "@mystery-game/contracts";

/** How strongly the action section asks for the player's attention. */
export type Attention = "none" | "action" | "urgent";

/** `none` without private state (spectator) or available actions; `urgent` when the decision timer is running out; else `action`. */
export function attentionFor(me: PrivateGameState | null, timerUrgent: boolean): Attention {
  if (!me || me.availableActions.length === 0) return "none";
  return timerUrgent ? "urgent" : "action";
}

/** True when I am on the room's spectator list (I never get private game state). */
export function isSpectator(room: RoomSummary, myId: string): boolean {
  return room.spectators.some((s) => s.id === myId);
}
