import { randomInt, randomUUID } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { RemoveReason } from "@party-games/game-sdk";
import {
  GAMES,
  gameIds,
  type GameId,
  type MemberRole,
  type RoomInfo,
  type RoomSessionResponse,
  type RoomSummary,
  type UpdateRoomSettingsRequest,
} from "@party-games/platform-contracts";
import { AppError } from "../../shared/app-error.js";
import { GamesClient } from "../games/index.js";
import { PresenceRegistry } from "../presence/index.js";
import { SESSION_REPOSITORY, type SessionRepository } from "../session/index.js";
import {
  changeGame,
  createRoom,
  findMember,
  isEmpty,
  isMember,
  isSpectator,
  joinRoom,
  kickMember,
  reassignHost,
  removeMember,
  renameMember,
  selectGame,
  setRole,
  updateSettings,
  type Member,
  type Room,
  type RoomResult,
} from "./domain/rooms.js";
import { RoomsNotifier } from "./rooms.notifier.js";
import { RoomsRepository } from "./rooms.repository.js";

const isRefusal = (err: unknown): err is AppError =>
  err instanceof AppError && (err.code === "GAME_FULL" || err.code === "GAME_ALREADY_STARTED");

/**
 * Rooms and their members (ADR-22). Every change: validate on the current room → ask the
 * game (session API) → apply to the then-current room → save, broadcast `room:state`.
 * The game decides who plays; the platform keeps only `room.game`, never the game's phase.
 */
@Injectable()
export class RoomsService {
  private readonly logger = new Logger(RoomsService.name);

  public constructor(
    @Inject(RoomsRepository) private readonly rooms: RoomsRepository,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(PresenceRegistry) private readonly presence: PresenceRegistry,
    @Inject(GamesClient) private readonly games: GamesClient,
    @Inject(RoomsNotifier) private readonly notifier: RoomsNotifier,
  ) {}

  // ── HTTP ────────────────────────────────────────────────────────────────

  /** Selects `game`, or else the only game of the catalog, right away. The host starts as a spectator. */
  public async create(playerName: string, requested?: GameId): Promise<RoomSessionResponse> {
    const host = { id: randomUUID(), name: playerName.trim() };
    const game = requested ?? (gameIds.length === 1 ? gameIds[0] : null);
    const room = createRoom(this.newCode(), host, game);
    if (game) await this.openSession(room, game);
    this.commit(room);
    this.expect(room.code, host.id);
    return this.response(room.code, host.id);
  }

  /** Always as a spectator; the member becomes a player in the game (`room:set_role`). */
  public join(playerName: string, code: string): RoomSessionResponse {
    const member = { id: randomUUID(), name: playerName.trim() };
    this.commit(unwrap(joinRoom(this.find(code), member)));
    this.expect(code, member.id);
    return this.response(code, member.id);
  }

  public info(code: string): RoomInfo {
    const room = this.find(code);
    return {
      code: room.code,
      game: room.game,
      playerCount: room.players.length,
      maxPlayers: room.game ? GAMES[room.game].maxPlayers : null,
    };
  }

  public restore(code: string, token: string | undefined): RoomSessionResponse {
    const session = token ? this.sessions.find(token) : undefined;
    const room = this.rooms.get(code);
    if (!session || session.roomCode !== code || !room || !isMember(room, session.playerId))
      throw new AppError("UNAUTHORIZED");
    return this.response(code, session.playerId);
  }

  /** The member behind a session token (socket handshake), or undefined. */
  public authenticate(token: string): { code: string; memberId: string } | undefined {
    const session = this.sessions.find(token);
    const room = session ? this.rooms.get(session.roomCode) : undefined;
    if (!session || !room || !isMember(room, session.playerId)) return undefined;
    return { code: session.roomCode, memberId: session.playerId };
  }

  public summary(code: string): RoomSummary {
    const room = this.find(code);
    const view = (m: Member) => ({ id: m.id, name: m.name, presence: this.presence.status(code, m.id) });
    return {
      code: room.code,
      hostId: room.hostId,
      game: room.game,
      players: room.players.map(view),
      spectators: room.spectators.map(view),
      settings: room.settings,
    };
  }

  // ── Socket commands ─────────────────────────────────────────────────────

  public async kick(code: string, byId: string, targetId: string): Promise<void> {
    const room = this.find(code);
    unwrap(kickMember(room, byId, targetId));
    if (room.game && !isSpectator(room, targetId)) await this.games.removePlayer(room.game, code, targetId, "kicked");
    this.commit(unwrap(kickMember(this.find(code), byId, targetId)));
    this.notifier.toMember(targetId, "room:kicked");
    this.release(code, targetId);
  }

  public rename(code: string, memberId: string, name: string): void {
    const room = unwrap(renameMember(this.find(code), memberId, name));
    this.commit(room);
    const member = findMember(room, memberId);
    if (room.game && member && !isSpectator(room, memberId))
      this.games.notify(room.game, code, { type: "player.renamed", playerId: memberId, nick: member.name });
  }

  public updateSettings(code: string, byId: string, patch: UpdateRoomSettingsRequest): void {
    this.commit(unwrap(updateSettings(this.find(code), byId, patch)));
  }

  /**
   * The game may refuse (spectator → player when full or started; player → spectator during play).
   * A member who left while the game was adding them is removed from the game again.
   */
  public async setRole(code: string, memberId: string, role: MemberRole): Promise<void> {
    const room = this.find(code);
    const changed = unwrap(setRole(room, memberId, role));
    if (changed === room) return;
    if (room.game) {
      if (role === "player") await this.games.addPlayer(room.game, code, this.sessionPlayer(room, memberId));
      else await this.games.removePlayer(room.game, code, memberId, "spectate");
    }
    try {
      this.commit(unwrap(setRole(this.find(code), memberId, role)));
    } catch (err) {
      if (room.game && role === "player" && this.rooms.get(code)?.game === room.game)
        await this.games.removePlayer(room.game, code, memberId, "left");
      throw err;
    }
    await this.sendToken(code, memberId);
  }

  /** Opens a game session; players join it in join order, refused ones become spectators. */
  public async selectGame(code: string, byId: string, game: GameId): Promise<void> {
    unwrap(selectGame(this.find(code), byId, game));
    const refused = await this.openSession(this.find(code), game);
    let room = unwrap(selectGame(this.find(code), byId, game));
    for (const id of refused) room = unwrap(setRole(room, id, "spectator"));
    this.commit(room);
    await this.sendTokens(code);
  }

  /** Closes the game session (waits for the game); everyone returns to the game picker. */
  public async changeGame(code: string, byId: string): Promise<void> {
    const room = this.find(code);
    unwrap(changeGame(room, byId));
    if (room.game) await this.games.closeSession(room.game, code);
    this.commit(unwrap(changeGame(this.find(code), byId)));
  }

  /**
   * A player who leaves a running game stays there as permanently away (the game's rule).
   * Returns the disconnect of the member's sockets, to run after the ack.
   */
  public async leave(code: string, memberId: string): Promise<() => void> {
    await this.remove(code, memberId, "left", false);
    return () => this.notifier.disconnectMember(memberId);
  }

  // ── Presence ────────────────────────────────────────────────────────────

  public async socketConnected(code: string, memberId: string): Promise<void> {
    if (this.presence.connected(code, memberId)) this.presenceChanged(code, memberId, "online");
    await this.sendToken(code, memberId);
  }

  public socketDisconnected(code: string, memberId: string): void {
    const room = this.rooms.get(code);
    // Removed / kicked members (or deleted rooms) are already forgotten.
    if (!room || !isMember(room, memberId)) return;
    const changed = this.presence.disconnected(code, memberId, () => void this.graceExpired(code, memberId));
    if (changed) this.presenceChanged(code, memberId, "offline");
  }

  /**
   * Without a game, and for spectators: removed from the room. A player with a game: the game
   * removes them in its setup phase (asked as `kicked`); during play it refuses and the player
   * becomes away (`player.presence`), which the game handles (turn skipped, card shown).
   * Until the member is back, the removal is asked again after every grace period (refused during
   * play, done once the game returns to setup; also retries a failed game API call).
   */
  private async graceExpired(code: string, memberId: string): Promise<void> {
    const room = this.rooms.get(code);
    if (!room || !isMember(room, memberId)) {
      this.presence.forget(code, memberId);
      return;
    }
    try {
      await this.remove(code, memberId, "kicked");
    } catch (err) {
      if (!isRefusal(err)) this.logger.warn(`removing ${memberId} from ${code} failed: ${String(err)}`);
      else if (this.presence.markAway(code, memberId)) this.presenceChanged(code, memberId, "away");
      // Ask again after another grace period: the game may be back in setup ("New game") or reachable again.
      this.expect(code, memberId);
    }
  }

  // ── Internals ───────────────────────────────────────────────────────────

  /** Removes a member; a player of a game is first removed from the game with `reason`. */
  private async remove(code: string, memberId: string, reason: RemoveReason, disconnect = true): Promise<void> {
    const room = this.find(code);
    unwrap(removeMember(room, memberId));
    if (room.game && !isSpectator(room, memberId)) await this.games.removePlayer(room.game, code, memberId, reason);
    this.commit(unwrap(removeMember(this.find(code), memberId)));
    this.release(code, memberId, disconnect);
  }

  /** Creates the session and adds the room's players; returns the refused ones. */
  private async openSession(room: Room, game: GameId): Promise<string[]> {
    await this.games.createSession(game, room.code, room.hostId);
    const refused: string[] = [];
    for (const player of room.players) {
      try {
        await this.games.addPlayer(game, room.code, { id: player.id, nick: player.name });
      } catch (err) {
        if (!isRefusal(err)) throw err;
        refused.push(player.id);
      }
    }
    return refused;
  }

  /** Host fallback for an away host, then save + broadcast; an empty room is deleted. */
  private commit(next: Room): void {
    const previous = this.rooms.get(next.code);
    const room = reassignHost(next, this.presence.away(next.code));
    if (isEmpty(room)) {
      this.deleteRoom(room);
      return;
    }
    this.rooms.save(room);
    this.notifier.toRoom(room.code, "room:state", this.summary(room.code));
    if (room.game && previous?.game === room.game && previous.hostId !== room.hostId)
      this.games.notify(room.game, room.code, { type: "host.changed", hostId: room.hostId });
  }

  private presenceChanged(code: string, memberId: string, status: "online" | "offline" | "away"): void {
    const room = this.rooms.get(code);
    if (!room) return;
    if (status === "away") this.commit(room);
    else this.notifier.toRoom(code, "room:state", this.summary(code));
    if (room.game && !isSpectator(room, memberId))
      this.games.notify(room.game, code, { type: "player.presence", playerId: memberId, status });
  }

  private deleteRoom(room: Room): void {
    if (room.game) this.games.notify(room.game, room.code, { type: "session.closed" });
    this.rooms.delete(room.code);
    this.sessions.deleteRoom(room.code);
    this.presence.forgetRoom(room.code);
  }

  /** Forgets a member who is no longer in the room and closes their sockets. */
  private release(code: string, memberId: string, disconnect = true): void {
    this.presence.forget(code, memberId);
    this.sessions.deletePlayer(code, memberId);
    if (disconnect) this.notifier.disconnectMember(memberId);
  }

  /** A member's game JWT (`game:token`) for the selected game, with their current role. */
  private async sendToken(code: string, memberId: string): Promise<void> {
    const room = this.rooms.get(code);
    const member = room && findMember(room, memberId);
    if (!room?.game || !member) return;
    const role: MemberRole = isSpectator(room, memberId) ? "spectator" : "player";
    const token = await this.games.token(room.game, code, member, role);
    this.notifier.toMember(memberId, "game:token", { game: room.game, role, token });
  }

  private async sendTokens(code: string): Promise<void> {
    const room = this.find(code);
    for (const m of [...room.players, ...room.spectators]) await this.sendToken(code, m.id);
  }

  private sessionPlayer(room: Room, memberId: string): { id: string; nick: string } {
    return { id: memberId, nick: findMember(room, memberId)?.name ?? "" };
  }

  private expect(code: string, memberId: string): void {
    this.presence.expect(code, memberId, () => void this.graceExpired(code, memberId));
  }

  private find(code: string): Room {
    const room = this.rooms.get(code);
    if (!room) throw new AppError("ROOM_NOT_FOUND");
    return room;
  }

  private response(code: string, memberId: string): RoomSessionResponse {
    const token = this.sessions.create({ roomCode: code, playerId: memberId });
    return { room: this.summary(code), session: { playerId: memberId, token } };
  }

  private newCode(): string {
    let code: string;
    do code = randomInt(100_000, 1_000_000).toString();
    while (this.rooms.get(code));
    return code;
  }
}

function unwrap(result: RoomResult): Room {
  if (!result.ok) throw new AppError(result.code);
  return result.room;
}

