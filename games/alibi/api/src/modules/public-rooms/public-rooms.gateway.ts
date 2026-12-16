import { Inject, type OnModuleDestroy } from "@nestjs/common";
import {
  WebSocketGateway,
  type OnGatewayConnection,
  type OnGatewayInit,
} from "@nestjs/websockets";
import type { Namespace, Socket } from "socket.io";
import { ServerEvents, type PublicRoomsServerEvents } from "@mystery-game/contracts";
import { GAME_REPOSITORY, type GameRepository } from "../game/index.js";
import { TIMER, type Timer } from "../presence/index.js";
import { PublicRoomsService } from "./public-rooms.service.js";

/** At most one `rooms:list` broadcast per this window. */
export const PUBLIC_ROOMS_THROTTLE_MS = 1000;

/**
 * Unauthenticated, read-only namespace: pushes the full public room list on
 * connect and (throttled) after every repository change. No client commands.
 */
@WebSocketGateway({
  namespace: "/rooms",
  path: "/socket.io",
  cors: { origin: process.env.WEB_ORIGIN ?? "http://localhost:5173" },
})
export class PublicRoomsGateway implements OnGatewayInit, OnGatewayConnection, OnModuleDestroy {
  private namespace: Namespace<Record<string, never>, PublicRoomsServerEvents> | undefined;
  private pending: (() => void) | undefined;
  private readonly unsubscribe: () => void;

  public constructor(
    @Inject(PublicRoomsService) private readonly rooms: PublicRoomsService,
    @Inject(GAME_REPOSITORY) games: GameRepository,
    @Inject(TIMER) private readonly timer: Timer,
  ) {
    this.unsubscribe = games.onChange(() => this.schedule());
  }

  public afterInit(namespace: Namespace): void {
    this.namespace = namespace;
  }

  public handleConnection(socket: Socket): void {
    socket.emit(ServerEvents.roomsList, this.rooms.list());
  }

  public onModuleDestroy(): void {
    this.unsubscribe();
    this.pending?.();
  }

  /** A pending broadcast absorbs further changes. */
  private schedule(): void {
    if (this.pending) return;
    this.pending = this.timer.schedule(PUBLIC_ROOMS_THROTTLE_MS, () => {
      this.pending = undefined;
      this.namespace?.emit(ServerEvents.roomsList, this.rooms.list());
    });
  }
}
