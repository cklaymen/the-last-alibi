import { Inject, Logger } from "@nestjs/common";
import {
  WebSocketGateway,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
} from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
import { ackError, ackOk, splitArgs } from "../../shared/ack.js";
import { roomCommands } from "./rooms.commands.js";
import { memberChannel, roomChannel, RoomsNotifier } from "./rooms.notifier.js";
import { RoomsService } from "./rooms.service.js";

interface SocketData {
  memberId: string;
  roomCode: string;
}

/** Transport only: authenticates sockets (session token), runs commands, sends acks, reports presence. */
@WebSocketGateway({
  path: "/socket.io",
  cors: { origin: process.env.WEB_ORIGIN ?? "http://localhost:5173" },
})
export class RoomsGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RoomsGateway.name);

  public constructor(
    @Inject(RoomsService) private readonly rooms: RoomsService,
    @Inject(RoomsNotifier) private readonly notifier: RoomsNotifier,
  ) {}

  public afterInit(server: Server): void {
    this.notifier.server = server;
    server.use((socket, next) => {
      const auth = socket.handshake.auth as { token?: unknown } | undefined;
      const member = typeof auth?.token === "string" ? this.rooms.authenticate(auth.token) : undefined;
      if (!member) {
        next(new Error("UNAUTHORIZED"));
        return;
      }
      const data = socket.data as SocketData;
      data.memberId = member.memberId;
      data.roomCode = member.code;
      next();
    });
  }

  public handleConnection(socket: Socket): void {
    const { memberId, roomCode } = socket.data as SocketData;
    if (!memberId) {
      socket.disconnect(true);
      return;
    }
    void socket.join([roomChannel(roomCode), memberChannel(memberId)]);

    for (const [event, command] of Object.entries(roomCommands)) {
      socket.on(event, (...args: unknown[]) => {
        const { payload, ack } = splitArgs(args);
        new Promise<void | (() => void)>((resolve) => resolve(command(this.rooms, roomCode, memberId, payload)))
          .then(
            (afterAck) => {
              ack(ackOk());
              if (typeof afterAck === "function") afterAck();
            },
            (err: unknown) => ack(ackError(err)),
          );
      });
    }

    try {
      socket.emit("room:state", this.rooms.summary(roomCode));
    } catch (err) {
      this.logger.error(err);
    }
    this.rooms.socketConnected(roomCode, memberId).catch((err: unknown) => this.logger.error(err));
  }

  public handleDisconnect(socket: Socket): void {
    const { memberId, roomCode } = socket.data as Partial<SocketData>;
    if (!memberId || !roomCode) return;
    try {
      this.rooms.socketDisconnected(roomCode, memberId);
    } catch (err) {
      this.logger.error(err);
    }
  }
}
