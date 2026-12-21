import { createContext, useContext } from "react";
import type { GameHostContext, HostToGameEvent } from "@party-games/game-sdk";

export type { HostToGameEvent };

/** The shell ↔ game event channel of `ctx` (ADR-25), with `me` (the role this mount was given). */
export type HostChannel = Pick<GameHostContext, "emit" | "events"> & { me?: GameHostContext["me"] };

/** Without a host (unit tests): events go nowhere. */
const detached: HostChannel = { emit: () => {}, events: { subscribe: () => () => {} } };

export const HostContext = createContext<HostChannel>(detached);

export const useHost = (): HostChannel => useContext(HostContext);
