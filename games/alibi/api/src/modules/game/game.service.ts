import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  autoDisprove,
  resolveAway,
  timeOutTurn,
  type Game,
  type PlayerId,
} from "@mystery-game/game";
import { AppError } from "../../shared/app-error.js";
import { parseOrThrow } from "../../shared/validation.js";
import { TurnClock, type TimerKind } from "./clock/turn-clock.js";
import type { CommandDeps, CommandHandler } from "./commands/index.js";
import { CONNECTION_CONTROL, type ConnectionControl } from "./notifier/game.notifier.js";
import { StatePublisher } from "./notifier/state.publisher.js";
import { PresenceStore } from "./presence.store.js";
import { GAME_REPOSITORY, type GameRepository } from "./repository/game.repository.js";
import { DiceQueue, RNG_FACTORY, type RngFactory } from "./rng.js";

/**
 * Orchestrates every change of a session: load → validate → domain → settle
 * (away rules during play) → save → publish. Membership and presence come from
 * the platform (session API), commands from the game socket.
 */
@Injectable()
export class GameService {
  private readonly deps: CommandDeps;

  public constructor(
    @Inject(GAME_REPOSITORY) private readonly games: GameRepository,
    @Inject(StatePublisher) private readonly publisher: StatePublisher,
    @Inject(RNG_FACTORY) rngFactory: RngFactory,
    @Inject(DiceQueue) diceQueue: DiceQueue,
    @Inject(PresenceStore) private readonly presence: PresenceStore,
    @Inject(CONNECTION_CONTROL) private readonly connections: ConnectionControl,
    @Inject(TurnClock) private readonly clock: TurnClock,
  ) {
    this.deps = { newRng: rngFactory, diceQueue, newId: randomUUID };
  }

  public find(sessionId: string): Game | undefined {
    return this.games.get(sessionId);
  }

  public load(sessionId: string): Game {
    const game = this.games.get(sessionId);
    if (!game) throw new AppError("ROOM_NOT_FOUND");
    return game;
  }

  /** `isPlayer`: the token's role; spectators may send only `allowSpectator` commands. */
  public execute(
    sessionId: string,
    playerId: PlayerId,
    isPlayer: boolean,
    handler: CommandHandler,
    rawPayload: unknown,
  ): void {
    const payload = parseOrThrow(handler.schema, rawPayload);
    const game = this.load(sessionId);
    if (!handler.allowSpectator && !isPlayer) throw new AppError("NOT_A_PLAYER");
    const result = handler.execute(game, playerId, payload, this.deps);
    if (!result.ok) throw new AppError(result.code);
    if (result.game !== game) this.commit(result.game);
  }

  /** Applies the away rules, then saves and broadcasts. */
  public commit(game: Game): void {
    const settled =
      game.phase === "IN_PROGRESS"
        ? resolveAway(game, this.presence.away(game.sessionId), this.deps.newRng())
        : game;
    this.games.save(settled);
    this.clock.sync(settled, (kind, key) => this.timeout(settled.sessionId, kind, key));
    this.publisher.publish(settled);
  }

  /** A turn/disprove countdown expired; stale expiries (turn already changed) are ignored. */
  public timeout(sessionId: string, kind: TimerKind, key: string): void {
    if (!this.clock.isCurrent(sessionId, key)) return;
    const game = this.games.get(sessionId);
    const play = game?.play;
    if (!game || !play) return;
    const result =
      kind === "turn"
        ? timeOutTurn(game, play.turn.playerId)
        : autoDisprove(game, this.deps.newRng(), "timeout");
    if (result.ok) this.commit(result.game);
  }

  /** A player left the game (removed by the platform): forget them and close their sockets. */
  public release(sessionId: string, playerId: PlayerId): void {
    this.presence.forget(sessionId, playerId);
    this.connections.disconnectPlayer(playerId);
  }

  /** `session.closed`: the game is deleted and every socket of the session is closed. */
  public close(sessionId: string): void {
    this.games.delete(sessionId);
    this.clock.forget(sessionId);
    this.presence.forgetSession(sessionId);
    this.connections.disconnectSession(sessionId);
  }
}
