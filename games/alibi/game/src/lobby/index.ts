import { fail, ok, type GameResult } from "../shared/result.js";
import {
  DEFAULT_ROOM_SETTINGS,
  type CharacterId,
  type Game,
  type GameId,
  type PlayerId,
  type RemoveReason,
  type RoomSettings,
  type SessionId,
} from "../shared/types.js";
import { isValidSettings } from "./settings.js";

export const MAX_PLAYERS = 6;

const isPlayer = (game: Game, id: PlayerId) => game.players.some((p) => p.id === id);

/**
 * New session in LOBBY without players (the platform adds them). The game id
 * starts as the session id; returnToLobby gives each next game a new one.
 */
export function createGame(sessionId: SessionId, hostId: PlayerId): Game {
  return {
    id: sessionId as string as GameId,
    sessionId,
    hostId,
    maxPlayers: MAX_PLAYERS,
    phase: "LOBBY",
    players: [],
    left: [],
    play: null,
    lastResult: null,
    lastPlay: null,
    settings: DEFAULT_ROOM_SETTINGS,
  };
}

/** Host changes the house rules in the lobby; omitted fields keep their value.
 * NOT_HOST | GAME_NOT_IN_LOBBY | INVALID_SETTINGS */
export function updateSettings(
  game: Game,
  byPlayerId: PlayerId,
  patch: Partial<RoomSettings>,
): GameResult {
  if (byPlayerId !== game.hostId) return fail("NOT_HOST");
  if (game.phase !== "LOBBY") return fail("GAME_NOT_IN_LOBBY");
  const settings: RoomSettings = { ...game.settings, ...patch };
  if (!isValidSettings(settings)) return fail("INVALID_SETTINGS");
  return ok({ ...game, settings });
}

/**
 * Adds a player at the end (join order). LOBBY only, at most `maxPlayers`.
 * An existing player leaves the game unchanged.
 * GAME_ALREADY_STARTED | GAME_FULL
 */
export function addPlayer(game: Game, player: { id: PlayerId; nick: string }): GameResult {
  if (game.phase !== "LOBBY") return fail("GAME_ALREADY_STARTED");
  if (isPlayer(game, player.id)) return ok(game);
  if (game.players.length >= game.maxPlayers) return fail("GAME_FULL");
  return ok({ ...game, players: [...game.players, { id: player.id, name: player.nick }] });
}

/**
 * LOBBY: removes the player for any reason (left, kicked, became a spectator,
 * away). IN_PROGRESS / FINISHED: `left` marks the player as permanently away;
 * other reasons are refused. The host is not changed (the platform sends it).
 * PLAYER_NOT_FOUND | GAME_ALREADY_STARTED
 */
export function removePlayer(game: Game, playerId: PlayerId, reason: RemoveReason): GameResult {
  if (!isPlayer(game, playerId)) return fail("PLAYER_NOT_FOUND");
  if (game.phase === "LOBBY") return ok({ ...game, players: game.players.filter((p) => p.id !== playerId) });
  if (reason !== "left") return fail("GAME_ALREADY_STARTED");
  if (game.left.includes(playerId)) return ok(game);
  return ok({ ...game, left: [...game.left, playerId] });
}

/** GAME_NOT_IN_LOBBY | PLAYER_NOT_FOUND | CHARACTER_TAKEN */
export function chooseCharacter(game: Game, playerId: PlayerId, characterId: CharacterId): GameResult {
  if (game.phase !== "LOBBY") return fail("GAME_NOT_IN_LOBBY");
  if (!isPlayer(game, playerId)) return fail("PLAYER_NOT_FOUND");
  if (game.players.some((p) => p.id !== playerId && p.characterId === characterId))
    return fail("CHARACTER_TAKEN");
  return ok({
    ...game,
    players: game.players.map((p) => (p.id === playerId ? { ...p, characterId } : p)),
  });
}

/** Any phase. PLAYER_NOT_FOUND */
export function renamePlayer(game: Game, playerId: PlayerId, name: string): GameResult {
  if (!isPlayer(game, playerId)) return fail("PLAYER_NOT_FOUND");
  const trimmed = name.trim();
  return ok({
    ...game,
    players: game.players.map((p) => (p.id === playerId ? { ...p, name: trimmed } : p)),
  });
}

/** The platform decides who hosts; the host may be a non-player (spectator). */
export function setHost(game: Game, hostId: PlayerId): Game {
  return game.hostId === hostId ? game : { ...game, hostId };
}

/**
 * A FINISHED game goes back to the LOBBY: same players and characters (minus
 * those who left during play), new game id, `lastResult` keeps winner +
 * envelope, `lastPlay` keeps the finished game for the replay until the next
 * start. Host only.
 * NOT_HOST | GAME_NOT_FINISHED
 */
export function returnToLobby(game: Game, byPlayerId: PlayerId, newId: GameId): GameResult {
  if (byPlayerId !== game.hostId) return fail("NOT_HOST");
  if (game.phase !== "FINISHED" || !game.play?.winner) return fail("GAME_NOT_FINISHED");
  const { winner, envelope } = game.play;
  return ok({
    ...game,
    id: newId,
    phase: "LOBBY",
    players: game.players.filter((p) => !game.left.includes(p.id)),
    left: [],
    play: null,
    lastPlay: { play: game.play, players: game.players },
    lastResult: {
      winnerId: winner.playerId,
      winnerName: game.players.find((p) => p.id === winner.playerId)?.name ?? "",
      reason: winner.reason,
      envelope,
    },
  });
}

/**
 * The host ends a running game: back to the LOBBY like `returnToLobby` (same players and
 * characters minus those who left, new game id) but without a result; `lastResult`/`lastPlay`
 * are cleared so an older game's summary is not mistaken for this one. Host only.
 * NOT_HOST | GAME_NOT_IN_PROGRESS
 */
export function endGame(game: Game, byPlayerId: PlayerId, newId: GameId): GameResult {
  if (byPlayerId !== game.hostId) return fail("NOT_HOST");
  if (game.phase !== "IN_PROGRESS") return fail("GAME_NOT_IN_PROGRESS");
  return ok({
    ...game,
    id: newId,
    phase: "LOBBY",
    players: game.players.filter((p) => !game.left.includes(p.id)),
    left: [],
    play: null,
    lastResult: null,
    lastPlay: null,
  });
}
