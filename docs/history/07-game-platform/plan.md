> **Archived – not current.** Kept for history only. Current state: [`docs/README.md`](../../README.md). Do not use this file as a source of requirements or tasks.

# Batch 07 Implementation Plan – Party Games platform (shell + game remotes)

> **How to start a task (new chat):** *"Implement task `P0` from `docs/todo-plan.md`. First read: Global Constraints, Review Focus and your task. Spec: `docs/todo.md` → batch 07. Decisions: ADR-22…24 in `docs/technical/adr.md`."* Work inline, one task at a time. Tick `[x]` here when a task is done and commit on the `platform` branch.

**Goal:** split the current app into a **platform** (shell and `platform-api`: identity, rooms, members, presence, public list, choice of game) and an independent **game** (`games/alibi/*`: setup, play, end screen, replay), loaded into the shell with Module Federation. Same behaviour as today, in new places.

**Architecture:** platform ↔ game through one contract (`@party-games/game-sdk`): a session API (`POST /sessions`, `POST /sessions/:id/events`), a platform-signed JWT for players, and `mount(el, ctx)` in the browser. Rooms move out of the game domain. The platform asks the game to add or remove players; the game accepts or refuses (full / already started), so people can join through the invite link until play starts.

**Tech stack:** as today, plus `@module-federation/vite` (MF 2.0; reason: ADR-23) and `jose` (JWT, isomorphic, zero dependencies; reason: ADR-22). pnpm catalog for `react`, `react-dom`, `typescript`, `vite`, `zod`.

## Target structure

```
packages/ui                @party-games/ui               CSS tokens (styles.css), shared/ui components, i18n helpers, storage helper
packages/game-sdk          @party-games/game-sdk         ctx types, session API + event schemas (Zod), JWT claims, sign/verify (jose)
packages/game-dev-host     @party-games/game-dev-host    standalone page for a game (ADR-24)
packages/platform-contracts @party-games/platform-contracts  platform HTTP/socket schemas, errors, game catalog
apps/platform-api          @party-games/platform-api     NestJS: session, rooms (+ pure rules), presence, public-rooms, games (client of game APIs)
apps/platform-web          @party-games/platform-web     shell: header, home, room, game slot (MF host)
apps/e2e                   platform e2e (platform + real alibi)
games/alibi/game           @mystery-game/game      pure rules (no joining, roles or room settings)
games/alibi/contracts      @mystery-game/contracts
games/alibi/api            @mystery-game/api       game server: sessions, game socket, replay, testing
games/alibi/web            @mystery-game/web       MF remote (`./mount`) + standalone entry
games/alibi/e2e            game e2e, standalone
```

URLs (one origin, nginx in production, Vite proxy in dev):

| Path | Target |
|---|---|
| `/`, `/room/<code>`, `/games/alibi/<code>` | platform-web (SPA fallback) |
| `/api/*`, `/socket.io/*` | platform-api |
| `/games/alibi/assets/*`, `/games/alibi/remoteEntry.js` | alibi-web static build (`base: /games/alibi/`) |
| `/games/alibi/api/*`, `/games/alibi/socket.io/*` | alibi-api |

## Contract (`@party-games/game-sdk`)

```ts
export type MemberRole = "player" | "spectator";
export interface GameTokenClaims { sub: string; nick: string; role: MemberRole; sessionId: string; game: string }
export const sessionPlayerSchema = z.object({ id: z.string(), nick: z.string() });
// POST /sessions                                  → 201 (idempotent for the same sessionId)
export const createSessionRequestSchema = z.object({ sessionId: z.string(), hostId: z.string() });
// POST /sessions/:id/players                      → 200 | 409 { code: "GAME_FULL" | "GAME_ALREADY_STARTED" }
export const addPlayerRequestSchema = sessionPlayerSchema;
// DELETE /sessions/:id/players/:playerId?reason=  → 200 | 409 { code: "GAME_ALREADY_STARTED" }
//   setup phase: removed for any reason; during play: "left" = permanently away (200), "kicked"/"spectate" = 409
export const removeReasonSchema = z.enum(["left", "kicked", "spectate"]);
// POST /sessions/:id/events                       → 200 (ignored for an unknown/closed session)
export const sessionEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("player.presence"), playerId: z.string(), status: z.enum(["online", "offline", "away"]) }),
  z.object({ type: z.literal("player.renamed"), playerId: z.string(), nick: z.string() }),
  z.object({ type: z.literal("host.changed"), hostId: z.string() }),
  z.object({ type: z.literal("session.closed") }),
]);
export const gameRefusalCodes = ["GAME_FULL", "GAME_ALREADY_STARTED"] as const;
export interface Observable<T> { get(): T; subscribe(fn: (value: T) => void): () => void }
export interface HostSettings { locale: "en" | "pl" }   // theme: data-theme on <html> (ADR-23)
export interface GameHostContext {
  token: string;                                   // JWT for the game API
  me: { id: string; nick: string; role: MemberRole };
  settings: Observable<HostSettings>;
  basePath: string;                                // "/games/alibi/<code>"
}
export type MountGame = (el: HTMLElement, ctx: GameHostContext) => () => void;
export function signGameToken(claims: GameTokenClaims, secret: string): Promise<string>;
export function verifyGameToken(token: string, secret: string): Promise<GameTokenClaims>;  // throws → UNAUTHORIZED
```

`sessionId` = room code (one session per room at a time). The platform creates it, so the game needs no id generator. The platform reissues a member's token when their role changes; the shell then remounts the game.

**Membership flow (platform side):**
- selecting a game → `POST /sessions`, then `POST /players` for each member with role `player`, in join order; a refusal makes that member a spectator;
- joining the room as a player → `POST /players`; on refusal → spectator if `allowSpectators`, otherwise the join fails with the game's code;
- role player → spectator, kick, leave → `DELETE /players` with the reason; a 409 refuses the room command with the same code;
- spectator → player → `POST /players`;
- "Change game" → `session.closed`, `room.game = null`;
- the room is deleted → `session.closed`.

## Global Constraints

- **No new features.** Behaviour stays as today, except the intended changes in `docs/todo.md` → batch 07: the room/game split, the room bar with the invite link, game choice, "Change game", joining as a player until play starts, and public list entries without house rules.
- **Simplest first:** move code, do not rewrite it. Reuse the existing components (join, public rooms, lobby member list, `RoleToggle`, `SpectatorList`, nickname, theme, locale, `AppHeader`) in platform-web. Move the pure room rules (join, roles, host fallback, limits) from `games/alibi/game/src/lobby` to `apps/platform-api/src/modules/rooms/domain`, together with their tests.
- **Independence:**
  - `games/*` imports only `@party-games/game-sdk` and `@party-games/ui` (plus its own packages);
  - the platform never imports `games/*`;
  - `apps/e2e` imports only `@party-games/platform-contracts`, `@party-games/game-sdk` and `games/alibi/contracts`;
  - all of this is enforced in `eslint.config.mjs`.
- **State in memory** as today (Redis = batch 06). One process per API.
- **Secret:** one `PLATFORM_SECRET` (a random string) known to both APIs. The platform signs player JWTs with it, and the game verifies them. Platform → game HTTP calls send it as `Authorization: Bearer <PLATFORM_SECRET>`; there is no separate service token, because the calls go only over the internal network. Without it an API refuses to start, except with `ENABLE_TEST_API=1`, which uses a fixed dev secret.
- Existing rules from `CLAUDE.md` still apply: domain purity, error codes with EN+PL translations, i18n, CSS tokens, accessibility, `localStorage` in try/catch.
- **Branch:** the whole batch is done on the integration branch `platform` (each task commits there). `main` is merged only after P8, because a push to `main` deploys.
- **Way of working:** the simplest solution that works; no overengineering. If something costs a lot of tokens or effort, look for a simpler alternative first.
- **Tests per task: the minimum that tells you something.** Run only the tests of the packages or specs the task touched (and `typecheck`/`lint` of those packages); no full suite per task. The full Done command (`CLAUDE.md`) runs once, at P8.

## Review Focus

1. **Token trust:** game API accepts only valid JWTs for its own `game` and `sessionId`; `role: spectator` never receives `game:private` and is refused by player commands (`NOT_A_PLAYER`). → API tests in P4.
2. **Presence mapping:** platform `away` during a game → game `resolveAway` (turn skipped, card shown); back `online` → normal turns. → API tests in P4 + P6, one e2e in `apps/e2e`.
3. **Membership:** joining through the link during game setup → player; when full or play has started → spectator (or refused if spectators are off); kick / role switch during play refused with the game's code; "Change game" and the last member leaving close the session; a late event for a closed session is ignored. → API tests in P4 (game side) and P6 (platform side with a fake game API), e2e in P7.
4. **MF:** a single React instance (no "invalid hook call"); the game's CSS loads with the remote and does not restyle the shell. → e2e in P7.
5. **Standalone parity:** every game e2e runs without platform processes.

## Order

```
P0 → P1 → P2 → P3 → P4 → P5 → P6 → P7 → P8 → D1
```

Sequential, inline. P6 needs only P2, so it may go before P3–P5 if preferred.

---

## P0 – Monorepo layout (no behaviour change)

- [x] `git mv` `packages/game|contracts` → `games/alibi/game|contracts`, `apps/api|web` → `games/alibi/api|web`. `apps/e2e` stays (P5 splits it).
- [x] `pnpm-workspace.yaml`: add `games/*/*` and a `catalog:` (react, react-dom, typescript, vite, zod). Use `catalog:` in every `package.json`.
- [x] Update paths in `eslint.config.mjs`, `turbo.json`, `tsconfig` references, `Dockerfile`, `docker-compose.yml`, `.github/workflows/deploy.yml` and the root scripts (`lint`, `test:e2e` build filters).
- **Done:** `pnpm lint && pnpm typecheck && pnpm build` green and a few e2e smoke specs (e.g. `lobby`, `turn`) – it is a move only.

## P1 – `@party-games/ui`

- [x] Create `packages/ui` and move into it:
  - tokens and base CSS from `games/alibi/web/src/styles.css` (the game keeps only its own tokens, e.g. board and card colours);
  - `shared/ui/*` (Button, ModalDialog, Collapsible, Tooltip, ToggleGroup, TextField, ErrorMessage, ScreenLayout);
  - `shared/i18n` helpers;
  - `shared/lib/storage.ts`.
- [x] Alibi web imports them from `@party-games/ui`. Move the tests with the components.
- **Done:** web unit tests + `pnpm build` green; e2e `layout` only.

## P2 – `@party-games/game-sdk` and `@party-games/game-dev-host`

- [x] `packages/game-sdk`: the contract above with unit tests (sign → verify round trip, wrong secret/expired → error, schemas).
- [x] `packages/game-dev-host`: `startDevHost({ mount, apiUrl, game })`, plain DOM:
  - without `?token`: a form with the number of players and spectators → `POST {apiUrl}/testing/sessions` → links `?token=…` (one per member);
  - with `?token`: mounts the game with a local `ctx` and offers a locale/theme switch.
- **Done:** unit tests green.

## P3 – Alibi domain without rooms

- [x] `games/alibi/game/src/lobby`:
  - `createGame(sessionId, hostId)` (no players) replaces create;
  - `addPlayer(game, {id, nick})` – existing join rules for a player: `LOBBY` only (`GAME_ALREADY_STARTED`), at most 6 (`GAME_FULL`);
  - `removePlayer(game, id, reason)` – `LOBBY`: remove (existing leave/kick); `IN_PROGRESS`/`FINISHED`: `left` → permanently away, otherwise `GAME_ALREADY_STARTED`;
  - `renamePlayer` and `setHost(game, hostId)` (replaces `reassignHost` driven by presence; the host may be a non-player);
  - remove `joinAsSpectator`, `setRole`, `removeSpectator`, the `visibility` / `allowSpectators` settings and `Game.spectators`;
  - keep `chooseCharacter`, `updateSettings`, `startGame`, `returnToLobby`, removing an away player while in `LOBBY`.
- [x] Remove the error codes that are no longer used (contracts + web i18n). Update `replay` / `presence` only where `spectators` was used.
- [x] Copy the removed room rules and their tests to `apps/platform-api/src/modules/rooms/domain` (used in P6).
- **Done:** `games/alibi/game` tests green (api/web are fixed in P4/P5; on the `platform` branch it is fine if they are red only between P3 and P5).

## P4 – Alibi API as a game server

- [x] New module `sessions`:
  - the four endpoints of the contract (bearer `PLATFORM_SECRET`, Zod from `game-sdk`);
  - players → `addPlayer` / `removePlayer`; events → `commit` pipeline: presence → `resolveAway`, `player.renamed` → `renamePlayer`, `host.changed` → `setHost`, `session.closed` → delete the game.
- [x] Socket handshake: `verifyGameToken` → `socket.data.{sessionId, playerId, role}`. Spectators get the public state only.
- [x] `GET /sessions/:id/replay` (bearer JWT).
- [x] Remove the modules `rooms`, `session`, `public-rooms` and `presence`. Presence in the public state comes from events.
- [x] Testing:
  - `POST /testing/sessions {players, spectators}` → `{ sessionId, tokens: [{ id, nick, role, token }] }`;
  - scenario at `POST /testing/sessions/:id/scenario` (same schema).
- [x] Global prefix `/games/alibi/api` and socket path `/games/alibi/socket.io`.
- **Done:** API tests rewritten for sessions; privacy tests for spectators and players kept; Review Focus 1–3 covered.

## P5 – Alibi web as an MF remote + standalone

- [x] `src/mount.tsx` (`MountGame`): creates a React root and renders the game providers with `ctx`. The locale comes from `ctx.settings`, the token from `ctx.token`.
- [x] `src/main.tsx`: `startDevHost({ mount, apiUrl: "/games/alibi/api", game: "alibi" })`.
- [x] `vite.config.ts`: `base: "/games/alibi/"`, `@module-federation/vite` with `name: "alibi"`, `exposes: { "./mount": "./src/mount.tsx" }`, shared react/react-dom singletons.
- [x] Remove the features that move to the platform (`join`, `public-rooms`, `session`, `nickname`, `theme`, `locale`, the member/role parts of `lobby`, `AppHeader`). The game screen gets the rules help button (was in the header).
- [x] `games/alibi/e2e`:
  - move the game specs from `apps/e2e` (game-start, board, turn, suggestion, accusation, notebook, room-cards, timer, dialogs, layout, rules-help, settings – the game part, replay, spectator view);
  - fixtures create sessions via `/testing/sessions` and open `?token=…`;
  - the webServer starts only alibi-api + alibi-web.
- **Done:** web unit tests + `games/alibi/e2e` green without the platform.

## P6 – Platform API

- [x] `packages/platform-contracts`:
  - moved schemas: rooms, session, public rooms, members and roles, room settings (`visibility`, `allowSpectators`), errors;
  - `GAMES` catalog: `{ id: "alibi", minPlayers: 2, maxPlayers: 6, remote: "/games/alibi/remoteEntry.js" }`.
- [x] `apps/platform-api`, moved from alibi-api and the rules from P3:
  - `session` (token → room + member);
  - `rooms` (create – auto-selects the game when the catalog has one / join with role / leave / kick / setRole / rename / settings / `selectGame` / `changeGame`), following the membership flow above;
  - `presence` (`PresenceRegistry`, grace): without a game, away = removed from the room; with a game, away → `player.presence` to the game (and a spectator is removed, as today);
  - `public-rooms` (`/rooms` namespace, ADR-19; entry: host, game, players / max, spectators);
  - `games` (HTTP client of the contract with the bearer secret; URLs from env `GAME_API_URL_ALIBI`; sends each member their `game:token` on the room socket).
- [x] Room state: `game: GameId | null` (no separate phases). The game's own phase (setup / play / end) is never stored in the platform.
- **Done:** API tests (moved and adapted), including the game API as an HTTP fake; Review Focus 2–3 on the platform side.

## P7 – Platform web (shell, MF host)

- [x] `apps/platform-web`:
  - moved features: header (nickname, theme, locale, version), home (create / join, public list);
  - **room bar** (always visible in a room): code, "Copy invite link" (`/room/<code>`), members with role and presence (reuse `RoleToggle`, `SpectatorList` and the lobby member list), room settings for the host, "Change game" for the host (with confirmation);
  - content: game picker (cards with name and "2–6 players" from the catalog) when `room.game` is null, otherwise `GameSlot`;
  - router: `/`, `/room/<code>`, `/games/alibi/<code>`; each redirects to the right one for the room state.
- [x] `features/game-slot`:
  - `@module-federation/vite` host with remote `alibi` from the catalog;
  - `GameSlot` mounts `alibi/mount` with `ctx` (token from the room socket, `settings` observable from the locale provider); remounts when the token changes;
  - unmount on leave.
- [x] Dev: Vite proxy `/games/alibi` → alibi-web dev server, `/games/alibi/api|socket.io` → alibi-api, `/api|socket.io` → platform-api. Root `pnpm dev` starts all four.
- [x] `apps/e2e` (platform):
  - lobby, room-access, public-rooms, spectators (joining, roles, kick), presence, preferences (theme, locale and nickname reach the game);
  - full paths: create room → game setup → second player joins through the invite link as a player → start → move; a third person joining during play becomes a spectator; "Change game" returns everyone to the picker;
  - the webServer starts all four processes.
- **Done:** web unit tests + `apps/e2e` green; Review Focus 4.

## P8 – Deployment

- [x] `Dockerfile` targets:
  - `platform-api` and `alibi-api`;
  - `web`: nginx with platform-web at `/` and alibi-web at `/games/alibi/`.
- [x] `docker/nginx.conf` routes per the URL table above.
- [x] `docker-compose.yml`: `platform-api` and `alibi-api` services, `web`, `cloudflared`. `PLATFORM_SECRET` for both APIs, `GAME_API_URL_ALIBI=http://alibi-api:3000` for the platform.
- [x] `deploy.yml` checks for the new paths. `.env` on the server needs `PLATFORM_SECRET`: tell the owner before merging.
- **Done:** full Done command green (both e2e suites); `docker compose up --build` works locally. Then merge `platform` → `main` (the owner decides when to push).

## D1 – Docs + archive

- [x] Update the docs listed in `docs/todo.md` → batch 07 → "Dokumentacja":
  - remove the "being implemented" status from ADR-22…24;
  - mark ADR-20 *Superseded by ADR-22*;
  - update `CLAUDE.md` (layers, commands, hot files, Done = both e2e suites).
- [x] Archive to `docs/history/07-game-platform/`.
