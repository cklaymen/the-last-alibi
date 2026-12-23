import { useEffect } from "react";
import { createPortal } from "react-dom";
import { EndGameButton, useGame } from "../features/game/index.js";
import { RulesButton } from "../features/rules-help/index.js";
import { useHost } from "../shared/host/index.js";

/**
 * The game's part of the shell's room bar (ADR-26): Rules on the bar line, "End game" in the
 * panel, and `game.status` (playing = past the lobby) on mount and on every change.
 */
export function HostSlots() {
  const { emit, slots } = useHost();
  const playing = useGame().room.phase !== "LOBBY";

  useEffect(() => emit({ type: "game.status", playing }), [emit, playing]);

  if (!slots) return null;
  return (
    <>
      {createPortal(<RulesButton />, slots.bar)}
      {createPortal(<EndGameButton />, slots.panel)}
    </>
  );
}
