// Pure room rules (moved from the alibi domain in batch 07, ADR-22). The player limit and
// "may this player still join or leave" are the game's decision (asked over the session API).
import {
  DEFAULT_ROOM_SETTINGS,
  roomVisibilities,
  type ErrorCode,
  type GameId,
  type MemberRole,
  type RoomSettings,
  type UpdateRoomSettingsRequest,
} from "@party-games/platform-contracts";

export const MAX_SPECTATORS = 20;

export interface Member {
  readonly id: string;
  readonly name: string;
}

export interface Room {
  readonly code: string;
  readonly hostId: string;
  /** Selected game; the game's own phase is never stored here. */
  readonly game: GameId | null;
  /** In join order. */
  readonly players: readonly Member[];
  readonly spectators: readonly Member[];
  readonly settings: RoomSettings;
}

export type RoomResult = { ok: true; room: Room } | { ok: false; code: ErrorCode };

const ok = (room: Room): RoomResult => ({ ok: true, room });
const fail = (code: ErrorCode): RoomResult => ({ ok: false, code });

const normalize = (name: string) => name.trim().toLocaleLowerCase();
const members = (room: Room) => [...room.players, ...room.spectators];

export const isSpectator = (room: Room, id: string): boolean => room.spectators.some((s) => s.id === id);
export const isMember = (room: Room, id: string): boolean => members(room).some((m) => m.id === id);
export const isEmpty = (room: Room): boolean => room.players.length === 0 && room.spectators.length === 0;
export const findMember = (room: Room, id: string): Member | undefined => members(room).find((m) => m.id === id);

/** True if another member (player or spectator) already uses `name` (case-insensitive, trimmed). */
export function isNameTaken(room: Room, name: string, exceptId?: string): boolean {
  return members(room).some((m) => m.id !== exceptId && normalize(m.name) === normalize(name));
}

/** New room with the host as the only player. */
export function createRoom(code: string, host: Member, game: GameId | null): Room {
  return { code, hostId: host.id, game, players: [host], spectators: [], settings: DEFAULT_ROOM_SETTINGS };
}

/**
 * Players are not limited here (the game accepts or refuses them). Spectators: max 20, and once a
 * game is selected only with `allowSpectators`.
 * PLAYER_ALREADY_JOINED | NAME_TAKEN | SPECTATORS_DISABLED | GAME_FULL
 */
export function joinRoom(room: Room, member: Member, role: MemberRole): RoomResult {
  if (isMember(room, member.id)) return fail("PLAYER_ALREADY_JOINED");
  if (isNameTaken(room, member.name)) return fail("NAME_TAKEN");
  if (role === "player") return ok({ ...room, players: [...room.players, member] });
  if (room.game && !room.settings.allowSpectators) return fail("SPECTATORS_DISABLED");
  if (room.spectators.length >= MAX_SPECTATORS) return fail("GAME_FULL");
  return ok({ ...room, spectators: [...room.spectators, member] });
}

/** Moves a member between players and spectators (host stays host). Same role = unchanged. PLAYER_NOT_FOUND */
export function setRole(room: Room, memberId: string, role: MemberRole): RoomResult {
  const member = findMember(room, memberId);
  if (!member) return fail("PLAYER_NOT_FOUND");
  if (isSpectator(room, memberId) === (role === "spectator")) return ok(room);
  const players = room.players.filter((p) => p.id !== memberId);
  const spectators = room.spectators.filter((s) => s.id !== memberId);
  return role === "player"
    ? ok({ ...room, players: [...players, member], spectators })
    : ok({ ...room, players, spectators: [...spectators, member] });
}

/** Any member. PLAYER_NOT_FOUND | NAME_TAKEN */
export function renameMember(room: Room, memberId: string, name: string): RoomResult {
  if (!isMember(room, memberId)) return fail("PLAYER_NOT_FOUND");
  const trimmed = name.trim();
  if (isNameTaken(room, trimmed, memberId)) return fail("NAME_TAKEN");
  const rename = (m: Member) => (m.id === memberId ? { ...m, name: trimmed } : m);
  return ok({ ...room, players: room.players.map(rename), spectators: room.spectators.map(rename) });
}

/**
 * Removes a member (left, kicked or away). If the host goes, the first remaining player
 * becomes host, else the first spectator. The room may become empty. PLAYER_NOT_FOUND
 */
export function removeMember(room: Room, memberId: string): RoomResult {
  if (!isMember(room, memberId)) return fail("PLAYER_NOT_FOUND");
  const hostId =
    room.hostId === memberId ? (members(room).find((m) => m.id !== memberId)?.id ?? room.hostId) : room.hostId;
  return ok({
    ...room,
    hostId,
    players: room.players.filter((p) => p.id !== memberId),
    spectators: room.spectators.filter((s) => s.id !== memberId),
  });
}

/** Host removes another member. NOT_HOST | CANNOT_KICK_SELF | PLAYER_NOT_FOUND */
export function kickMember(room: Room, byId: string, targetId: string): RoomResult {
  if (byId !== room.hostId) return fail("NOT_HOST");
  if (byId === targetId) return fail("CANNOT_KICK_SELF");
  return removeMember(room, targetId);
}

/** Host only, any time; omitted fields keep their value. NOT_HOST | INVALID_SETTINGS */
export function updateSettings(room: Room, byId: string, patch: UpdateRoomSettingsRequest): RoomResult {
  if (byId !== room.hostId) return fail("NOT_HOST");
  const settings = { ...room.settings, ...patch };
  const valid =
    (roomVisibilities as readonly unknown[]).includes(settings.visibility) &&
    typeof settings.allowSpectators === "boolean";
  return valid ? ok({ ...room, settings: settings as RoomSettings }) : fail("INVALID_SETTINGS");
}

/** Host only, while no game is selected. NOT_HOST | GAME_ALREADY_SELECTED */
export function selectGame(room: Room, byId: string, game: GameId): RoomResult {
  if (byId !== room.hostId) return fail("NOT_HOST");
  if (room.game) return fail("GAME_ALREADY_SELECTED");
  return ok({ ...room, game });
}

/** Host only: back to the game picker. NOT_HOST */
export function changeGame(room: Room, byId: string): RoomResult {
  if (byId !== room.hostId) return fail("NOT_HOST");
  return ok({ ...room, game: null });
}

/**
 * When the host is in `absent`, the first present player becomes host, else the
 * first present spectator; otherwise (or when nobody is present) unchanged.
 */
export function reassignHost(room: Room, absent: readonly string[]): Room {
  if (!absent.includes(room.hostId)) return room;
  const next = members(room).find((m) => !absent.includes(m.id));
  return next ? { ...room, hostId: next.id } : room;
}
