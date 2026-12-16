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
    expect(ctx).toMatchObject({ token, me: { id: "p1", nick: "Ann", role: "player" }, basePath: "/games/alibi/ABCD" });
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
});
