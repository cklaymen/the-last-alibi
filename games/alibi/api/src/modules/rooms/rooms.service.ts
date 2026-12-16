import { randomInt, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type {
  MemberRole,
  ReplayResponse,
  RoomInfo,
  RoomSessionResponse,
} from "@mystery-game/contracts";
import {
  createGame,
  gameId,
  isMember,
  joinAsSpectator,
  joinGame,
  playerId as toPlayerId,
  roomCode as toRoomCode,
  type Game,
  type PlayerId,
} from "@mystery-game/game";
import { AppError } from "../../shared/app-error.js";
import { GAME_REPOSITORY, GameProjector, GameService, type GameRepository } from "../game/index.js";
import { SESSION_REPOSITORY, type SessionRepository } from "../session/index.js";

@Injectable()
export class RoomsService {
  public constructor(
    @Inject(GAME_REPOSITORY) private readonly games: GameRepository,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(GameProjector) private readonly projector: GameProjector,
    @Inject(GameService) private readonly gameService: GameService,
  ) {}

  public create(playerName: string): RoomSessionResponse {
    const code = this.newCode();
    const hostId = toPlayerId(randomUUID());
    const game = createGame(gameId(randomUUID()), toRoomCode(code), {
      id: hostId,
      name: playerName.trim(),
    });
    this.games.save(game);
    this.gameService.playerJoined(code, hostId);
    return this.response(game, hostId);
  }

  public join(playerName: string, roomCode: string, role: MemberRole): RoomSessionResponse {
    const game = this.find(roomCode);
    const member = { id: toPlayerId(randomUUID()), name: playerName.trim() };
    const result = role === "spectator" ? joinAsSpectator(game, member) : joinGame(game, member);
    if (!result.ok) throw new AppError(result.code);
    this.gameService.commit(result.game);
    this.gameService.playerJoined(game.roomCode, member.id);
    return this.response(result.game, member.id);
  }

  public info(roomCode: string): RoomInfo {
    const game = this.find(roomCode);
    return {
      code: game.roomCode,
      phase: game.phase,
      playerCount: game.players.length,
      maxPlayers: game.maxPlayers,
      allowSpectators: game.settings.allowSpectators,
    };
  }

  public restore(roomCode: string, token: string | undefined): RoomSessionResponse {
    const { game, playerId, token: valid } = this.authorize(roomCode, token);
    return { room: this.projector.room(game), session: { playerId, token: valid } };
  }

  /** Any member (player or spectator) of the room; only for a finished game. */
  public replay(roomCode: string, token: string | undefined): ReplayResponse {
    const { game } = this.authorize(roomCode, token);
    const replay = this.projector.replay(game);
    if (!replay) throw new AppError("REPLAY_NOT_AVAILABLE");
    return replay;
  }

  /** The member behind a session token of this room (UNAUTHORIZED otherwise). */
  private authorize(
    roomCode: string,
    token: string | undefined,
  ): { game: Game; playerId: PlayerId; token: string } {
    const session = token ? this.sessions.find(token) : undefined;
    if (!session || session.roomCode !== roomCode || !token) throw new AppError("UNAUTHORIZED");
    const game = this.find(roomCode);
    if (!isMember(game, session.playerId)) throw new AppError("UNAUTHORIZED");
    return { game, playerId: session.playerId, token };
  }

  private find(roomCode: string): Game {
    const game = this.games.get(roomCode);
    if (!game) throw new AppError("ROOM_NOT_FOUND");
    return game;
  }

  private response(game: Game, playerId: PlayerId): RoomSessionResponse {
    const token = this.sessions.create({ roomCode: game.roomCode, playerId });
    return { room: this.projector.room(game), session: { playerId, token } };
  }

  private newCode(): string {
    let code: string;
    do code = randomInt(100_000, 1_000_000).toString();
    while (this.games.get(code));
    return code;
  }
}
