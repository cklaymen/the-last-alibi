import { nextPlayer } from "../shared/play.js";
import {
  characterIds,
  roomIds,
  weaponIds,
  type CardId,
  type CharacterId,
  type Envelope,
  type FinishedPlay,
  type Game,
  type GameEvent,
  type Location,
  type PlayerId,
  type RoomId,
  type WeaponId,
} from "../shared/types.js";

/** Board state after a step of the finished game, with everything revealed. */
export interface ReplayFrame {
  readonly pawns: Record<CharacterId, Location>;
  readonly weapons: Record<WeaponId, RoomId>;
  readonly eliminated: PlayerId[];
  /** Player whose turn it is after this step; null before `game_started`. */
  readonly activePlayerId: PlayerId | null;
  /** Dice rolled in the current turn so far; null until rolled (reset when the turn passes). */
  readonly lastRoll: readonly [number, number] | null;
  /** Card shown in this step (only on `card_shown` frames), else null. */
  readonly shownCardId: CardId | null;
  /** Per player: cards they knew at this step (own hand, cards shown to them, peeked room cards). */
  readonly known: Record<string, CardId[]>;
}

export interface Replay {
  readonly hands: Record<string, CardId[]>;
  readonly envelope: Envelope;
  readonly roomCards: Partial<Record<RoomId, CardId>>;
  /** frames[0] = initial state; frames[n] = state after events[n - 1]. */
  readonly frames: ReplayFrame[];
}

const cardOrder: readonly CardId[] = [...characterIds, ...weaponIds, ...roomIds];

/** The finished game a replay may be built from: FINISHED → current play, LOBBY → lastPlay, otherwise null. */
export function replaySource(game: Game): FinishedPlay | null {
  if (game.phase === "FINISHED" && game.play) return { play: game.play, players: game.players };
  if (game.phase === "LOBBY") return game.lastPlay;
  return null;
}

/** Folds the event log of a finished game into one frame per event (plus the initial one). */
export function buildReplay(source: FinishedPlay): Replay {
  const { play, players } = source;
  const characterOf = (id: PlayerId) => players.find((p) => p.id === id)?.characterId;
  const seated = play.turnOrder.flatMap((id) => {
    const characterId = characterOf(id);
    return characterId ? [{ id, characterId }] : [];
  });

  const knownSets: Record<string, Set<CardId>> = Object.fromEntries(
    play.turnOrder.map((id) => [id, new Set(play.hands[id] ?? [])]),
  );
  let revealIndex = 0;

  const snapshot = (base: Omit<ReplayFrame, "known">): ReplayFrame => {
    for (const { id, characterId } of seated) {
      const loc = base.pawns[characterId];
      const card = loc.kind === "room" ? play.roomCards[loc.roomId] : undefined;
      if (card) knownSets[id]?.add(card);
    }
    const known = Object.fromEntries(
      Object.entries(knownSets).map(([id, set]) => [id, cardOrder.filter((c) => set.has(c))]),
    );
    return { ...base, known };
  };

  const step = (prev: ReplayFrame, event: GameEvent): ReplayFrame => {
    const next = {
      pawns: prev.pawns,
      weapons: prev.weapons,
      eliminated: prev.eliminated,
      activePlayerId: prev.activePlayerId,
      lastRoll: prev.lastRoll,
      shownCardId: null as CardId | null,
    };
    const movePawn = (playerId: PlayerId, to: Location) => {
      const c = characterOf(playerId);
      if (c) next.pawns = { ...next.pawns, [c]: to };
    };
    switch (event.type) {
      case "game_started":
        next.activePlayerId = event.firstPlayerId;
        break;
      case "rolled":
        next.lastRoll = event.dice;
        break;
      case "turn_ended":
      case "turn_skipped":
      case "turn_timed_out":
        next.activePlayerId = nextPlayer({ ...play, eliminated: next.eliminated }, event.playerId);
        next.lastRoll = null;
        break;
      case "moved":
        movePawn(event.playerId, event.to);
        break;
      case "passage_used":
        movePawn(event.playerId, { kind: "room", roomId: event.to });
        break;
      case "suggested": {
        const { suspect, weapon, room } = event.suggestion;
        next.pawns = { ...next.pawns, [suspect]: { kind: "room", roomId: room } };
        next.weapons = { ...next.weapons, [weapon]: room };
        break;
      }
      case "accused":
        if (!event.correct) next.eliminated = [...next.eliminated, event.playerId];
        break;
      case "card_shown": {
        const reveal = play.reveals[revealIndex++];
        next.shownCardId = reveal?.cardId ?? null;
        if (reveal) knownSets[event.toPlayerId]?.add(reveal.cardId);
        break;
      }
      default:
        break;
    }
    return snapshot(next);
  };

  const first = snapshot({
    pawns: { ...play.initial.pawns },
    weapons: { ...play.initial.weapons },
    eliminated: [],
    activePlayerId: null,
    lastRoll: null,
    shownCardId: null,
  });
  const frames = [first];
  for (const event of play.events) frames.push(step(frames[frames.length - 1] as ReplayFrame, event));

  return {
    hands: Object.fromEntries(Object.entries(play.hands).map(([id, hand]) => [id, [...hand]])),
    envelope: play.envelope,
    roomCards: { ...play.roomCards },
    frames,
  };
}
