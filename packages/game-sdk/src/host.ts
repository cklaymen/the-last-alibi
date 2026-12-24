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
 * On success the shell pushes a new `session` (token with the new role); the game is not remounted.
 * `game.status` (ADR-27): whether play is running (not the setup/lobby); sent on mount and on every
 * change. The shell collapses the room bar while playing. The phase itself stays the game's.
 * `member.kick.requested`: the host removes a member from the room (e.g. from the game's player
 * list); a refusal comes back as `member.kick.refused`.
 */
export type GameToHostEvent =
  | { type: "role.requested"; role: MemberRole }
  | { type: "game.status"; playing: boolean }
  | { type: "member.kick.requested"; memberId: string };

/**
 * Containers the shell renders in its room bar (ADR-27); the game fills them (e.g. with a React
 * portal) and the shell knows nothing about their content.
 * `bar`: the always-visible line (e.g. a rules button); `panel`: the expanded room panel's
 * actions (e.g. a host's "End game").
 */
export interface GameSlots {
  bar: HTMLElement;
  panel: HTMLElement;
}

/**
 * Shell → game events (ADR-25), on `ctx.events`.
 * `role.refused`: the `role.requested` was refused; `code` is an error code (e.g. `GAME_FULL`).
 * `member.kick.refused`: the `member.kick.requested` was refused (e.g. `GAME_ALREADY_STARTED`).
 */
export type HostToGameEvent = { type: "role.refused"; code: string } | { type: "member.kick.refused"; code: string };

/** Who the member is in the game and the JWT for the game API; a new role brings a new token. */
export interface HostSession {
  token: string;
  me: { id: string; nick: string; role: MemberRole };
}

export interface GameHostContext {
  /**
   * The member's session; changes (e.g. a new role after `role.requested`) are pushed here and
   * the game keeps running – it only reconnects with the new token (no remount).
   */
  session: Observable<HostSession>;
  settings: Observable<HostSettings>;
  /** The room's address in the shell, e.g. "/room/<code>". */
  basePath: string;
  /** Sends an event to the shell (ADR-25). */
  emit(event: GameToHostEvent): void;
  /** Events from the shell (ADR-25). */
  events: EventStream<HostToGameEvent>;
  /** Room bar containers for the game's controls (ADR-27). */
  slots: GameSlots;
}

/** Mounts the game into `el`; returns the unmount function. */
export type MountGame = (el: HTMLElement, ctx: GameHostContext) => () => void;
