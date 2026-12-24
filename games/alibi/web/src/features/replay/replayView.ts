import type { PublicGameState, ReplayResponse } from "@mystery-game/contracts";

/**
 * Public game state shown at replay step `step` (0 = start, n = after log entry n):
 * the finished game with pawns, weapons, eliminations, active player and roll from
 * the frame and only the first `step` log entries. Only the last step is FINISHED.
 */
export function replayView(replay: ReplayResponse, step: number): PublicGameState {
  const { game, frames } = replay;
  const frame = frames[step]!;
  const last = step === frames.length - 1;
  return {
    ...game,
    status: last ? game.status : "IN_PROGRESS",
    players: game.players.map((p) => ({ ...p, eliminated: frame.eliminated.includes(p.id) })),
    turn: {
      ...game.turn,
      playerId: frame.activePlayerId ?? game.turn.playerId,
      dice: frame.lastRoll,
      pendingSuggestion: null,
    },
    pawns: frame.pawns,
    weapons: frame.weapons,
    events: game.events.slice(0, step),
    timer: null,
  };
}
