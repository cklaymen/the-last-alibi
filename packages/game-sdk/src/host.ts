import type { MemberRole } from "./token.js";

/** Shell → game web (ADR-22/23). */
export interface Observable<T> {
  get(): T;
  subscribe(fn: (value: T) => void): () => void;
}

/** The theme is not here: the shell sets `data-theme` on `<html>` (ADR-23). */
export interface HostSettings {
  locale: "en" | "pl";
}

/** Shell → game event stream (ADR-25). */
export interface EventStream<T> {
  subscribe(fn: (event: T) => void): () => void;
}

/**
 * Game → shell events (ADR-25), fire-and-forget through `ctx.emit`.
 * `role.requested`: the member asks to become a player (e.g. picked a character) or a spectator.
 * On success the shell remounts the game with a new token (with the new role).
 */
export type GameToHostEvent = { type: "role.requested"; role: MemberRole };

/**
 * Shell → game events (ADR-25), on `ctx.events`.
 * `role.refused`: the `role.requested` was refused; `code` is an error code (e.g. `GAME_FULL`).
 */
export type HostToGameEvent = { type: "role.refused"; code: string };

export interface GameHostContext {
  /** JWT for the game API. */
  token: string;
  me: { id: string; nick: string; role: MemberRole };
  settings: Observable<HostSettings>;
  /** The room's address in the shell, e.g. "/room/<code>". */
  basePath: string;
  /** Sends an event to the shell (ADR-25). */
  emit(event: GameToHostEvent): void;
  /** Events from the shell (ADR-25). */
  events: EventStream<HostToGameEvent>;
}

/** Mounts the game into `el`; returns the unmount function. */
export type MountGame = (el: HTMLElement, ctx: GameHostContext) => () => void;
