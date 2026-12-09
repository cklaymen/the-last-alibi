import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  autoDisprove,
  isMember,
  isSpectator,
  removePlayer,
  reassignHost,
  removeSpectator,
  resolveAway,
  timeOutTurn,
  type Game,
  type PlayerId,
} from "@mystery-game/game";
import { AppError } from "../../shared/app-error.js";
import { parseOrThrow } from "../../shared/validation.js";
import { PresenceRegistry } from "../presence/index.js";
import { SESSION_REPOSITORY, type SessionRepository } from "../session/index.js";
import { TurnClock, type TimerKind } from "./clock/turn-clock.js";
import type { CommandDeps, CommandEffects, CommandHandler } from "./commands/index.js";
import {
  CONNECTION_CONTROL,
  GAME_NOTIFIER,
  type ConnectionControl,
  type GameNotifier,
} from "./notifier/game.notifier.js";
import { StatePublisher } from "./notifier/state.publisher.js";
import { GAME_REPOSITORY, type GameRepository } from "./repository/game.repository.js";
import { DiceQueue, RNG_FACTORY, type RngFactory } from "./rng.js";

/**
 * Orchestrates every change of a room: load → validate → domain → settle
 * (away rules, host on the end screen, away players leave the lobby) → save → publish. Also reacts to
 * presence changes (socket connect/disconnect, grace expiry).
 */
@Injectable()
export class GameService {
  private readonly deps: CommandDeps;

  public constructor(
    @Inject(GAME_REPOSITORY) private readonly games: GameRepository,
    @Inject(StatePublisher) private readonly publisher: StatePublisher,
    @Inject(RNG_FACTORY) rngFactory: RngFactory,
    @Inject(DiceQueue) diceQueue: DiceQueue,
    @Inject(PresenceRegistry) private readonly presence: PresenceRegistry,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(GAME_NOTIFIER) private readonly notifier: GameNotifier,
    @Inject(CONNECTION_CONTROL) private readonly connections: ConnectionControl,
    @Inject(TurnClock) private readonly clock: TurnClock,
  ) {
    this.deps = { newRng: rngFactory, diceQueue, newId: randomUUID };
  }

  public load(roomCode: string): Game {
    const game = this.games.get(roomCode);
    if (!game) throw new AppError("ROOM_NOT_FOUND");
    return game;
  }

  /** Players and spectators. */
  public hasMember(roomCode: string, playerId: PlayerId): boolean {
    const game = this.games.get(roomCode);
    return game ? isMember(game, playerId) : false;
  }

  public execute(
    roomCode: string,
    playerId: PlayerId,
    handler: CommandHandler,
    rawPayload: unknown,
  ): void {
    const payload = parseOrThrow(handler.schema, rawPayload);
    const game = this.load(roomCode);
    if (!handler.allowSpectator && isSpectator(game, playerId)) throw new AppError("NOT_A_PLAYER");
    const result = handler.execute(game, playerId, payload, this.deps);
    if (!result.ok) throw new AppError(result.code);
    // Unchanged game (e.g. same role again): nothing to broadcast.
    if (result.game !== game) this.commit(result.game);
    const effects: CommandEffects = { expel: (id) => this.expel(roomCode, id) };
    handler.afterCommit?.(payload, effects);
  }

  /** Applies the away rules, then saves and broadcasts. */
  public commit(game: Game): void {
    const { game: settled, removed } = this.settle(game);
    if (settled.players.length === 0 && settled.spectators.length === 0) {
      this.deleteRoom(settled.roomCode);
      return;
    }
    this.games.save(settled);
    this.clock.sync(settled, (kind, key) => this.timeout(settled.roomCode, kind, key));
    this.publisher.publish(settled);
    for (const id of removed) this.release(settled.roomCode, id);
  }

  /** A turn/disprove countdown expired; stale expiries (turn already changed) are ignored. */
  public timeout(roomCode: string, kind: TimerKind, key: string): void {
    if (!this.clock.isCurrent(roomCode, key)) return;
    const game = this.games.get(roomCode);
    const play = game?.play;
    if (!game || !play) return;
    const result =
      kind === "turn"
        ? timeOutTurn(game, play.turn.playerId)
        : autoDisprove(game, this.deps.newRng(), "timeout");
    if (result.ok) this.commit(result.game);
  }

  /** A member (player or spectator) was created over HTTP: they get the grace period to connect. */
  public playerJoined(roomCode: string, playerId: PlayerId): void {
    this.presence.expect(roomCode, playerId, () => this.graceExpired(roomCode, playerId));
  }

  public socketConnected(roomCode: string, playerId: PlayerId): void {
    const changed = this.presence.connected(roomCode, playerId);
    const game = this.games.get(roomCode);
    if (changed && game) this.publisher.publish(game);
  }

  public socketDisconnected(roomCode: string, playerId: PlayerId): void {
    const game = this.games.get(roomCode);
    // Removed / kicked members (or deleted rooms) are already forgotten.
    if (!game || !isMember(game, playerId)) return;
    const changed = this.presence.disconnected(roomCode, playerId, () =>
      this.graceExpired(roomCode, playerId),
    );
    if (changed) this.publisher.publish(game);
  }

  private graceExpired(roomCode: string, playerId: PlayerId): void {
    const game = this.games.get(roomCode);
    if (!game || !isMember(game, playerId)) {
      this.presence.forget(roomCode, playerId);
      return;
    }
    // Spectators leave in every phase; players only in the lobby (else they become away).
    if (isSpectator(game, playerId) || game.phase === "LOBBY") {
      const result = isSpectator(game, playerId)
        ? removeSpectator(game, playerId)
        : removePlayer(game, playerId);
      if (!result.ok) return;
      this.commit(result.game);
      this.release(roomCode, playerId);
      return;
    }
    if (this.presence.markAway(roomCode, playerId)) this.commit(game);
  }

  /**
   * IN_PROGRESS: resolveAway. FINISHED: an away host is replaced. LOBBY (e.g. after
   * room:new_game): away players are removed. Pure apart from the rng.
   */
  private settle(game: Game): { game: Game; removed: PlayerId[] } {
    const away = this.presence.away(game.roomCode);
    const removed: PlayerId[] = [];
    if (away.length === 0) return { game, removed };
    if (game.phase === "IN_PROGRESS") return { game: resolveAway(game, away, this.deps.newRng()), removed };
    if (game.phase === "FINISHED") return { game: reassignHost(game, away), removed };

    let current = game;
    for (const id of away) {
      const result = removePlayer(current, id);
      if (!result.ok) continue;
      current = result.game;
      removed.push(id);
    }
    return { game: current, removed };
  }

  /** Kicked by the host: tell their sockets, then drop them. */
  private expel(roomCode: string, playerId: PlayerId): void {
    this.notifier.toPlayer(playerId, "room:kicked");
    this.release(roomCode, playerId);
  }

  /** Forgets a player who is no longer in the room. */
  private release(roomCode: string, playerId: PlayerId): void {
    this.presence.forget(roomCode, playerId);
    this.sessions.deletePlayer(roomCode, playerId);
    this.connections.disconnectPlayer(playerId);
  }

  private deleteRoom(roomCode: string): void {
    const game = this.games.get(roomCode);
    this.games.delete(roomCode);
    this.clock.forget(roomCode);
    this.sessions.deleteRoom(roomCode);
    this.presence.forgetRoom(roomCode);
    for (const m of [...(game?.players ?? []), ...(game?.spectators ?? [])])
      this.connections.disconnectPlayer(m.id);
  }
}
