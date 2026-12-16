import type { MountGame } from "@party-games/game-sdk";
import type { GameId } from "@party-games/platform-contracts";

/**
 * `mount` of every catalog game, loaded through Module Federation (remotes are declared
 * in vite.config.ts from the GAMES catalog; each exposes `./mount`, ADR-23).
 */
export const loadMount: Record<GameId, () => Promise<MountGame>> = {
  alibi: () => import("alibi/mount").then((module) => module.mount),
};
