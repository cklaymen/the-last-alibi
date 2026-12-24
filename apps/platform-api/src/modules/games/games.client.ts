import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  gameRefusalCodes,
  signGameToken,
  type MemberRole,
  type RemoveReason,
  type SessionEvent,
  type SessionPlayer,
} from "@party-games/game-sdk";
import type { GameId } from "@party-games/platform-contracts";
import { AppError } from "../../shared/app-error.js";

export interface GamesOptions {
  /** Shared with the game APIs (bearer for platform calls, HS256 key of member JWTs). */
  readonly platformSecret: string;
  /** Base URL of each game API (env `GAME_API_URL_<ID>`), e.g. `http://alibi-api:3000`. */
  readonly apiUrls: Readonly<Record<GameId, string>>;
}

export const GAMES_OPTIONS = Symbol("GAMES_OPTIONS");

type Refusal = (typeof gameRefusalCodes)[number];
const isRefusal = (code: unknown): code is Refusal => gameRefusalCodes.includes(code as Refusal);

/** HTTP client of the game session API (`@party-games/game-sdk`, ADR-22) + member tokens. */
@Injectable()
export class GamesClient {
  private readonly logger = new Logger(GamesClient.name);

  public constructor(@Inject(GAMES_OPTIONS) private readonly options: GamesOptions) {}

  public async createSession(game: GameId, sessionId: string, hostId: string): Promise<void> {
    await this.call(game, "POST", "/sessions", { sessionId, hostId });
  }

  /** Throws AppError(GAME_FULL | GAME_ALREADY_STARTED) when the game refuses. */
  public async addPlayer(game: GameId, sessionId: string, player: SessionPlayer): Promise<void> {
    await this.call(game, "POST", `/sessions/${enc(sessionId)}/players`, player);
  }

  /** Throws AppError(GAME_ALREADY_STARTED) when the game refuses; an unknown player is fine. */
  public async removePlayer(game: GameId, sessionId: string, playerId: string, reason: RemoveReason): Promise<void> {
    const path = `/sessions/${enc(sessionId)}/players/${enc(playerId)}?reason=${reason}`;
    await this.call(game, "DELETE", path, undefined, [404]);
  }

  /** Fire-and-forget: failures are only logged (the game ignores events of closed sessions). */
  public notify(game: GameId, sessionId: string, event: SessionEvent): void {
    this.call(game, "POST", `/sessions/${enc(sessionId)}/events`, event).catch((err: unknown) =>
      this.logger.warn(`event ${event.type} for ${sessionId} failed: ${String(err)}`),
    );
  }

  /** Ends the session and waits for the game, so a new session with the same id cannot race it; failures are only logged. */
  public async closeSession(game: GameId, sessionId: string): Promise<void> {
    await this.call(game, "POST", `/sessions/${enc(sessionId)}/events`, { type: "session.closed" }).catch((err: unknown) =>
      this.logger.warn(`session.closed for ${sessionId} failed: ${String(err)}`),
    );
  }

  /** The member's JWT for the game API. */
  public token(game: GameId, sessionId: string, member: { id: string; name: string }, role: MemberRole): Promise<string> {
    return signGameToken(
      { sub: member.id, nick: member.name, role, sessionId, game },
      this.options.platformSecret,
    );
  }

  private async call(
    game: GameId,
    method: "POST" | "DELETE",
    path: string,
    body?: unknown,
    okStatuses: number[] = [],
  ): Promise<void> {
    let res: Response;
    try {
      res = await fetch(`${this.options.apiUrls[game]}/games/${game}/api${path}`, {
        method,
        headers: {
          authorization: `Bearer ${this.options.platformSecret}`,
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (err) {
      this.logger.error(`${method} ${path} on ${game} failed: ${String(err)}`);
      throw new AppError("INTERNAL");
    }
    if (res.ok || okStatuses.includes(res.status)) return;
    const { code } = ((await res.json().catch(() => ({}))) ?? {}) as { code?: unknown };
    if (res.status === 409 && isRefusal(code)) throw new AppError(code);
    this.logger.error(`${method} ${path} on ${game}: ${res.status} ${String(code)}`);
    throw new AppError("INTERNAL");
  }
}

const enc = encodeURIComponent;
