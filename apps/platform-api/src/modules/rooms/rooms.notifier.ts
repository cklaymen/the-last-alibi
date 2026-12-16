import { Injectable } from "@nestjs/common";
import type { Server } from "socket.io";
import type { ServerToClientEvents } from "@party-games/platform-contracts";

type EventName = keyof ServerToClientEvents;
type EventArgs<E extends EventName> = Parameters<ServerToClientEvents[E]>;

export const roomChannel = (code: string): string => `room:${code}`;
export const memberChannel = (memberId: string): string => `member:${memberId}`;

/** Emits on the room socket server once the gateway is initialised. */
@Injectable()
export class RoomsNotifier {
  public server: Server | null = null;

  public toRoom<E extends EventName>(code: string, event: E, ...args: EventArgs<E>): void {
    this.server?.to(roomChannel(code)).emit(event, ...args);
  }

  public toMember<E extends EventName>(memberId: string, event: E, ...args: EventArgs<E>): void {
    this.server?.to(memberChannel(memberId)).emit(event, ...args);
  }

  /** `false`: the disconnect packet follows already queued events (e.g. room:kicked). */
  public disconnectMember(memberId: string): void {
    this.server?.in(memberChannel(memberId)).disconnectSockets(false);
  }
}
