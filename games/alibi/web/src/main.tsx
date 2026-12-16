import { startDevHost } from "@party-games/game-dev-host";
import { mount } from "./mount.js";

/** Standalone page (ADR-24): creates a test session and mounts the game for `?token=…`. */
startDevHost({ mount, apiUrl: "/games/alibi/api", game: "alibi" });
