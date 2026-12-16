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

export interface GameHostContext {
  /** JWT for the game API. */
  token: string;
  me: { id: string; nick: string; role: MemberRole };
  settings: Observable<HostSettings>;
  /** e.g. "/games/alibi/<code>". */
  basePath: string;
}

/** Mounts the game into `el`; returns the unmount function. */
export type MountGame = (el: HTMLElement, ctx: GameHostContext) => () => void;
