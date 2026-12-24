import { Inject, Injectable } from "@nestjs/common";
import type { ReplayResponse } from "@mystery-game/contracts";
import {
  addPlayer,
  createGame,
  playerId as toPlayerId,
  removePlayer,
  renamePlayer,
  sessionId as toSessionId,
  setHost,
} from "@mystery-game/game";
import type { RemoveReason, SessionEvent, SessionPlayer } from "@party-games/game-sdk";
import { AppError } from "../../shared/app-error.js";
import { AuthService } from "../auth/index.js";
import { GameProjector, GameService, PresenceStore } from "../game/index.js";

/** The platform side of a session (ADR-22): membership, presence, host, closing. */
@Injectable()
export class SessionsService {
  public constructor(
    @Inject(GameService) private readonly games: GameService,
    @Inject(PresenceStore) private readonly presence: PresenceStore,
    @Inject(GameProjector) private readonly projector: GameProjector,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  /** Idempotent: an existing session is kept as it is. */
  public create(sessionId: string, hostId: string): void {
    if (this.games.find(sessionId)) return;
    this.games.commit(createGame(toSessionId(sessionId), toPlayerId(hostId)));
  }

  /** GAME_FULL | GAME_ALREADY_STARTED (the platform makes the member a spectator). */
  public addPlayer(sessionId: string, player: SessionPlayer): void {
    const game = this.games.load(sessionId);
    const result = addPlayer(game, { id: toPlayerId(player.id), nick: player.nick });
    if (!result.ok) throw new AppError(result.code);
    if (result.game !== game) this.games.commit(result.game);
  }

  /** Setup: removed for any reason. Play: `left` = permanently away, others GAME_ALREADY_STARTED. */
  public removePlayer(sessionId: string, playerId: string, reason: RemoveReason): void {
    const id = toPlayerId(playerId);
    const result = removePlayer(this.games.load(sessionId), id, reason);
    if (!result.ok) throw new AppError(result.code);
    this.games.commit(result.game);
    this.games.release(sessionId, id);
  }

  /** Events for an unknown (e.g. already closed) session are ignored. */
  public apply(sessionId: string, event: SessionEvent): void {
    const game = this.games.find(sessionId);
    if (!game) return;
    switch (event.type) {
      case "player.presence":
        if (!game.players.some((p) => p.id === event.playerId)) return;
        this.presence.set(sessionId, event.playerId, event.status);
        // Away during play → resolveAway (turn skipped, card shown); back online → normal turns.
        this.games.commit(game);
        return;
      case "player.renamed": {
        const result = renamePlayer(game, toPlayerId(event.playerId), event.nick);
        if (result.ok) this.games.commit(result.game);
        return;
      }
      case "host.changed":
        this.games.commit(setHost(game, toPlayerId(event.hostId)));
        return;
      case "session.closed":
        this.games.close(sessionId);
        return;
    }
  }

  /** Any member (player or spectator) of the session; only for a finished game. */
  public async replay(sessionId: string, token: string | undefined): Promise<ReplayResponse> {
    const claims = await this.auth.verifyMember(token);
    if (claims.sessionId !== sessionId) throw new AppError("UNAUTHORIZED");
    const replay = this.projector.replay(this.games.load(sessionId));
    if (!replay) throw new AppError("REPLAY_NOT_AVAILABLE");
    return replay;
  }
}
