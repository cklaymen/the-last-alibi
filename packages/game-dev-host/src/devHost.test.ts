import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameHostContext, HostSettings } from "@party-games/game-sdk";
import { startDevHost } from "./index";

function setSearch(search: string) {
  window.history.replaceState(null, "", `/${search}`);
}

afterEach(() => {
  document.body.innerHTML = "";
  delete document.documentElement.dataset.theme;
  setSearch("");
  vi.unstubAllGlobals();
});

describe("startDevHost without a token", () => {
  it("creates a test session and shows one link per member", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          sessionId: "ABCD",
          tokens: [
            { id: "p1", nick: "Player 1", role: "player", token: "t1" },
            { id: "s1", nick: "Spectator 1", role: "spectator", token: "t2" },
          ],
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const mount = vi.fn();

    startDevHost({ mount, apiUrl: "/games/alibi/api", game: "alibi" });
    (document.querySelector<HTMLInputElement>("input[name=players]")!).value = "1";
    (document.querySelector<HTMLInputElement>("input[name=spectators]")!).value = "1";
    document.querySelector("form")!.requestSubmit();

    await vi.waitFor(() => expect(document.querySelectorAll("a")).toHaveLength(2));
    expect(fetchMock).toHaveBeenCalledWith("/games/alibi/api/testing/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ players: 1, spectators: 1 }),
    });
    const links = [...document.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["?token=t1", "?token=t2"]);
    expect(links[1]!.textContent).toContain("Spectator 1");
    expect(mount).not.toHaveBeenCalled();
  });

  it("shows an error when the test API fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 404 })));
    startDevHost({ mount: vi.fn(), apiUrl: "/api", game: "alibi" });
    document.querySelector("form")!.requestSubmit();
    await vi.waitFor(() => expect(document.querySelector("[role=alert]")?.textContent).toContain("404"));
  });
});

describe("startDevHost with a token", () => {
  it("mounts the game with a local ctx and switches locale and theme", () => {
    // The dev host only decodes the token (the game API verifies it), so the signature is irrelevant.
    const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    const claims = { sub: "p1", nick: "Ann", role: "player", sessionId: "ABCD", game: "alibi" };
    const token = `${encode({ alg: "HS256" })}.${encode(claims)}.sig`;
    setSearch(`?token=${token}`);
    let ctx: GameHostContext | undefined;
    const mount = vi.fn((_el: HTMLElement, c: GameHostContext) => {
      ctx = c;
      return () => {};
    });

    startDevHost({ mount, apiUrl: "/api", game: "alibi" });

    expect(mount).toHaveBeenCalledOnce();
    expect(ctx).toMatchObject({ basePath: "/games/alibi/ABCD" });
    expect(ctx!.session.get()).toEqual({ token, me: { id: "p1", nick: "Ann", role: "player" } });
    const seen: HostSettings[] = [];
    ctx!.settings.subscribe((s) => seen.push(s));

    const locale = document.querySelector<HTMLSelectElement>("select[name=locale]")!;
    locale.value = "pl";
    locale.dispatchEvent(new Event("change"));
    expect(ctx!.settings.get()).toEqual({ locale: "pl" });
    expect(seen).toEqual([{ locale: "pl" }]);

    const theme = document.querySelector<HTMLSelectElement>("select[name=theme]")!;
    theme.value = "dark";
    theme.dispatchEvent(new Event("change"));
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("gives the game bar and panel slots in the page; game.status calls nothing", () => {
    const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    const claims = { sub: "p1", nick: "Ann", role: "player", sessionId: "ABCD", game: "alibi" };
    setSearch(`?token=${encode({ alg: "HS256" })}.${encode(claims)}.sig`);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    let ctx: GameHostContext | undefined;
    let gameEl: HTMLElement | undefined;
    startDevHost({
      mount: (el, c) => {
        ctx = c;
        gameEl = el;
        return () => {};
      },
      apiUrl: "/api",
      game: "alibi",
    });
    expect(document.body.contains(ctx!.slots.bar)).toBe(true);
    expect(document.body.contains(ctx!.slots.panel)).toBe(true);
    expect(ctx!.slots.bar.compareDocumentPosition(gameEl!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    ctx!.emit({ type: "game.status", playing: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("startDevHost role requests", () => {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  const tokenFor = (role: string) =>
    `${encode({ alg: "HS256" })}.${encode({ sub: "s1", nick: "Zed", role, sessionId: "ABCD", game: "alibi" })}.sig`;

  it("role.requested → test API → the new token goes to ctx.session (no remount)", async () => {
    const first = tokenFor("spectator");
    const next = tokenFor("player");
    setSearch(`?token=${first}`);
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ token: next }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const unmount = vi.fn();
    const ctxs: GameHostContext[] = [];
    const mount = vi.fn((_el: HTMLElement, c: GameHostContext) => {
      ctxs.push(c);
      return unmount;
    });
    startDevHost({ mount, apiUrl: "/api", game: "alibi" });
    ctxs[0]!.emit({ type: "role.requested", role: "player" });
    await vi.waitFor(() => expect(ctxs[0]!.session.get().token).toBe(next));
    expect(fetchMock).toHaveBeenCalledWith("/api/testing/sessions/ABCD/role", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: first, role: "player" }),
    });
    expect(mount).toHaveBeenCalledOnce();
    expect(unmount).not.toHaveBeenCalled();
    expect(ctxs[0]!.session.get().me.role).toBe("player");
    expect(window.location.search).toBe(`?token=${next}`);
  });

  it("a refusal comes back as role.refused", async () => {
    setSearch(`?token=${tokenFor("spectator")}`);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: "GAME_FULL" }), { status: 409 })));
    let ctx: GameHostContext | undefined;
    startDevHost({ mount: (_el, c) => ((ctx = c), () => {}), apiUrl: "/api", game: "alibi" });
    const seen: unknown[] = [];
    ctx!.events.subscribe((e) => seen.push(e));
    ctx!.emit({ type: "role.requested", role: "player" });
    await vi.waitFor(() => expect(seen).toEqual([{ type: "role.refused", code: "GAME_FULL" }]));
  });
});
