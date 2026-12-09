import { createContext, useContext } from "react";
import type { ReplayResponse } from "@mystery-game/contracts";

/** Replay of the room's last finished game; state is local to this browser. */
export interface ReplayContextValue {
  /** null while the replay is closed. */
  replay: ReplayResponse | null;
  /** 0 = start, n = after log entry n. */
  step: number;
  goTo: (step: number) => void;
  /** Player whose knowledge is highlighted. */
  perspective: string;
  setPerspective: (playerId: string) => void;
  /** Fetches the replay and opens it at step 0; rejects with ApiError. */
  open: () => Promise<void>;
  close: () => void;
}

export const ReplayContext = createContext<ReplayContextValue | null>(null);

export function useReplay(): ReplayContextValue {
  const value = useContext(ReplayContext);
  if (!value) throw new Error("useReplay() outside ReplayProvider");
  return value;
}
