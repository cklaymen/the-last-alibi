# Architecture decision records

Short ADRs: **Context → Decision → Consequences**. Status is *Accepted* unless noted. Ids are stable; to change a decision add a new ADR that supersedes the old one and mark the old one *Superseded by ADR-n*.

---

### ADR-1 – Monorepo with a pure domain package
**Context:** rules must be shared by the server and be testable without infrastructure.
**Decision:** pnpm + Turborepo monorepo; game rules in `packages/game` as plain TypeScript with zero runtime dependencies; `packages/contracts` for wire schemas; `apps/api`, `apps/web`, `apps/e2e`.
**Consequences:** one place for rules; fast unit tests; `game` and `contracts` must be built to `dist/` before dependants see changes.

### ADR-2 – Authoritative server, intent-only client
**Context:** an online hidden-information game; any client-side rule or visibility decision can be cheated or diverge.
**Decision:** the client sends intents; the server validates with `packages/game` and pushes state. Allowed actions (`availableActions`) and reachable targets (`reachable`) are computed by the domain and sent privately. The web never calls rule functions (lint-enforced whitelist: static data + types only).
**Consequences:** zero rule duplication in the UI; every UI affordance needs a server field; latency of one round trip per action (acceptable for a turn-based game).

### ADR-3 – Pure, immutable domain returning `Result`
**Context:** deterministic, easily testable rules; no hidden control flow.
**Decision:** every domain function is `(game, …) → { ok: true, game } | { ok: false, code }`; no exceptions, no mutation; randomness via injected `Rng`; time is never read in the domain – the API owns clocks and timers (injected `Clock`/`Timer`).
**Consequences:** tests use `diceRng`/fixed RNG and fake clocks; the API maps failures to error codes.

### ADR-4 – Error codes instead of messages
**Context:** the UI is bilingual; server texts cannot be translated.
**Decision:** domain `GameErrorCode` union → `errorCodes` in contracts → translated in the web. The server never sends UI text.
**Consequences:** adding an error touches three files (domain, contracts, web i18n); TypeScript keeps them in sync.

### ADR-5 – One projector decides visibility
**Context:** leaks of private cards are the worst possible bug.
**Decision:** `GameProjector` is the only code that builds public (`game:state`) and private (`game:private`) views. Domain events are designed to be public (never carry hidden card ids). New private data requires an API test asserting another player's socket never receives it.
**Consequences:** privacy reviews focus on one file plus event types.

### ADR-6 – Socket commands with ack + state pushes
**Context:** clients need immediate success/failure feedback, but all players need the resulting state.
**Decision:** each command is a Socket.IO emit with an ack (`CommandResult`); resulting state is broadcast separately (`room:state`, `game:state`, `game:private`). Commands are a registry of handlers (`commands/<name>.handler.ts` + append-only `commands/index.ts`).
**Consequences:** open/closed – new commands don't modify existing ones; clients have a single state-update path.

### ADR-7 – Identity from an opaque session token
**Context:** initially identity was the nickname, letting anyone impersonate another player.
**Decision:** create/join issue an opaque UUID token; the socket authenticates in the handshake; payloads never contain identity; host recognised by `hostId`. Tokens are stored per room in `sessionStorage` with a `localStorage` fallback.
**Consequences:** refresh-safe sessions, multiple players per browser (one per tab); no expiry (in-memory, wiped on restart). Since ADR-22 this token is the **platform** session token (`platform-api`); a game gets identity from a platform-signed JWT instead.

### ADR-8 – In-memory repositories behind interfaces
**Context:** small private games; persistence was not required for the first release.
**Decision:** `GameRepository` and `SessionRepository` are interfaces with in-memory implementations.
**Consequences:** restarting the API wipes all rooms (documented); a database can be added later without touching services (see `todo.md`).

### ADR-9 – Feature folders with enforced boundaries
**Context:** parallel work by several agents/developers caused coupling and merge conflicts.
**Decision:** every layer is split into feature folders/modules whose public API is `index.ts`; `eslint-plugin-boundaries` enforces layer direction and feature boundaries. A set of "hot" registry files is append-only.
**Consequences:** cross-feature imports go through `index.ts`; conflicts in hot files are resolved by keeping both entries.

### ADR-10 – React context + pure selectors, no Redux, no router library
**Context:** state is server-owned; the client only holds the latest projections.
**Decision:** `SessionProvider` and `GameProvider` in React context; derivations in pure `selectors.ts`; a tiny History-API router with two routes.
**Consequences:** minimal dependencies; selectors are unit-tested in isolation.

### ADR-11 – Contract-first changes
**Context:** a batch of features (house rules, timers, room cards, notebook) had to be built in parallel.
**Decision:** add all new types, settings, error codes, events and projection fields to contracts/domain first (with neutral placeholders), then implement behaviour per feature.
**Consequences:** hot files are touched once; later work stays inside feature folders. Recommended for future multi-task batches.

### ADR-12 – Turn clock in the API with turn keys
**Context:** timeouts can race with player actions (the turn may already have changed when a timer fires).
**Decision:** `TurnClock` keeps countdowns per room keyed by the current turn (and suggestion); every expiry re-checks `isCurrent(key)` and is a no-op when stale. The turn countdown pauses during a disproof. The timeout itself is a pure domain function (`timeOutTurn`, `autoDisprove`).
**Consequences:** no timer logic in the domain; race-safety is tested with fake timers.

### ADR-13 – One commit pipeline for every state change
**Context:** state changes come from commands, timers and presence; they must be handled identically.
**Decision:** `GameService.commit` always runs settle (`resolveAway`, auto return to lobby) → save → `TurnClock.sync` → publish.
**Consequences:** away handling and timers can't be bypassed by a new command.

### ADR-14 – Notebook deduction on the client, from public facts only
**Context:** automatic notes need the player's private knowledge (hand, seen cards) plus public history; the server should not hold UI-level derived data.
**Decision:** a pure `deduce()` in `web/features/notebook` computes marks from the full event log and the player's private state; only manual marks are persisted (`localStorage`). The server sends the full event history (no window).
**Consequences:** consistent results across refreshes/devices; deduction is unit-testable; it is "advice", not a rule, so it lives in the web without violating ADR-2.

### ADR-15 – CSS tokens and Tailwind; themes via `data-theme`
**Context:** light/dark themes with AA contrast and no hardcoded colours.
**Decision:** all colours are CSS custom properties (today: shared tokens in `packages/ui/src/styles.css`, game-only tokens in `games/alibi/web/src/styles.css`), defined for both themes; Tailwind utilities reference tokens; `data-theme` on `<html>` is set before paint.
**Consequences:** a new colour = a new token in both themes.

### ADR-16 – Build-time version without git in the image
**Context:** testers need to identify a build; `.git` is excluded from the Docker context.
**Decision:** Vite `define` injects `__APP_VERSION__` = UTC build time (+ optional `GIT_SHA` build arg); `dev` locally.
**Consequences:** to show the hash run `GIT_SHA=$(git rev-parse --short HEAD) docker compose build`.

### ADR-17 – Black-box e2e with a test-only scenario API
**Context:** e2e tests need deterministic hands, dice and positions without reaching into server internals.
**Decision:** Playwright tests import only contracts; deterministic setup through the scenario endpoint (now `POST /games/alibi/api/testing/sessions/:id/scenario`), enabled only by `ENABLE_TEST_API=1`. Since ADR-24 there are two suites: the game suite (`games/alibi/e2e`, standalone) and the platform suite (`apps/e2e`), which may also import `platform-contracts` and `game-sdk`.
**Consequences:** the scenario schema grows append-only with each feature; it must never be enabled in production.

### ADR-18 – Continuous deployment through a self-hosted runner
**Context:** the app runs on the owner's own server behind a Cloudflare Tunnel (no inbound ports); a push to `main` should rebuild and restart it. The repository is public.
**Decision:** GitHub Actions: checks on GitHub-hosted runners, then `docker compose up -d --build` on a self-hosted runner on the server. Fork PR workflows require approval for all external contributors. Rejected: a server-side polling timer (equally safe, but no deploy history/logs in GitHub) and an inbound webhook (needs an exposed endpoint).
**Consequences:** the runner user is in the `docker` group (root-equivalent), so foreign PR workflow runs must never be approved. Each deploy restarts the API and drops in-memory games.

### ADR-19 – Public room list over an unauthenticated, read-only Socket.IO namespace
**Context:** the home screen shows public rooms live, before the visitor has a session token; polling HTTP would be laggy or chatty.
**Decision:** a separate namespace `/rooms` (same `/socket.io` path) with no auth middleware and no client commands. On connect it emits the full `rooms:list`; after every `GameRepository` save/delete one full-list broadcast is scheduled through the injected `Timer`, at most once per `PUBLIC_ROOMS_THROTTLE_MS` (1 s). `PublicRoomsService` decides what is listed (public rooms in `LOBBY`, or `IN_PROGRESS` with spectators allowed) and an entry carries only the host's name, counts, phase and settings. The authenticated game namespace is unchanged.
**Consequences:** anyone can read the public list, so entries must never gain private or per-member data; the list is always sent whole (simple, small at this scale).
*Since ADR-22 the namespace lives in `platform-api` and is driven by room changes; it lists every public room (the platform does not know the game's phase) and entries carry the game, counts and the host's name instead of phase and settings.*

### ADR-20 – Spectators are room members in the domain
*Status: Superseded by ADR-22 – spectators are platform room members (`apps/platform-api/src/modules/rooms/domain`); the game only receives a JWT with `role` and treats a member outside its `players` as a spectator.*
**Context:** spectators need roles, name uniqueness, host fallback, limits and a role switch that are testable like other rules.
**Decision:** `Game.spectators` next to `Game.players`; spectators use the same session tokens and sockets as players. Rules (`joinAsSpectator`, `setRole`, `removeSpectator`, `reassignHost`) live in `packages/game/src/lobby`. The API refuses player commands from spectators in one place (`GameService.execute`, `NOT_A_PLAYER` unless the handler sets `allowSpectator`), and `GameProjector.privateState` returns nothing for a member outside the game's `turnOrder`.
**Consequences:** no second identity mechanism; privacy for spectators rests on the projector like everything else and is covered by API tests.

### ADR-21 – Replay frames built in the domain from the finished game
**Context:** a step-by-step replay needs the board after every event, but weapons are placed randomly and are not in the event log, and the web must not contain game logic (ADR-2).
**Decision:** `startGame` stores the initial pawn and weapon positions in `PlayState.initial`; the finished play is kept (`FINISHED`, then `Game.lastPlay` until the next start). A pure domain function `buildReplay` folds the event log into `events.length + 1` frames (pawns, weapons, eliminated, active player, last roll, shown card from the k-th `reveals` entry, per-player known cards). The API serves it on demand (now `GET /games/alibi/api/sessions/:id/replay`); the web only switches frames. Rejected: storing snapshots during the game (more state, more code paths) and replaying in the browser (rule logic in the web).
**Consequences:** frames are deterministic and unit-tested in `packages/game/test/replay.test.ts`; only the last game is available and only in memory; a new event type must be handled in `buildReplay` if it changes board state.

### ADR-22 – Game platform: the platform owns rooms and people, a game owns only its mechanics
*Status: Accepted (implemented in batch 07). Supersedes ADR-20.*
**Context:** the product grows into **Party Games**, a platform for several party games. Rooms, joining, invitations, spectators, presence, and later chat, accounts, rankings and game history are the same for every game and must not be duplicated in each game.
**Decision:** a **platform** (`apps/platform-api` and `apps/platform-web`, the shell) owns identity (nickname, theme, locale), rooms, members and roles, invitations, the public room list, presence and the choice of game. Each **game** is an independent app with its own API and web (`games/<id>/{game,contracts,api,web}`) that holds only its mechanics: game setup (e.g. characters, house rules), play, projections, timers, end screen and replay.

Contract (`packages/game-sdk`, the only platform package a game may import besides `packages/ui`):
- **Platform → game API** (`Authorization: Bearer <PLATFORM_SECRET>`, internal network only):
  - `POST /sessions` – create a session;
  - `POST /sessions/:id/players` – add a player; the game accepts or refuses (`GAME_FULL`, `GAME_ALREADY_STARTED`);
  - `DELETE /sessions/:id/players/:playerId?reason=left|kicked|spectate` – the game decides: in setup it removes the player; during play `left` means permanently away, and other reasons are refused;
  - `POST /sessions/:id/events` – `player.presence`, `player.renamed`, `host.changed`, `session.closed`.
- **Player → game API:** socket and HTTP with a **JWT** signed by the platform (`sub`, `nick`, `role`, `sessionId`, `game`; HS256, shared `PLATFORM_SECRET`).
- **Shell → game web:** `mount(el, ctx) → unmount`, where `ctx` carries the token, the member and an observable locale. The theme comes from `data-theme` (ADR-23).

**Who plays is decided by the game.** The platform asks; on refusal the member stays a spectator. Since batch 08 everyone joins as a spectator and the game's web asks to become a player (`role.requested`, ADR-25). This keeps player limits in the game (the platform only shows min/max from its game catalogue).

**Presence:** the platform states the fact (a member is away, a member is a spectator); the game decides what it means for its rules (skip the turn, what a spectator sees).
**Consequences:** no room or presence logic in games; a new game implements only the contract. Rejected: room logic shared as a library inside every game (still duplicated at runtime, and two sources of truth for the members); a player list fixed when the session starts (no inviting during game setup). Game results for history and rankings are a later extension of the same contract. Each service keeps its own state (later its own Redis database, batch 06).

**Implementation clarifications** (the platform never knows the game's phase, so it asks and reacts to refusals):
- *Grace period expired* for a player of a game: the platform calls `DELETE …/players/:id?reason=kicked`. 200 (alibi: setup) → the member is removed from the game and the room. 409 (play / end screen) → the member stays and becomes `away`; the platform sends `player.presence away`. A spectator, or anyone in a room without a game, is simply removed from the room.
- *Away host* is replaced by the first present player, else spectator, in any state of the room (not only on the end screen); the game is told with `host.changed`, and host-only game commands follow the new host.
- *Joining* is always as a spectator, in any phase (batch 08, PD-40); becoming a player is `room:set_role`, which the game may refuse. (`allowSpectators` / `SPECTATORS_DISABLED` were removed.)
- *Leaving* is an explicit room command `room:leave` (reason `left` for the game); a game that has started keeps the player as permanently away.
- `room:select_game` is allowed only while no game is selected (`GAME_ALREADY_SELECTED`); switching goes through `room:change_game`.
- The game's refusal codes (`GAME_FULL`, `GAME_ALREADY_STARTED`) are passed through unchanged to the room command or join request.

### ADR-23 – Games are loaded into the shell with Module Federation
*Status: Accepted (implemented in batch 07).*
**Context:** the shell (navigation, room, later chat) stays on screen while a game runs, and games are built and deployed separately.
**Decision:** Module Federation 2.0 (`@module-federation/vite`). The shell is the host; every game web is a remote that exposes only `./mount` (ADR-22). `react` and `react-dom` are shared singletons; one version for the whole repository through a **pnpm catalog**. Shared look: `packages/ui` (CSS tokens, base components, i18n helpers) is bundled into every app at build time. The theme needs nothing extra: the shell sets `data-theme` on `<html>` and the tokens apply to the game too. Rejected: plain `import()` of an ES module (simpler, no shared React, but the owner wants to use MF), iframes (sizing, focus, URLs).
**Consequences:** a React upgrade is done for all apps at once (the catalog enforces it). Game CSS must not leak into the shell: the remote's `mount` loads the game CSS, which includes `@party-games/ui/styles.css`, so the identical, cascade-layered Tailwind preflight and tokens load a second time – harmless (checked by `apps/e2e/tests/module-federation.spec.ts`); split it only if it ever restyles the shell. The remote entry is a same-origin absolute path (`/games/alibi/remoteEntry.js`), so the game build is always served from the shell's origin. Everything a game gets from the shell goes through `ctx`; there are no globals and no `window` events. The room bar (invite link, members, "Change game") belongs to the shell and stays on screen above the game.

### ADR-24 – A game runs standalone with a dev host
*Status: Accepted (implemented in batch 07).*
**Context:** a game must be developed and tested without starting the platform.
**Decision:** `packages/game-dev-host` is a tiny page without a framework. It creates a session through the game's test API (`POST /testing/sessions`, only with `ENABLE_TEST_API=1`; returns the session and a token for each player and spectator), shows one link per member and calls the game's `mount` with a local `ctx` (locale and theme switch). A game web has two entries: `mount.tsx` (the remote) and `main.tsx` (standalone, using the dev host). Game e2e tests run standalone; platform e2e tests cover the path room → game with the real game.
**Consequences:** most tests do not need the platform. The test API signs tokens with the same secret, so it must never be enabled in production (as ADR-17).

### ADR-25 – Shell ↔ game web communicate with typed events through `ctx`
*Status: Accepted, implemented in batch 08: `role.requested` / `role.refused` (`game-sdk/host.ts`), the shell maps the request to `room:set_role`; the dev host maps it to the game's test API. `game.status` and `ctx.slots`: ADR-27.*
**Context:** micro-frontends (the shell and each game web) need to talk both ways beyond the initial `ctx` (e.g. a spectator choosing a character asks the shell to become a player). Direct calls create tight coupling; an open global bus (`window` events, a shared global emitter) makes contracts implicit, lets any remote listen to anything and is hard to version or trace.
**Decision:** communication between micro-frontends is **event-driven**, but over a **typed channel owned by the contract package** (`@party-games/game-sdk`), not an open bus:
- shell → game: observable streams on `ctx` (like `settings`), carrying events defined in game-sdk;
- game → shell: `ctx.emit(event)`, fire-and-forget; the shell handles the event (or ignores it);
- every event is a discriminated union member (`type` + payload) defined once in game-sdk; an answer, when needed, is another event back (e.g. `role.requested` → `role.refused { code }`), never a return value.
No `window` events, no globals, no direct imports between micro-frontends (ADR-22, ADR-23). Same style as the platform → game API events (`player.presence`, `host.changed`, …).
**Consequences:** one place lists everything the shell and a game can say to each other; a new game implements the same events; events are easy to log in dev. Rejected: an open global event bus (implicit contracts, cross-game leaks), request/response callbacks on `ctx` (couples the game to the shell's command flow).

### ADR-26 – One room URL; `/games/<game>` creates a room
*Status: Accepted (batch 08).*
**Context:** with `/games/<game>/<code>` next to `/room/<code>` the shell had to replace the URL whenever the room's game changed, nginx and the Vite proxy needed a regex that split one path prefix between the shell and the game build, and the invite link differed from the address bar.
**Decision:** the room has one shell route, `/room/<code>` (also the game's `basePath`). `/games/<game>` – exactly, without a trailing slash – is a shell route that creates a room with that game (`POST /api/rooms { game }`). Everything under `/games/<game>/` is the game's build. nginx: `location ~ ^/games/[a-z0-9-]+$` → shell `index.html`; Vite proxy: `/games/alibi/` → alibi-web.
**Consequences:** no URL replacement in the shell; the routing split is "with or without a trailing slash", the same in dev and production. Old `/games/alibi/<code>` links no longer open a room.

### ADR-27 – The game puts its controls into the shell's room bar through slots; it reports only whether play runs
*Status: Accepted (2026-12-23, before merging batch 08).*
**Context:** the shell's room bar already shows the game's name, the room code and the player count; Alibi had a second bar (title + Rules) below it, wasting height. The host also needs to end a running game, and the room bar should stay open during the game's setup and collapse only once play starts. The platform must not learn the game's phase (ADR-22) and must not render game-specific UI.
**Decision:** `GameHostContext.slots = { bar, panel }`: two empty containers the shell renders in its room bar (`bar` on the always-visible line next to the toggle, `panel` among the expanded panel's actions; the panel stays in the DOM while collapsed). The game fills them from its own React tree with `createPortal`, so its controls keep its state and socket. The game reports `ctx.emit({ type: "game.status", playing })` on mount and on every change; the shell collapses the bar while `playing` and expands it otherwise (reset to not playing when the room's game changes). Ending a game early is a game command (Alibi `room:end_game`), with the button injected into `panel` – each game does the same. The dev host renders the slots in its toolbar.
Since ADR-28 the role change does not remount either: `ctx.token`/`ctx.me` became `ctx.session: Observable<{ token, me }>`; the game reconnects its socket with the new token. The host removes members from the game's own list with `member.kick.requested` (→ `room:kick`, refusal `member.kick.refused`).
**Consequences:** one bar per room; the platform stays game-agnostic and phase-agnostic. Rejected: a second MF expose (`./toolbar`, no access to the game's state), declarative button descriptors rendered by the shell (dialogs such as the rules still need the game), a platform "end game" command/session event (the platform would need to know when ending is allowed).

### ADR-28 – One Tailwind build in the shell for the shell and every game
*Status: Accepted (2026-12-23, owner's choice).*
**Context:** the shell and each game web built their own Tailwind CSS from the shared `@party-games/ui` sources plus their own. The same utilities (`px-2`, `sm:px-4`, …) were defined in both stylesheets; the game's, loaded later, won the cascade and restyled the shell (e.g. the header lost `sm:px-4`). The owner wants the micro-frontends to share their common parts.
**Decision:** the shell's `styles.css` scans every game's web sources (`@source "../../../games/<game>/web/src"`) and imports the game's own `game.css` (tokens, `@theme` colours, component CSS – no Tailwind import). A game mounted in the shell loads **no CSS**; its standalone page (dev host, ADR-24) loads the game's full `styles.css` (`@party-games/ui` + `game.css`). `apps/platform-web/turbo.json` lists the games' `src/**` as build inputs so a class added in a game rebuilds the shell.
**Consequences:** each utility is defined once; no cascade fights; less CSS to download. A new game adds three lines to the shell (`@source`, `@import`, turbo input), and a class added in a game needs a shell rebuild (shell and games are built and deployed together from one repo). Rejected: `@scope`-isolated game CSS (rules still duplicated, a CSS transform in the game build, games stay independently deployable – not needed here); a class prefix per game (rewrites every class name).

