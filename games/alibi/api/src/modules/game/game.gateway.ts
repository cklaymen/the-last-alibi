import { Inject, Logger } from "@nestjs/common";
import { WebSocketGateway, type OnGatewayConnection, type OnGatewayInit } from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
import { playerId as toPlayerId } from "@mystery-game/game";
import type { MemberRole } from "@party-games/game-sdk";
import { ackError, ackOk, splitArgs } from "../../shared/ack.js";
import { AuthService } from "../auth/index.js";
import { commandHandlers } from "./commands/index.js";
import { GameService } from "./game.service.js";
import { playerChannel, sessionChannel, SocketServerRef } from "./notifier/game.notifier.js";
import { GameProjector } from "./projection/game.projector.js";

interface SocketData {
  sessionId: string;
  playerId: string;
  role: MemberRole;
}

/**
 * Transport only: authenticates sockets with the platform-signed JWT, parses
 * commands and sends acks. Presence is reported by the platform, not derived here.
 */
@WebSocketGateway({
  path: "/games/alibi/socket.io",
  cors: { origin: process.env.WEB_ORIGIN ?? "http://localhost:5173" },
})
export class GameGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(GameGateway.name);

  public constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(GameService) private readonly gameService: GameService,
    @Inject(GameProjector) private readonly projector: GameProjector,
    @Inject(SocketServerRef) private readonly serverRef: SocketServerRef,
  ) {}

  public afterInit(server: Server): void {
    this.serverRef.server = server;
    server.use((socket, next) => {
      const auth = socket.handshake.auth as { token?: unknown } | undefined;
      const token = typeof auth?.token === "string" ? auth.token : undefined;
      this.auth
        .verifyMember(token)
        .then((claims) => {
          const game = this.gameService.find(claims.sessionId);
          // A player token is valid only while its holder is a player of the session.
          const member =
            game && (claims.role === "spectator" || game.players.some((p) => p.id === claims.sub));
          if (!member) throw new Error("UNAUTHORIZED");
          const data = socket.data as SocketData;
          data.sessionId = claims.sessionId;
          data.playerId = claims.sub;
          data.role = claims.role;
          next();
        })
        .catch(() => next(new Error("UNAUTHORIZED")));
    });
  }

  public handleConnection(socket: Socket): void {
    const { sessionId, playerId, role } = socket.data as SocketData;
    if (!playerId) {
      socket.disconnect(true);
      return;
    }
    const isPlayer = role === "player";
    // Spectators join only the session channel: they never receive game:private.
    void socket.join(isPlayer ? [sessionChannel(sessionId), playerChannel(playerId)] : [sessionChannel(sessionId)]);

    for (const handler of commandHandlers) {
      socket.on(handler.event, (...args: unknown[]) => {
        const { payload, ack } = splitArgs(args);
        try {
          this.gameService.execute(sessionId, toPlayerId(playerId), isPlayer, handler, payload);
          ack(ackOk());
        } catch (err) {
          ack(ackError(err));
        }
      });
    }

    try {
      this.sendSnapshot(socket, sessionId, playerId, isPlayer);
    } catch (err) {
      this.logger.error(err);
    }
  }

  private sendSnapshot(socket: Socket, sessionId: string, playerId: string, isPlayer: boolean): void {
    const game = this.gameService.load(sessionId);
    socket.emit("room:state", this.projector.room(game));
    const pub = this.projector.publicState(game);
    const priv = isPlayer ? this.projector.privateState(game, toPlayerId(playerId)) : null;
    if (pub) socket.emit("game:state", pub);
    if (priv) socket.emit("game:private", priv);
  }
}
