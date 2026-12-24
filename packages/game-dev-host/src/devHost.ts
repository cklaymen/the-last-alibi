import { decodeJwt } from "jose";
import {
  createTestSessionResponseSchema,
  gameTokenClaimsSchema,
  setTestRoleResponseSchema,
  type GameHostContext,
  type HostSession,
  type HostSettings,
  type HostToGameEvent,
  type MemberRole,
  type MountGame,
  type Observable,
} from "@party-games/game-sdk";

/**
 * Standalone page for a game (ADR-24), plain DOM. Without `?token` it creates a test session
 * (`POST {apiUrl}/testing/sessions`) and lists one link per member; with `?token` it mounts the
 * game with a local `ctx` and offers a locale/theme switch. `role.requested` goes to the test API
 * (`POST {apiUrl}/testing/sessions/:id/role`): the new token goes to `ctx.session` (no remount,
 * no page reload), a refusal comes back as `role.refused`. The game's slots (ADR-27) sit in the toolbar
 * (`bar`) and below it (`panel`); `game.status` is ignored.
 */
export interface DevHostOptions {
  mount: MountGame;
  /** Game API base, e.g. "/games/alibi/api". */
  apiUrl: string;
  /** Game id, e.g. "alibi". */
  game: string;
  root?: HTMLElement;
}

export function startDevHost({ mount, apiUrl, game, root = document.body }: DevHostOptions): void {
  const token = new URLSearchParams(window.location.search).get("token");
  if (token) mountWithToken(root, token, { apiUrl, game }, mount);
  else renderLauncher(root, apiUrl);
}

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, string | boolean> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node: HTMLElementTagNameMap[K] = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function numberField(name: string, label: string, value: number) {
  return h("label", {}, `${label} `, h("input", { type: "number", name, min: "0", max: "10", value: String(value) }));
}

function renderLauncher(root: HTMLElement, apiUrl: string): void {
  const result = h("div");
  const form = h(
    "form",
    {},
    numberField("players", "Players", 3),
    " ",
    numberField("spectators", "Spectators", 0),
    " ",
    h("button", { type: "submit" }, "Create session"),
  );
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(form);
    void createSession(apiUrl, Number(data.get("players")), Number(data.get("spectators")), result);
  });
  root.replaceChildren(h("main", {}, h("h1", {}, "Game dev host"), form, result));
}

async function createSession(apiUrl: string, players: number, spectators: number, result: HTMLElement): Promise<void> {
  try {
    const res = await fetch(`${apiUrl}/testing/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ players, spectators }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { sessionId, tokens } = createTestSessionResponseSchema.parse(await res.json());
    const items = tokens.map((m) =>
      h("li", {}, h("a", { href: `?token=${encodeURIComponent(m.token)}`, target: "_blank" }, `${m.nick} (${m.role})`)),
    );
    result.replaceChildren(h("p", {}, `Session ${sessionId}`), h("ul", {}, ...items));
  } catch (error) {
    result.replaceChildren(h("p", { role: "alert" }, `Could not create a session: ${(error as Error).message}`));
  }
}

function createObservable<T>(initial: T): Observable<T> & { set(value: T): void } {
  let value = initial;
  const listeners = new Set<(value: T) => void>();
  return {
    get: () => value,
    set(next) {
      value = next;
      listeners.forEach((fn) => fn(value));
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

function select(name: string, label: string, options: string[], value: string, onChange: (value: string) => void) {
  const el = h("select", { name }, ...options.map((o) => h("option", { value: o, selected: o === value }, o)));
  el.addEventListener("change", () => onChange(el.value));
  return h("label", {}, `${label} `, el);
}

function mountWithToken(
  root: HTMLElement,
  firstToken: string,
  { apiUrl, game }: Pick<DevHostOptions, "apiUrl" | "game">,
  mount: MountGame,
): void {
  const initialLocale: HostSettings["locale"] = navigator.language.toLowerCase().startsWith("pl") ? "pl" : "en";
  const settings = createObservable<HostSettings>({ locale: initialLocale });
  const initialTheme = document.documentElement.dataset.theme ?? "light";
  document.documentElement.dataset.theme = initialTheme;
  const listeners = new Set<(event: HostToGameEvent) => void>();
  const publish = (event: HostToGameEvent) => listeners.forEach((fn) => fn(event));

  const toolbar = h(
    "div",
    { className: "dev-host-toolbar" },
    select("locale", "Locale", ["en", "pl"], initialLocale, (v) => settings.set({ locale: v as HostSettings["locale"] })),
    " ",
    select("theme", "Theme", ["light", "dark"], initialTheme, (v) => (document.documentElement.dataset.theme = v)),
  );
  const slots = { bar: h("div", { className: "dev-host-bar" }), panel: h("div", { className: "dev-host-panel" }) };
  slots.bar.style.display = "inline-flex";
  toolbar.append(" ", slots.bar);
  const slot = h("div");
  root.replaceChildren(toolbar, slots.panel, slot);
  const sessionOf = (token: string): HostSession => {
    const claims = gameTokenClaimsSchema.parse(decodeJwt(token));
    return { token, me: { id: claims.sub, nick: claims.nick, role: claims.role } };
  };
  const sessionId = gameTokenClaimsSchema.parse(decodeJwt(firstToken)).sessionId;
  const session = createObservable<HostSession>(sessionOf(firstToken));

  const requestRole = async (role: MemberRole) => {
    try {
      const res = await fetch(`${apiUrl}/testing/sessions/${encodeURIComponent(sessionId)}/role`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: session.get().token, role }),
      });
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const code = (body as { code?: unknown } | null)?.code;
        return publish({ type: "role.refused", code: typeof code === "string" ? code : "INTERNAL" });
      }
      const next = setTestRoleResponseSchema.parse(body).token;
      window.history.replaceState(null, "", `?token=${encodeURIComponent(next)}`);
      session.set(sessionOf(next));
    } catch {
      publish({ type: "role.refused", code: "INTERNAL" });
    }
  };
  const ctx: GameHostContext = {
    session,
    settings,
    basePath: `/games/${game}/${sessionId}`,
    emit: (event) => {
      if (event.type === "role.requested") void requestRole(event.role);
    },
    events: {
      subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    },
    slots,
  };
  mount(slot, ctx);
}
