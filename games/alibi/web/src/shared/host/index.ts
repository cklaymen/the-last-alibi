import { createContext, useContext } from "react";
import type { GameHostContext, GameSlots, HostSession, HostToGameEvent } from "@party-games/game-sdk";

export type { HostToGameEvent };
export type { MemberRole } from "@party-games/game-sdk";

/**
 * The shell ↔ game event channel of `ctx` (ADR-25), with `me` (the current `ctx.session` member)
 * and the room bar slots (ADR-27; missing in unit tests).
 */
export type HostChannel = Pick<GameHostContext, "emit" | "events"> & {
  me?: HostSession["me"];
  slots?: GameSlots | undefined;
};

/** Without a host (unit tests): events go nowhere. */
const detached: HostChannel = { emit: () => {}, events: { subscribe: () => () => {} } };

export const HostContext = createContext<HostChannel>(detached);

export const useHost = (): HostChannel => useContext(HostContext);
