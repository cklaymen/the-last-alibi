# Architecture

How the application is built and the technical requirements every change must respect. Reasons for the main choices are in [`adr.md`](adr.md); the wire protocol is in [`protocol.md`](protocol.md); testing in [`testing.md`](testing.md).

**Party Games** is a **platform** (shell + `platform-api`: people, rooms, presence, public list, choice of game) into which independent **games** are loaded. Today there is one game, **The Last Alibi** (`games/alibi/*`). Platform and game talk only through the contract in `@party-games/game-sdk` (ADR-22); the game web is a Module Federation remote of the shell (ADR-23) and also runs standalone (ADR-24).

## 1. Stack

| Area | Technology |
|---|---|
| Monorepo | pnpm 10 workspaces (+ `catalog:` for react, react-dom, typescript, vite, zod), Turborepo 2, TypeScript 5.9 `strict`, Node.js ≥ 22 |
| Shared UI `packages/ui` | CSS tokens, base components, i18n helpers, storage helper (consumed from source) |
| Contract `packages/game-sdk` | Zod schemas of the session API, JWT claims, sign/verify with `jose`, `GameHostContext` / `MountGame` |
| Platform `apps/platform-api`, `apps/platform-web` | NestJS 11 + Socket.IO 4 (in memory); React 19 + Vite 7 + Tailwind 4, `@module-federation/vite` host |
| Alibi domain `games/alibi/game` | Plain TypeScript, **zero runtime dependencies** |
| Alibi contracts `games/alibi/contracts` | Zod 4 schemas + inferred types |
| Alibi API `games/alibi/api` | NestJS 11, Socket.IO 4, in-memory repository |
| Alibi web `games/alibi/web` | React 19, Vite 7, Tailwind CSS 4 (CSS tokens), lucide-react icons, socket.io-client; MF remote |
| Tests | Vitest (all packages), Testing Library + jsdom (webs), `@nestjs/testing` + socket.io-client (APIs), Playwright (two e2e suites) |
| Lint | ESLint flat config + `eslint-plugin-boundaries` (`eslint.config.mjs`) |
| Deployment | Multi-stage `Dockerfile`, `docker-compose.yml` (platform-api + alibi-api + nginx web, optional Cloudflare Tunnel profile) |

## 2. Packages and layers

```
packages/ui                   @party-games/ui                 tokens, base components, i18n, storage
packages/game-sdk             @party-games/game-sdk           platform ↔ game contract (ADR-22)
packages/game-dev-host        @party-games/game-dev-host      standalone page for a game (ADR-24)
packages/platform-contracts   @party-games/platform-contracts platform HTTP/socket schemas, errors, GAMES catalog

apps/platform-api             @party-games/platform-api       session, rooms (+ pure room rules), presence, public rooms, games client
apps/platform-web             @party-games/platform-web       shell: header, home, room bar, game picker, game slot (MF host)
apps/e2e                      @mystery-game/e2e               platform e2e (platform + real alibi)

games/alibi/game              @mystery-game/game              pure game rules          ◄── the only source of game rules
games/alibi/contracts         @mystery-game/contracts         Zod schemas + types (imports ids from game)
games/alibi/api               @mystery-game/api               game server: session API, game socket, projections, timers, replay
games/alibi/web               @mystery-game/web               views; MF remote (`./mount`) + standalone entry
games/alibi/e2e               @mystery-game/game-e2e          game e2e, standalone (no platform processes)
```

Enforced by `pnpm lint` (`eslint.config.mjs`):
- **Independence:** `games/*` import only `@party-games/game-sdk` and `@party-games/ui` besides their own packages (the alibi API only game-sdk; alibi web also `game-dev-host` in its entries). The platform never imports `games/*`. `apps/e2e` imports only `platform-contracts`, `game-sdk` and alibi `contracts`; `games/alibi/e2e` only alibi `contracts` and `game-sdk`.
- Inside alibi: `game` ← `contracts` ← `api` / `web`; no reverse imports. `games/alibi/web` may import from `@mystery-game/game` only **static data and types** (ids, `BOARD_LAYOUT`, option lists) – a whitelist. It never calls rule functions.
- **Feature folders** in every layer (`platform-api/src/modules/*`, `platform-web/src/features/*`, `games/alibi/{game/src,api/src/modules,web/src/features}/*`); another feature/module is imported only through its `index.ts` (exception: `game/src/board/layout.ts`). Tests may import fixtures/i18n of other web features.
- `game`, `contracts`, `game-sdk` and `platform-contracts` are consumed from `dist/` – rebuild them after changes (`pnpm lint` and `pnpm test:e2e` build them first). `ui` and `game-dev-host` are consumed from source.

## 3. Modules

### `packages/game-sdk/src`

`session.ts` (session API request/event schemas, `removeReasonSchema`, `gameRefusalCodes`), `token.ts` (`GameTokenClaims`, `MemberRole`, `signGameToken(claims, secret, ttl = 24 h)`, `verifyGameToken` – throws `Error("UNAUTHORIZED")`; HS256 with `jose`), `host.ts` (`GameHostContext`, `Observable`, `HostSettings`, `MountGame`), `testing.ts` (`POST /testing/sessions` schemas), `DEV_PLATFORM_SECRET`.

### `apps/platform-api/src/modules`

| Module | Responsibility |
|---|---|
| `session/` | `SessionRepository` (opaque UUID token → `{ roomCode, playerId }`; the id of a player or spectator) |
| `rooms/` | `domain/rooms.ts` – pure room rules (create, join with role, `MAX_SPECTATORS` = 20, unique nicknames, set role, rename, remove/kick, settings, `selectGame`, `changeGame`, `reassignHost`) with tests in `domain/test`; `RoomsService` (membership flow with the game, presence effects, commit = host fallback → save → `room:state` → `host.changed`), `RoomsController` (HTTP), `RoomsGateway` + `rooms.commands.ts` (socket commands), `RoomsNotifier`, in-memory `RoomsRepository` |
| `presence/` | `PresenceRegistry` (sockets per member, grace timers, away set), `Timer`, options from env |
| `public-rooms/` | `PublicRoomsService` (entries, order) and `PublicRoomsGateway` – unauthenticated read-only namespace `/rooms`, throttled `rooms:list` (ADR-19) |
| `games/` | `GamesClient` – HTTP client of the session API (bearer `PLATFORM_SECRET`, base URL per game from `GAME_API_URL_<GAME>`), signs members' game JWTs |
| `shared/` (src) | Zod validation, `AppError` → HTTP status filter, ack helper |

### `games/alibi/game/src`

| Module | Responsibility |
|---|---|
| `shared/` | Types and ids (`types.ts`), `Result` (`ok`/`fail`, `GameErrorCode`), guards (`requireActivePlayer`…), play helpers (`startTurn`, `nextPlayer`, `withEvents`), `shuffle`/random helpers |
| `board/` | `layout.ts` – 24×25 grid, rooms, doors with direction, passages, start squares, render geometry (`BOARD_LAYOUT`) |
| `lobby/` | Game setup: `createGame(sessionId, hostId)`, `addPlayer` (`GAME_ALREADY_STARTED` outside `LOBBY`, `GAME_FULL` above `MAX_PLAYERS` = 6), `removePlayer(game, id, reason)` (`LOBBY`: removed; in play/end screen `left` → `Game.left`, other reasons `GAME_ALREADY_STARTED`), `renamePlayer`, `setHost`, character choice, settings validation (`settings.ts`), `returnToLobby` (host's "New game") |
| `setup/` | `startGame`: pawns, weapons, envelope, dealing, turn order |
| `room-cards/` | Laying out face-down room cards, visibility per player |
| `movement/` | Roll, `reachableFor`, move, secret passage |
| `suggestion/` | Suggest, disprove queue, `autoDisprove`, `matchingCards` |
| `accusation/` | Accuse, elimination, win conditions |
| `turn-flow/` | `endTurn`, `availableActions`, timeouts |
| `presence/` | `resolveAway` – skipping away players (incl. `Game.left`), auto-disproving for them |
| `replay/` | `replaySource` (finished game: `FINISHED` play or `lastPlay` in the lobby) and `buildReplay` – folds the event log into frames (ADR-21) |

Every rule function is **pure and immutable**: `(game, …args) → GameResult` = `{ ok: true, game } | { ok: false, code }`. No exceptions, no I/O. Randomness via injected `Rng` (`() => number`), time never read inside the domain. The game knows no rooms, roles or room settings: `Game.id` is the game id, `Game.sessionId` the platform room code, and a member who is not in `players` is a spectator.

### `games/alibi/contracts/src`

`ids.ts` (Zod enums built from game ids), `rooms/` (`RoomSummary` of the game session – setup/end screen state), `settings/`, `replay/` (`ReplayResponse`, `ReplayFrame`), `game/` (public/private state, events, commands), `errors.ts` (`errorCodes`, `CommandResult`), `events.ts` (socket event names + typed `ClientToServerEvents` / `ServerToClientEvents`), `testing/` (scenario schema). Compile-time guards keep contract types identical to domain types (e.g. `RoomSettings`).

### `games/alibi/api/src/modules`

| Module | Responsibility |
|---|---|
| `auth/` | `AuthService`: bearer `PLATFORM_SECRET` check for the session API, `verifyGameToken` for sockets and the replay |
| `sessions/` | Session API (`SessionsController`, `SessionsService`): create, add/remove player, events (presence → `PresenceStore` + `resolveAway`, rename, `setHost`, `session.closed` → delete the game and disconnect its sockets), `GET /sessions/:id/replay` |
| `game/` | `GameGateway` (Socket.IO transport, JWT handshake), `GameService` (orchestration, commit pipeline), `commands/` (one handler per socket command + append-only registry `commands/index.ts`), `projection/GameProjector` (visibility), `notifier/` (session + per-player channels), `repository/` (in-memory `GameRepository`), `presence.store.ts` (presence reported by the platform), `clock/` (`Clock`, `TurnClock`), `rng.ts` |
| `testing/` | `POST /testing/sessions` and `POST /testing/sessions/:id/scenario`, only when `ENABLE_TEST_API=1` |
| `shared/` (src) | Zod payload validation, `AppError` → error code mapping filter, ack helper |

Global HTTP prefix `/games/alibi/api`, socket path `/games/alibi/socket.io`.

### `apps/platform-web/src`

- `app/` – `App`, `AppHeader` (logo linking home – in a room via the "Leave room" confirmation, nickname in a room, locale, theme), `screens.tsx` (home / `/games/<game>` new-room screen / join-by-link / room = room bar + game picker or game slot; maps the game's `role.requested` to `room:set_role`, ADR-25; holds `playing` from `game.status` and the room bar's slot containers for `ctx.slots`, ADR-27), version.
- `features/` – `join` (home, invite-link and `/games/<game>` screens), `public-rooms` (`/rooms` socket), `session` (`SessionProvider`, `roomsApi`, storage), `room` (`RoomProvider`/context with the room socket and the `game:token`, `RoomBar`, `PlayerList`, `SpectatorList`, `RoomSettingsForm`, `CopyInviteLink`, `ChangeGameButton`, `GamePicker`), `game-slot` (`GameSlot` with `ctx.emit` / `ctx.events`, `remotes.ts` with `import("alibi/mount")`, host settings observable), `nickname`, `theme`, `locale`.
- `shared/` – `errors/` (platform error texts EN+PL), `lib/router` (History API router: `/`, `/room/<code>`, `/games/<game>`), `ui/PlatformTitle`.

### `games/alibi/web/src`

- `mount.tsx` – the MF remote entry (`MountGame`): creates a React root with the game providers, sets the locale from `ctx.settings`; no CSS (the shell's single Tailwind build styles the game, ADR-28). `main.tsx` – standalone entry: `startDevHost({ mount, apiUrl: "/games/alibi/api", game: "alibi" })`.
- `app/` – `App` (connects with `ctx.token`), `screens.tsx` (setup / game / end screen by phase; an open replay wins over `LOBBY` / `FINISHED`), `HostSlots.tsx` (portals Rules into `ctx.slots.bar` and the host's End game into `ctx.slots.panel`; emits `game.status`, ADR-27).
- `features/` – `lobby` (game setup: players with the host's Remove, characters – a spectator's pick is a role request, chosen once the socket reconnected as a player –, "Give up my seat", house rules, last game), `game` (provider, context, selectors, `GameScreen` / `GameLayout`, `ActionSection`, `SpectatorBanner`, `EndPanel`), `replay` (`ReplayProvider`, `ReplayControls`, `RevealedCards`, `replayView`), `board`, `players`, `turn` (`TurnPanel`, action registry `actions.ts`, `useCommand`), `suggestion`, `accusation`, `disprove`, `room-cards`, `timer`, `event-log`, `notebook` (UI section "Cards"), `cards` (`CardTile`, `CardSelectGrid`, `CardHint`, avatars, `cardArt.ts`), `room-settings` (`RoomSettingsView`), `rules-help`.
- `shared/` – `errors/`, `host/` (`HostContext`: `ctx.emit` / `ctx.events` / `ctx.me` / `ctx.slots`, ADR-25, ADR-27). Shared components (Button, ModalDialog, Collapsible, Tooltip, ToggleGroup, TextField, ErrorMessage, ScreenLayout), i18n helpers (`defineMessages`, `useT`, locale) and the `localStorage` helper come from `@party-games/ui`.

## 4. Runtime data flow

### 4.1 URLs (one origin)

| Path | Target |
|---|---|
| `/`, `/room/<code>`, `/games/<game>` (exactly, no trailing slash) | platform-web (SPA fallback) |
| `/api/*`, `/socket.io/*` | platform-api |
| `/games/alibi/remoteEntry.js`, `/games/alibi/assets/*` (everything else under `/games/alibi/`) | alibi-web static build (`base: /games/alibi/`) |
| `/games/alibi/api/*`, `/games/alibi/socket.io/*` | alibi-api |

Production: nginx (`docker/nginx.conf`, `location ~ ^/games/[a-z0-9-]+$` → shell). Dev: the platform-web Vite proxy (alibi-web is matched by the prefix `/games/alibi/`, ADR-26). Every web calls only its own origin; there are no `VITE_*` URLs.

### 4.2 Connection

1. `POST /api/rooms` or `POST /api/rooms/join` → `{ room, session: { playerId, token } }` (platform session token). The shell stores the session (sessionStorage + localStorage fallback).
2. The room socket (`/socket.io`, `auth: { token }`) resolves the token to the room and member (`UNAUTHORIZED` otherwise); presence marks the member online. The server emits `room:state` and, with a selected game, `game:token` = the member's game JWT (claims `sub`, `nick`, `role`, `sessionId` = room code, `game`).
3. The shell's `GameSlot` loads `alibi/mount` and calls `mount(el, ctx)` once per selected game; a new `game:token` (role change) is pushed to `ctx.session` and the game reconnects its socket without remounting.
4. The game connects to its own socket (`/games/alibi/socket.io`, `auth: { token: <JWT> }`). The handshake verifies the JWT (signature, expiry, `game`, known session, and for role `player` that `sub` is a player of the session) and puts `{ sessionId, playerId, role }` into `socket.data`. The server emits the game's `room:state`, `game:state` and – to players only – `game:private`.

The home screen additionally connects – without a token – to the read-only `/rooms` namespace of platform-api (ADR-19).

### 4.3 Membership (platform ↔ game)

The platform asks, the game decides who plays (ADR-22):
- creating a room selects the requested game (`/games/<game>`) or the only catalog game right away: `POST /sessions`; the host starts as a spectator;
- `room:select_game` → `POST /sessions`, then `POST /sessions/:id/players` for every player in join order; refused ones become spectators;
- joining is always as a spectator (no game call); the game's web asks to play (`role.requested` → `room:set_role`, ADR-25);
- spectator → player → `POST …/players`; player → spectator, kick, leave → `DELETE …/players/:id?reason=spectate|kicked|left`; a 409 refuses the room command with the same code;
- rename → `player.renamed`; host change → `host.changed`; "Change game" or the room deleted → `session.closed`.

### 4.4 Game command lifecycle (alibi)

```
client emit("turn:move", payload, ack)
  → GameGateway: find handler in registry, identity from socket.data (never from payload)
  → GameService.execute: Zod-parse payload → spectator? (NOT_A_PLAYER unless handler.allowSpectator)
      → handler.execute(game, playerId, payload, deps)
      → pure domain function → GameResult
  → fail: ack({ ok:false, code })
  → ok:  commit(game):
          settle   (IN_PROGRESS: resolveAway – skip away players / auto-disprove)
          save     (GameRepository)
          clock.sync (start/pause/resume/cancel countdowns)
          publish  (StatePublisher → GameNotifier) room:state + game:state to the session,
                   game:private to each player
         (skipped when the domain returned the unchanged game)
         ack({ ok:true })
```

Timer expiry and session API calls (players, events) go through the same `commit` path, so every state change is settled, saved and broadcast identically. Room commands in platform-api follow the same pattern in `RoomsService.commit` (host fallback → save → `room:state` → `host.changed` to the game; an empty room is deleted with `session.closed`).

### 4.5 Projections and privacy

`GameProjector` is **the only place** that decides visibility:
- **Public** (`game:state`, to the session): players with card counts and presence, turn order, turn (dice, pending suggestion without cards), pawns, weapons, full event log, winner, envelope only when finished, settings, timer, rooms holding a room card.
- **Private** (`game:private`, per player of the running/finished game; never to spectators – spectator sockets do not join player channels and `privateState` returns null for anyone not in `turnOrder`): hand, `availableActions`, `reachable`, `disproveRequest` (matching cards, disprover only), `seenCards`, envelope (only for a player eliminated by a wrong accusation), room cards of rooms the player has stood in.
- **Replay** (`GET /games/alibi/api/sessions/:id/replay`, any member's JWT): `GameProjector.replay` – everything revealed (hands, envelope, room cards, frames from `buildReplay`), but only when `replaySource` finds a finished game (`FINISHED`, or `lastPlay` in the lobby); otherwise `REPLAY_NOT_AVAILABLE`.

Domain events are public by construction (they never contain card ids of shown or room cards). Any new private data requires an API test proving another player's socket never receives it. The platform never sees game state: its room state carries only members, roles, presence, settings and the selected game.

### 4.6 Timers

`TurnClock` (`games/alibi/api/src/modules/game/clock/turn-clock.ts`) keeps per-session countdowns using an injected `Clock` and `Timer`:
- A **turn key** (`<gameId>:<index of last turn-start event>`) identifies the current turn; a new key starts a fresh turn countdown.
- While a suggestion is pending the turn countdown is **paused** (remaining time kept) and a disprove countdown runs, keyed by the suggestion.
- On expiry the service re-checks `isCurrent(key)`; stale expiries (turn changed, game ended, session closed) are ignored. The domain then applies the timeout (end turn / random card).
- The public `timer` field shows the disprove countdown when running, otherwise the turn countdown.

### 4.7 Presence

The platform states the fact, the game decides the effect. `PresenceRegistry` (platform-api) counts sockets per member (multiple tabs; room sockets only). On the last disconnect the member becomes `offline` and a grace timer (`PRESENCE_GRACE_MS`, default 30 000 ms) starts; reconnecting cancels it. Every change of a player of a game is sent to the game as `player.presence`. On expiry:
- no game selected, or a spectator → removed from the room;
- a player with a game → the platform asks the game `DELETE …/players/:id?reason=kicked`: in setup the game removes the player (and the platform removes them from the room); during play or on the end screen the game refuses (409), so the member stays and becomes `away` (`player.presence away`) – the game skips their turns and shows cards for them (`resolveAway`).
- An away host is replaced by the first present player, else spectator, in any state (`host.changed` to the game).

### 4.8 State storage

All state lives **in memory**, in each service separately: platform-api keeps rooms, session tokens and presence; alibi-api keeps one `Game` per session (plus presence reported by the platform). Restarting an API wipes its state. A room is deleted when its last member leaves (the game session is closed). A finished game is kept for the replay – as `play` while `FINISHED`, then as `Game.lastPlay` in the lobby until the next start (only the last game).

## 5. Web client design

- **Shell:** `SessionProvider` (session lifecycle) and `RoomProvider` (room socket, `room`, my id, `gameToken`, `send`, `leave`) in React context. The shell sets `data-theme` on `<html>` (inline script in `index.html`, no flash) and passes the locale to the game through `ctx.settings`.
- **Game slot (MF host):** remotes are declared in `apps/platform-web/vite.config.ts` from the `GAMES` catalog (`entry: /games/alibi/remoteEntry.js`); `react` and `react-dom` are shared singletons. `GameSlot` mounts into a fresh element and unmounts on leave / token change.
- **Game:** `GameProvider` (game socket, `room`, public `game`, private `me`, `send`) in React context; derived values via **pure selectors** (`features/*/selectors.ts`). Spectator = my id not in `room.players`. No Redux, no router library in either web.
- **Replay:** `ReplayProvider` (context) holds the fetched `ReplayResponse`, the current step and the "knowledge" perspective – local per browser; `replayView(replay, step)` turns a frame into a `PublicGameState`, so `GameLayout` renders the replay with the normal board, players bar and log. The web never computes frames.
- **Server-driven UI:** buttons only from `me.availableActions`; clickable board targets only from `me.reachable`. Turn actions are registered in `features/turn/actions.ts` (each action is a component from its own feature).
- **Commands:** `useCommand` emits with ack and exposes pending/error state; errors are translated codes.
- **Shared card UI:** `CardTile`, `CardSelectGrid`, `CardIcon`, `CharacterAvatar`, `EnvelopeCards`; appearance mapped in one place (`cards/cardArt.ts`).
- **Browser storage keys:** shell – `theme`, `locale`, `nickname`, `session:<code>` / `session:last`, `ui:collapsed:room-members`; game – `locale` (written by `mount`), `notebook:v2:<gameId>:<playerId>`, `notebook:showPlayers`, `ui:collapsed:<id>`. Every access is wrapped in try/catch.

## 6. Technical requirements (binding)

| Area | Requirement |
|---|---|
| Authority | Servers validate everything; clients send intents only. The game decides who plays; the platform decides who is a member and their role. |
| Identity | From the handshake token (platform: session token; game: platform-signed JWT); never from payload. Host is recognised by `hostId`. |
| Independence | Games depend only on `game-sdk` and `ui`; the platform never imports a game; everything a game gets from the shell goes through `ctx`. |
| Determinism | No `Math.random()`, `Date.now()` or `setTimeout` in logic; inject `Rng`, `Clock`, `Timer`. |
| Errors | Codes, not texts. New alibi `GameErrorCode` → `games/alibi/contracts/src/errors.ts` → EN+PL in `games/alibi/web/src/shared/errors/i18n.ts`. New platform code → `packages/platform-contracts/src/errors.ts` → EN+PL in `apps/platform-web/src/shared/errors/i18n.ts`. |
| Commands | New alibi socket command = `commands/<name>.handler.ts` + one appended entry in `commands/index.ts`; new room command = one entry in `rooms.commands.ts` + `ClientToServerEvents`. Ack with `CommandResult`; state pushed separately. |
| i18n | Every UI string in `features/<x>/i18n.ts` with `en` and `pl`; `pl` typed by `en` (completeness enforced by TypeScript). |
| Styles | Tailwind with CSS tokens only: shared tokens in `packages/ui/src/styles.css`, game-only tokens (board, pawns, attention) in `games/alibi/web/src/game.css`; one Tailwind build in the shell for shell + games (ADR-28: `@source` + `@import` per game, turbo inputs), the standalone game page loads `games/alibi/web/src/styles.css`; a new colour = a token defined for both light and dark themes; AA contrast. |
| Motion | Animations only under `prefers-reduced-motion: no-preference`. |
| Accessibility | Interactive elements have a role and an accessible name; tests select by role/label in EN. |
| Storage | `localStorage`/`sessionStorage` always in try/catch; app must work when it throws. |
| Size | Small, focused files; follow existing patterns; no new dependency without a stated reason. |
| Hot files | Append-only (merge conflicts: keep both): `games/alibi/api/src/modules/game/commands/index.ts`, `games/alibi/api/src/modules/testing/scenario.ts`, `games/alibi/contracts/src/testing/index.ts`, `games/alibi/game/src/index.ts`, `games/alibi/web/src/features/game/ActionSection.tsx`, `games/alibi/e2e/pages/GamePage.ts`, `apps/platform-api/src/modules/rooms/rooms.commands.ts`, `packages/platform-contracts/src/events.ts`. |

## 7. Configuration and deployment

| Variable | Default | Used by | Meaning |
|---|---|---|---|
| `PORT` | `3001` / `3000` | platform-api / alibi-api | HTTP/WS port |
| `WEB_ORIGIN` | `http://localhost:5173` | both APIs | Allowed CORS origin |
| `PLATFORM_SECRET` | required (with `ENABLE_TEST_API=1` falls back to `DEV_PLATFORM_SECRET`) | platform-api, alibi-api | Signs/verifies player JWTs; bearer for platform → game calls |
| `GAME_API_URL_ALIBI` | `http://localhost:3000` | platform-api | Alibi API base URL (compose: `http://alibi-api:3000`) |
| `PRESENCE_GRACE_MS` | `30000` | platform-api | Grace period before a disconnected member is removed / away |
| `ENABLE_TEST_API` | unset | alibi-api, platform-api | `1` enables the alibi test API and the dev secret fallback (tests and dev only, never in production) |
| `PLATFORM_API_URL`, `ALIBI_API_URL`, `ALIBI_WEB_URL` | `http://localhost:3001`, `:3000`, `:5173` | platform-web / alibi-web dev servers | Vite proxy targets |
| `GIT_SHA` | unset | web build (Docker arg) | Short commit hash appended to the version |
| `WEB_PORT`, `TUNNEL_TOKEN` | `8080`, – | compose | Exposed port; Cloudflare Tunnel token (`--profile tunnel`) |

Dev: `pnpm dev` (root, `ENABLE_TEST_API=1`) starts platform-api :3001, alibi-api :3000, alibi-web :5173 and platform-web :5170 – open <http://localhost:5170>. The game alone: alibi-api + alibi-web, open <http://localhost:5173/games/alibi/> (dev host).

Docker: `docker compose up --build` (needs `PLATFORM_SECRET`) → targets `platform-api`, `alibi-api` and `web` (nginx serves platform-web at `/` with SPA fallback, also for `/games/<game>`, and the alibi-web build at `/games/alibi/`, and proxies `/api/*` + `/socket.io/*` to platform-api and `/games/alibi/api/*` + `/games/alibi/socket.io/*` to alibi-api – single origin). See the root `README.md` for local dev and tunnel setup.

Continuous deployment: `.github/workflows/deploy.yml` – on push to `main`, a `checks` job (lint, typecheck, unit tests) runs on GitHub-hosted runners; when it passes, a `deploy` job on the self-hosted runner (label `cluedo`) runs `docker compose -p cluedo --env-file /srv/cluedo/.env --profile tunnel up -d --build --wait`. Pull requests to `main` run only the `checks` job; `deploy` is skipped for them. Deploys never overlap (`concurrency: deploy` on the deploy job). E2E tests are not part of the pipeline. Server setup and the required fork-PR approval setting are in the root `README.md`.
