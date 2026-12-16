// Copied in batch 07 / P3 from games/alibi/game (room rules removed from the game domain).
// Not compiled yet: P6 adapts it to the platform room model (imports, types, error codes).
import { fail, ok, type GameResult } from "../shared/result.js";
import {
  DEFAULT_ROOM_SETTINGS,
  type CharacterId,
  type Game,
  type GameId,
  type MemberRole,
  type Player,
  type PlayerId,
  type RoomCode,
  type RoomSettings,
} from "../shared/types.js";
import { isValidSettings } from "./settings.js";

export const MAX_PLAYERS = 6;
export const MAX_SPECTATORS = 20;

const normalize = (name: string) => name.trim().toLocaleLowerCase();
const members = (game: Game) => [...game.players, ...game.spectators];

export const isSpectator = (game: Game, id: PlayerId): boolean =>
  game.spectators.some((s) => s.id === id);

export const isMember = (game: Game, id: PlayerId): boolean =>
  members(game).some((m) => m.id === id);

/** True if another member (player or spectator) already uses `name` (case-insensitive, trimmed). */
export function isNameTaken(game: Game, name: string, exceptId?: PlayerId): boolean {
  return members(game).some((p) => p.id !== exceptId && normalize(p.name) === normalize(name));
}

/** New room in LOBBY with the host as the only player (max 6 players). */
export function createGame(id: GameId, code: RoomCode, host: Player): Game {
  return {
    id,
    roomCode: code,
    hostId: host.id,
    maxPlayers: MAX_PLAYERS,
    phase: "LOBBY",
    players: [host],
    spectators: [],
    play: null,
    lastResult: null,
    lastPlay: null,
    settings: DEFAULT_ROOM_SETTINGS,
  };
}

/** Room fields the host may change in any phase; the house rules change only in the lobby. */
const ROOM_FIELDS: readonly (keyof RoomSettings)[] = ["visibility", "allowSpectators"];

/**
 * Host changes settings; omitted fields keep their value. Outside the lobby only
 * the room fields (visibility, spectators) may change.
 * NOT_HOST | GAME_NOT_IN_LOBBY | INVALID_SETTINGS
 */
export function updateSettings(
  game: Game,
  byPlayerId: PlayerId,
  patch: Partial<RoomSettings>,
): GameResult {
  if (byPlayerId !== game.hostId) return fail("NOT_HOST");
  if (game.phase !== "LOBBY" && Object.keys(patch).some((k) => !ROOM_FIELDS.includes(k as keyof RoomSettings)))
    return fail("GAME_NOT_IN_LOBBY");
  const settings: RoomSettings = { ...game.settings, ...patch };
  if (!isValidSettings(settings)) return fail("INVALID_SETTINGS");
  return ok({ ...game, settings });
}

/** GAME_NOT_IN_LOBBY | PLAYER_ALREADY_JOINED | GAME_FULL | NAME_TAKEN */
export function joinGame(game: Game, player: Player): GameResult {
  if (game.phase !== "LOBBY") return fail("GAME_NOT_IN_LOBBY");
  if (isMember(game, player.id)) return fail("PLAYER_ALREADY_JOINED");
  if (game.players.length >= game.maxPlayers) return fail("GAME_FULL");
  if (isNameTaken(game, player.name)) return fail("NAME_TAKEN");
  return ok({ ...game, players: [...game.players, player] });
}

/**
 * LOBBY: always; IN_PROGRESS: only with `settings.allowSpectators`; FINISHED: never.
 * GAME_NOT_IN_LOBBY | SPECTATORS_DISABLED | PLAYER_ALREADY_JOINED | GAME_FULL | NAME_TAKEN
 */
export function joinAsSpectator(game: Game, member: Player): GameResult {
  if (game.phase === "FINISHED") return fail("GAME_NOT_IN_LOBBY");
  if (game.phase === "IN_PROGRESS" && !game.settings.allowSpectators)
    return fail("SPECTATORS_DISABLED");
  if (isMember(game, member.id)) return fail("PLAYER_ALREADY_JOINED");
  if (game.spectators.length >= MAX_SPECTATORS) return fail("GAME_FULL");
  if (isNameTaken(game, member.name)) return fail("NAME_TAKEN");
  return ok({ ...game, spectators: [...game.spectators, { id: member.id, name: member.name }] });
}

/**
 * LOBBY only. Player → spectator drops the character; spectator → player needs a free seat.
 * The host keeps the host role. Same role = unchanged game.
 * GAME_NOT_IN_LOBBY | PLAYER_NOT_FOUND | GAME_FULL
 */
export function setRole(game: Game, memberId: PlayerId, role: MemberRole): GameResult {
  if (game.phase !== "LOBBY") return fail("GAME_NOT_IN_LOBBY");
  const player = game.players.find((p) => p.id === memberId);
  const spectator = game.spectators.find((s) => s.id === memberId);
  if (player) {
    if (role === "player") return ok(game);
    return ok({
      ...game,
      players: game.players.filter((p) => p.id !== memberId),
      spectators: [...game.spectators, { id: player.id, name: player.name }],
    });
  }
  if (!spectator) return fail("PLAYER_NOT_FOUND");
  if (role === "spectator") return ok(game);
  if (game.players.length >= game.maxPlayers) return fail("GAME_FULL");
  return ok({
    ...game,
    players: [...game.players, spectator],
    spectators: game.spectators.filter((s) => s.id !== memberId),
  });
}

/** New host when `leaving` goes: first remaining player, else first remaining spectator. */
function nextHost(game: Game, leaving: PlayerId): PlayerId {
  if (game.hostId !== leaving) return game.hostId;
  return members(game).find((m) => m.id !== leaving)?.id ?? game.hostId;
}

/** Removes a spectator (left, kicked or away) in any phase. PLAYER_NOT_FOUND */
export function removeSpectator(game: Game, memberId: PlayerId): GameResult {
  if (!isSpectator(game, memberId)) return fail("PLAYER_NOT_FOUND");
  return ok({
    ...game,
    spectators: game.spectators.filter((s) => s.id !== memberId),
    hostId: nextHost(game, memberId),
  });
}

/** GAME_NOT_IN_LOBBY | PLAYER_NOT_FOUND | CHARACTER_TAKEN */
export function chooseCharacter(game: Game, playerId: PlayerId, characterId: CharacterId): GameResult {
  if (game.phase !== "LOBBY") return fail("GAME_NOT_IN_LOBBY");
  if (!game.players.some((p) => p.id === playerId)) return fail("PLAYER_NOT_FOUND");
  if (game.players.some((p) => p.id !== playerId && p.characterId === characterId))
    return fail("CHARACTER_TAKEN");
  return ok({
    ...game,
    players: game.players.map((p) => (p.id === playerId ? { ...p, characterId } : p)),
  });
}

/** Any phase, players and spectators. PLAYER_NOT_FOUND | NAME_TAKEN (another member has it). */
export function renamePlayer(game: Game, playerId: PlayerId, name: string): GameResult {
  if (!isMember(game, playerId)) return fail("PLAYER_NOT_FOUND");
  const trimmed = name.trim();
  if (isNameTaken(game, trimmed, playerId)) return fail("NAME_TAKEN");
  const rename = (p: Player) => (p.id === playerId ? { ...p, name: trimmed } : p);
  return ok({
    ...game,
    players: game.players.map(rename),
    spectators: game.spectators.map(rename),
  });
}

/**
 * Removes a player from the LOBBY (left or kicked). If the host leaves, the
 * longest-present remaining player becomes host, else the first spectator.
 * The room may become empty.
 * GAME_NOT_IN_LOBBY | PLAYER_NOT_FOUND
 */
export function removePlayer(game: Game, playerId: PlayerId): GameResult {
  if (game.phase !== "LOBBY") return fail("GAME_NOT_IN_LOBBY");
  if (!game.players.some((p) => p.id === playerId)) return fail("PLAYER_NOT_FOUND");
  const players = game.players.filter((p) => p.id !== playerId);
  return ok({ ...game, players, hostId: nextHost(game, playerId) });
}

/**
 * Host removes another member: a spectator in any phase, a player only in LOBBY.
 * NOT_HOST | CANNOT_KICK_SELF | GAME_NOT_IN_LOBBY | PLAYER_NOT_FOUND
 */
export function kickPlayer(game: Game, byPlayerId: PlayerId, targetId: PlayerId): GameResult {
  if (byPlayerId !== game.hostId) return fail("NOT_HOST");
  if (byPlayerId === targetId) return fail("CANNOT_KICK_SELF");
  if (isSpectator(game, targetId)) return removeSpectator(game, targetId);
  return removePlayer(game, targetId);
}

/**
 * A FINISHED game goes back to the LOBBY of the same room: same players and
 * characters, new game id, `lastResult` keeps winner + envelope, `lastPlay`
 * keeps the finished game for the replay until the next start. Host only.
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
 * When the host is in `absent`, the first present player becomes host, else the
 * first present spectator; otherwise (or when nobody is present) unchanged.
 */
export function reassignHost(game: Game, absent: readonly PlayerId[]): Game {
  if (!absent.includes(game.hostId)) return game;
  const next = members(game).find((m) => !absent.includes(m.id));
  return next ? { ...game, hostId: next.id } : game;
}
