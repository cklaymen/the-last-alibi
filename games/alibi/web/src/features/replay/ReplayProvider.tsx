import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ReplayResponse, RoomSummary } from "@mystery-game/contracts";
import { fetchReplay } from "./replayApi.js";
import { ReplayContext, type ReplayContextValue } from "./ReplayContext.js";

type Props = {
  phase: RoomSummary["phase"];
  /** Session id (= room code) and my game token, for GET /sessions/:id/replay. */
  sessionId: string;
  token: string;
  myId: string;
  children: ReactNode;
};

/**
 * Holds the opened replay. Closes it when the next game starts (the server keeps only
 * the last finished game). Default perspective: me, or the first player for a spectator.
 */
export function ReplayProvider({ phase, sessionId, token, myId, children }: Props) {
  const [replay, setReplay] = useState<ReplayResponse | null>(null);
  const [step, setStep] = useState(0);
  const [perspective, setPerspective] = useState("");

  useEffect(() => {
    if (phase === "IN_PROGRESS") setReplay(null);
  }, [phase]);

  const value = useMemo<ReplayContextValue>(() => {
    const last = replay ? replay.frames.length - 1 : 0;
    return {
      replay,
      step,
      goTo: (next) => setStep(Math.max(0, Math.min(last, next))),
      perspective,
      setPerspective,
      open: async () => {
        const next = await fetchReplay(sessionId, token);
        const mine = next.game.players.some((p) => p.id === myId);
        setPerspective(mine ? myId : (next.game.turnOrder[0] ?? ""));
        setStep(0);
        setReplay(next);
      },
      close: () => setReplay(null),
    };
  }, [replay, step, perspective, sessionId, token, myId]);

  return <ReplayContext.Provider value={value}>{children}</ReplayContext.Provider>;
}
