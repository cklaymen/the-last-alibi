import { Inject, Injectable } from "@nestjs/common";
import {
  availableActions,
  buildReplay,
  characterIds,
  matchingCards,
  reachableFor,
  replaySource,
  roomIds,
  visibleRoomCards,
  weaponIds,
  type Game,
  type Location,
  type PlayerId,
  type PlayState,
  type RoomSettings,
  type Triple,
} from "@mystery-game/game";
import type {
  PrivateGameState,
  PublicGameState,
  ReplayResponse,
  RoomSummary,
} from "@mystery-game/contracts";
import { PresenceStore } from "../presence.store.js";
import { TurnClock } from "../clock/turn-clock.js";

const copyTriple = (t: Triple): Triple => ({ suspect: t.suspect, weapon: t.weapon, room: t.room });

const copySettings = (s: RoomSettings): RoomSummary["settings"] => ({
  accusationPlace: s.accusationPlace,
  accuseAfterSuggestion: s.accuseAfterSuggestion,
  suggestAfterStaying: s.suggestAfterStaying,
  turnTimeLimitSec: s.turnTimeLimitSec,
  disproveTimeLimitSec: s.disproveTimeLimitSec,
  roomCards: s.roomCards,
  autoNotes: s.autoNotes,
});

const copyLocation = (l: Location): PublicGameState["pawns"][number]["location"] =>
  l.kind === "room"
    ? { kind: "room", roomId: l.roomId }
    : { kind: "cell", position: { row: l.position.row, col: l.position.col } };

/**
 * The single place that decides visibility. Public state never contains the
 * envelope (unless FINISHED), any hand, or any revealed card id.
 */
@Injectable()
export class GameProjector {
  public constructor(
    @Inject(PresenceStore) private readonly presence: PresenceStore,
    @Inject(TurnClock) private readonly clock: TurnClock,
  ) {}

  public room(game: Game): RoomSummary {
    const last = game.lastResult;
    return {
      id: game.id,
      code: game.sessionId,
      hostId: game.hostId,
      maxPlayers: game.maxPlayers,
      phase: game.phase,
      players: game.players.map((p) => ({
        id: p.id,
        name: p.name,
        ...(p.characterId !== undefined ? { characterId: p.characterId } : {}),
        presence: this.presenceOf(game, p.id),
      })),
      lastResult: last
        ? {
            winnerId: last.winnerId,
            winnerName: last.winnerName,
            reason: last.reason,
            envelope: copyTriple(last.envelope),
          }
        : null,
      settings: copySettings(game.settings),
    };
  }

  public publicState(game: Game): PublicGameState | null {
    const play = game.play;
    if (!play || game.phase === "LOBBY") return null;
    const finished = game.phase === "FINISHED";
    const { turn } = play;
    return {
      gameId: game.id,
      status: finished ? "FINISHED" : "IN_PROGRESS",
      players: play.turnOrder.map((id) => {
        const player = game.players.find((p) => p.id === id);
        return {
          id,
          name: player?.name ?? "",
          characterId: player?.characterId ?? "red",
          cardCount: play.hands[id]?.length ?? 0,
          eliminated: play.eliminated.includes(id),
          presence: this.presenceOf(game, id),
        };
      }),
      turnOrder: [...play.turnOrder],
      turn: {
        playerId: turn.playerId,
        dice: turn.dice ? [turn.dice[0], turn.dice[1]] : null,
        hasMoved: turn.hasMoved,
        pendingSuggestion: turn.pendingSuggestion
          ? {
              suggesterId: turn.pendingSuggestion.suggesterId,
              suggestion: copyTriple(turn.pendingSuggestion.suggestion),
              disproverId: turn.pendingSuggestion.disproverId,
            }
          : null,
      },
      pawns: characterIds.map((characterId) => ({
        characterId,
        location: copyLocation(play.pawns[characterId]),
      })),
      weapons: weaponIds.map((weaponId) => ({ weaponId, roomId: play.weapons[weaponId] })),
      // Full history (the notebook deduces from it); seq = index in the log.
      events: play.events.map((event, seq) => ({
        seq,
        // Domain events are public by construction (no card ids); deep-copied via JSON.
        event: JSON.parse(JSON.stringify(event)) as PublicGameState["events"][number]["event"],
      })),
      winner: play.winner ? { playerId: play.winner.playerId, reason: play.winner.reason } : null,
      envelope: finished ? copyTriple(play.envelope) : null,
      settings: copySettings(game.settings),
      timer: finished ? null : this.clock.view(game.sessionId),
      // Which rooms hold a face-down card – never which card.
      roomsWithCards: roomIds.filter((r) => play.roomCards[r] !== undefined),
    };
  }

  public privateState(game: Game, playerId: PlayerId): PrivateGameState | null {
    const play = game.play;
    // Spectators (incl. players who switched role) never get private state.
    if (!play || game.phase === "LOBBY" || !play.turnOrder.includes(playerId)) return null;
    const hand = [...(play.hands[playerId] ?? [])];
    const pending = play.turn.pendingSuggestion;
    return {
      gameId: game.id,
      playerId,
      hand,
      availableActions: [...availableActions(game, playerId)],
      reachable: reachableFor(game, playerId).map(copyLocation),
      disproveRequest:
        pending && pending.disproverId === playerId
          ? {
              suggesterId: pending.suggesterId,
              suggestion: copyTriple(pending.suggestion),
              matchingCards: matchingCards(hand, pending.suggestion),
            }
          : null,
      seenCards: play.reveals
        .filter((r) => r.toPlayerId === playerId)
        .map((r) => ({ cardId: r.cardId, fromPlayerId: r.fromPlayerId })),
      envelope: this.isEliminated(play, playerId) ? copyTriple(play.envelope) : null,
      // Only cards in rooms this player's pawn has stood in.
      roomCards: visibleRoomCards(game, playerId),
    };
  }

  /**
   * The last finished game with everything revealed (FINISHED, or LOBBY before
   * the next start); null otherwise. The only exception to the privacy rules.
   */
  public replay(game: Game): ReplayResponse | null {
    const source = replaySource(game);
    if (!source) return null;
    const finished: Game = { ...game, phase: "FINISHED", play: source.play, players: source.players };
    const publicState = this.publicState(finished);
    if (!publicState) return null;
    const { hands, envelope, roomCards, frames } = buildReplay(source);
    return {
      game: publicState,
      hands: Object.fromEntries(Object.entries(hands).map(([id, cards]) => [id, [...cards]])),
      envelope: copyTriple(envelope),
      roomCards: roomIds.flatMap((roomId) => {
        const cardId = roomCards[roomId];
        return cardId ? [{ roomId, cardId }] : [];
      }),
      frames: frames.map((f) => ({
        pawns: characterIds.map((characterId) => ({ characterId, location: copyLocation(f.pawns[characterId]) })),
        weapons: weaponIds.map((weaponId) => ({ weaponId, roomId: f.weapons[weaponId] })),
        eliminated: [...f.eliminated],
        activePlayerId: f.activePlayerId,
        lastRoll: f.lastRoll ? [f.lastRoll[0], f.lastRoll[1]] : null,
        shownCardId: f.shownCardId,
        known: Object.fromEntries(Object.entries(f.known).map(([id, cards]) => [id, [...cards]])),
      })),
    };
  }

  /** Players who left the room during play stay away for good. */
  private presenceOf(game: Game, playerId: PlayerId): RoomSummary["players"][number]["presence"] {
    return game.left.includes(playerId) ? "away" : this.presence.status(game.sessionId, playerId);
  }

  private isEliminated(play: PlayState, playerId: PlayerId): boolean {
    return play.eliminated.includes(playerId);
  }
}
