# Architecture

How the application is built and the technical requirements every change must respect. Reasons for the main choices are in [`adr.md`](adr.md); the wire protocol is in [`protocol.md`](protocol.md); testing in [`testing.md`](testing.md).

## 1. Stack

| Area | Technology |
|---|---|
| Monorepo | pnpm 10 workspaces, Turborepo 2, TypeScript 5.9 `strict`, Node.js ≥ 22 |
| Domain `games/alibi/game` | Plain TypeScript, **zero runtime dependencies** |
| Contracts `games/alibi/contracts` | Zod 4 schemas + inferred types |
| API `games/alibi/api` | NestJS 11, Socket.IO 4, in-memory repositories |
| Web `games/alibi/web` | React 19, Vite 7, Tailwind CSS 4 (CSS tokens), lucide-react icons, socket.io-client |
| Tests | Vitest (all packages), Testing Library + jsdom (web), `@nestjs/testing` + socket.io-client (API), Playwright (e2e) |
| Lint | ESLint flat config + `eslint-plugin-boundaries` (`eslint.config.mjs`) |
| Deployment | Multi-stage `Dockerfile`, `docker-compose.yml` (platform-api + alibi-api + nginx web, optional Cloudflare Tunnel profile) |

## 2. Layers

```
games/alibi/game        pure domain rules              ◄── the only source of game rules
      ▲
games/alibi/contracts   Zod schemas + types            (imports ids/constants from game)
      ▲                      ▲
games/alibi/api         games/alibi/web                (web: only static data + types from game)
transport, sessions,    views; renders what the
presence, projection,   server allows
timers
      ▲
apps/e2e                black-box Playwright           (may import only contracts)
```

Enforced by `pnpm lint`:
- Dependency direction as above; no reverse imports.
- `games/alibi/web` may import from `@mystery-game/game` only **static data and types** (ids, `BOARD_LAYOUT`, option lists) – a whitelist in `eslint.config.mjs`. It never calls rule functions.
- **Feature folders** in every layer; another feature/module is imported only through its `index.ts` (exception: `game/src/board/layout.ts`). Tests may import fixtures/i18n of other web features.
- `game` and `contracts` are consumed from `dist/` – rebuild them after changes (`pnpm --filter @mystery-game/game --filter @mystery-game/contracts build`).

## 3. Modules

### `games/alibi/game/src`

| Module | Responsibility |
|---|---|
| `shared/` | Types and ids (`types.ts`), `Result` (`ok`/`fail`, `GameErrorCode`), guards (`requireActivePlayer`…), play helpers (`startTurn`, `nextPlayer`, `withEvents`), `shuffle`/random helpers |
| `board/` | `layout.ts` – 24×25 grid, rooms, doors with direction, passages, start squares, render geometry (`BOARD_LAYOUT`) |
| `lobby/` | create/join (player or spectator, `MAX_SPECTATORS`), leave/kick/rename, `setRole`, host fallback, character choice, settings validation (`settings.ts`), `returnToLobby` (host's "New game"), `reassignHost` (away host on the end screen) |
| `setup/` | `startGame`: pawns, weapons, envelope, dealing, turn order |
| `room-cards/` | Laying out face-down room cards, visibility per player |
| `movement/` | Roll, `reachableFor`, move, secret passage |
| `suggestion/` | Suggest, disprove queue, `autoDisprove`, `matchingCards` |
| `accusation/` | Accuse, elimination, win conditions |
| `turn-flow/` | `endTurn`, `availableActions`, timeouts |
| `presence/` | `resolveAway` – skipping away players, auto-disproving for them |
| `replay/` | `replaySource` (finished game: `FINISHED` play or `lastPlay` in the lobby) and `buildReplay` – folds the event log into frames (ADR-21) |

Every rule function is **pure and immutable**: `(game, …args) → GameResult` = `{ ok: true, game } | { ok: false, code }`. No exceptions, no I/O. Randomness via injected `Rng` (`() => number`), time never read inside the domain.

### `games/alibi/contracts/src`

`ids.ts` (Zod enums built from game ids), `session/`, `rooms/` (incl. `RoomInfo`, `MemberRole`), `settings/`, `public-rooms/` (`PublicRoom`), `replay/` (`ReplayResponse`, `ReplayFrame`), `game/` (public/private state, events, commands), `errors.ts` (`errorCodes`, `CommandResult`), `events.ts` (socket event names + typed `ClientToServerEvents` / `ServerToClientEvents`), `testing/` (scenario schema). Compile-time guards keep contract types identical to domain types (e.g. `RoomSettings`).

### `games/alibi/api/src/modules`

| Module | Responsibility |
|---|---|
| `session/` | `SessionRepository` (opaque UUID token → `{ roomCode, playerId }`; the id of a player or spectator), bearer/handshake parsing |
| `rooms/` | HTTP: create / join (role) / info / restore session / replay (`RoomsController`, `RoomsService`) |
| `public-rooms/` | `PublicRoomsService` (which rooms are listed, entry shape) and `PublicRoomsGateway` – unauthenticated read-only namespace `/rooms`, throttled `rooms:list` broadcasts driven by `GameRepository.onChange` (ADR-19) |
| `game/` | `GameGateway` (Socket.IO transport), `GameService` (orchestration, commit pipeline), `commands/` (one handler per socket command + append-only registry `commands/index.ts`), `projection/GameProjector` (visibility), `notifier/` (room + per-player channels), `repository/` (in-memory `GameRepository` with `all()` and an `onChange` listener), `clock/` (`Clock`, `TurnClock`), `rng.ts` |
| `presence/` | `PresenceRegistry` (sockets per player, grace timers), `Timer` abstraction, options from env |
| `testing/` | `POST /testing/rooms/:code/scenario`, only when `ENABLE_TEST_API=1` |
| `shared/` (src) | Zod payload validation, `AppError` → error code mapping filter, ack helper |

### `games/alibi/web/src`

- `app/` – `App`, `AppHeader`, `screens.tsx` (chooses Join / Lobby / Game by state; an open replay wins over `LOBBY` / `FINISHED`), version.
- `features/` – `join`, `public-rooms` (home-screen list, `/rooms` socket), `session`, `lobby` (incl. `RoleToggle`, `SpectatorList`), `game` (provider, context, selectors, `GameScreen` / `GameLayout`, `ActionSection`, `SpectatorBanner`, `EndPanel`), `replay` (`ReplayProvider`, `ReplayControls`, `RevealedCards`, `replayView`), `board`, `players`, `turn` (`TurnPanel`, action registry `actions.ts`, `useCommand`), `suggestion`, `accusation`, `disprove`, `room-cards`, `timer`, `event-log`, `notebook` (UI section "Cards"), `cards` (`CardTile`, `CardSelectGrid`, `CardHint`, avatars, `cardArt.ts`), `room-settings` (`RoomSettingsView`, shared by lobby and game), `rules-help` (header rules summary), `nickname`, `theme`, `locale`.
- `shared/` – `ui/GameTitle`, `errors/`, `lib/router`. Shared components (Button, ModalDialog, Collapsible, Tooltip, ToggleGroup, TextField, ErrorMessage, ScreenLayout), i18n helpers (`defineMessages`, `useT`, locale) and the `localStorage` flag helper come from `@party-games/ui` (`packages/ui`, consumed from source, with the shared CSS tokens in `styles.css`).

## 4. Runtime data flow

### 4.1 Connection

1. `POST /rooms` or `POST /rooms/join` → `{ room, session: { playerId, token } }`. The web stores the session (sessionStorage + localStorage fallback).
2. Socket.IO connects with `auth: { token }`. Handshake middleware resolves the token to `socket.data.{roomCode, playerId}`; an unknown token is rejected (`UNAUTHORIZED`).
3. The socket joins the room channel and `player:<id>` channel; presence marks the member online.
4. The server immediately emits `room:state` and, if a game exists, `game:state` + `game:private` (players of that game only).

Spectators use the same tokens, sessions and sockets as players. The home screen additionally connects – without a token – to the read-only `/rooms` namespace for the public room list (ADR-19).

### 4.2 Command lifecycle

```
client emit("turn:move", payload, ack)
  → GameGateway: find handler in registry, identity from socket.data (never from payload)
  → GameService.execute: Zod-parse payload → spectator? (NOT_A_PLAYER unless handler.allowSpectator)
      → handler.execute(game, playerId, payload, deps)
      → pure domain function → GameResult
  → fail: ack({ ok:false, code })
  → ok:  commit(game):
          settle   (IN_PROGRESS: resolveAway – skip away players / auto-disprove;
                    FINISHED: reassignHost when the host is away; LOBBY: remove away players)
          save     (GameRepository → onChange → throttled rooms:list on /rooms)
          clock.sync (start/pause/resume/cancel countdowns)
          publish  (StatePublisher → GameNotifier) room:state + game:state to the room,
                   game:private to each player
         (skipped when the domain returned the unchanged game)
         ack({ ok:true })
```

Timer expiry and presence changes go through the same `commit` path, so every state change is settled, saved and broadcast identically.

### 4.3 Projections and privacy

`GameProjector` is **the only place** that decides visibility:
- **Public** (`game:state`, to the room): players with card counts and presence, turn order, turn (dice, pending suggestion without cards), pawns, weapons, full event log, winner, envelope only when finished, settings, timer, rooms holding a room card.
- **Private** (`game:private`, per player of the running/finished game; never to spectators – `privateState` returns null for anyone not in `turnOrder`): hand, `availableActions`, `reachable`, `disproveRequest` (matching cards, disprover only), `seenCards`, envelope (only for a player eliminated by a wrong accusation), room cards of rooms the player has stood in.

- **Replay** (`GET /rooms/:code/replay`, any member): `GameProjector.replay` – everything revealed (hands, envelope, room cards, frames from `buildReplay`), but only when `replaySource` finds a finished game (`FINISHED`, or `lastPlay` in the lobby); otherwise `REPLAY_NOT_AVAILABLE`.

Domain events are public by construction (they never contain card ids of shown or room cards). Any new private data requires an API test proving another player's socket never receives it.

### 4.4 Timers

`TurnClock` (`games/alibi/api/src/modules/game/clock/turn-clock.ts`) keeps per-room countdowns using an injected `Clock` and `Timer`:
- A **turn key** (`<gameId>:<index of last turn-start event>`) identifies the current turn; a new key starts a fresh turn countdown.
- While a suggestion is pending the turn countdown is **paused** (remaining time kept) and a disprove countdown runs, keyed by the suggestion.
- On expiry the service re-checks `isCurrent(key)`; stale expiries (turn changed, game ended, room deleted) are ignored. The domain then applies the timeout (end turn / random card).
- The public `timer` field shows the disprove countdown when running, otherwise the turn countdown.

### 4.5 Presence

`PresenceRegistry` counts sockets per member (multiple tabs). On the last disconnect the member becomes `offline` and a grace timer (`PRESENCE_GRACE_MS`, default 30 000 ms) starts; on expiry a spectator is removed (any phase), a player is removed (lobby) or marked `away` (game / end screen), and `commit` settles it (`resolveAway`, or `reassignHost` on the end screen). Reconnecting cancels the timer.

### 4.6 State storage

All rooms, games and sessions live **in memory** behind repository interfaces (`GameRepository`, `SessionRepository`). Restarting the API wipes everything. A room is deleted when its last member (player or spectator) leaves. A finished game is kept for the replay – as `play` while `FINISHED`, then as `Game.lastPlay` in the lobby until the next start (only the last game).

## 5. Web client design

- **State:** `SessionProvider` (session lifecycle) and `GameProvider` (socket, `room`, public `game`, private `me`, `send`) in React context; derived values via **pure selectors** (`features/*/selectors.ts`). No Redux, no router library (tiny History API router with `/` and `/room/<code>`).
- **Replay:** `ReplayProvider` (context) holds the fetched `ReplayResponse`, the current step and the "knowledge" perspective – local per browser; `replayView(replay, step)` turns a frame into a `PublicGameState`, so `GameLayout` renders the replay with the normal board, players bar and log. The web never computes frames.
- **Server-driven UI:** buttons only from `me.availableActions`; clickable board targets only from `me.reachable`. Turn actions are registered in `features/turn/actions.ts` (each action is a component from its own feature).
- **Commands:** `useCommand` emits with ack and exposes pending/error state; errors are translated codes.
- **Shared card UI:** `CardTile`, `CardSelectGrid`, `CardIcon`, `CharacterAvatar`, `EnvelopeCards`; appearance mapped in one place (`cards/cardArt.ts`).
- **Browser storage keys:** `theme`, `locale`, `nickname`, `session:<code>` / `session:last`, `notebook:v2:<gameId>:<playerId>`, `notebook:showPlayers`, `ui:collapsed:<id>`. Every access is wrapped in try/catch.

## 6. Technical requirements (binding)

| Area | Requirement |
|---|---|
| Authority | Server validates everything; client sends intents only. |
| Identity | From the handshake token; never from payload. Host is recognised by `hostId`. |
| Determinism | No `Math.random()`, `Date.now()` or `setTimeout` in logic; inject `Rng`, `Clock`, `Timer`. |
| Errors | Codes, not texts. New `GameErrorCode` → `contracts/errors.ts` → EN+PL in `web/shared/errors/i18n.ts`. |
| Commands | New socket command = `commands/<name>.handler.ts` + one appended entry in `commands/index.ts`; ack with `CommandResult`; state pushed via `game:state` / `game:private`. |
| i18n | Every UI string in `features/<x>/i18n.ts` with `en` and `pl`; `pl` typed by `en` (completeness enforced by TypeScript). |
| Styles | Tailwind with CSS tokens only: shared tokens in `packages/ui/src/styles.css` (`@party-games/ui`), game-only tokens (board, pawns, attention) in `games/alibi/web/src/styles.css`; a new colour = a token defined for both light and dark themes; AA contrast. |
| Motion | Animations only under `prefers-reduced-motion: no-preference`. |
| Accessibility | Interactive elements have a role and an accessible name; tests select by role/label in EN. |
| Storage | `localStorage`/`sessionStorage` always in try/catch; app must work when it throws. |
| Size | Small, focused files; follow existing patterns; no new dependency without a stated reason. |
| Hot files | Append-only (merge conflicts: keep both): `games/alibi/api/src/modules/game/commands/index.ts`, `games/alibi/api/src/modules/testing/scenario.ts`, `games/alibi/contracts/src/testing/index.ts`, `games/alibi/game/src/index.ts`, `games/alibi/web/src/features/game/ActionSection.tsx`, `apps/e2e/pages/GamePage.ts`. |

## 7. Configuration and deployment

| Variable | Default | Used by | Meaning |
|---|---|---|---|
| `PORT` | `3000` | api | HTTP/WS port |
| `WEB_ORIGIN` | `http://localhost:5173` | api | Allowed CORS origin |
| `PRESENCE_GRACE_MS` | `30000` | api | Grace period before a disconnected player is removed / away |
| `ENABLE_TEST_API` | unset | api | `1` enables the scenario endpoint (tests only, never in production) |
| `PLATFORM_SECRET` | required (dev fallback with `ENABLE_TEST_API=1`) | platform-api, alibi-api | Signs/verifies player JWTs; bearer for platform → game calls |
| `GAME_API_URL_ALIBI` | `http://localhost:3000` | platform-api | Alibi API base URL (compose: `http://alibi-api:3000`) |
| `GIT_SHA` | unset | web build (Docker arg) | Short commit hash appended to the version |
| `WEB_PORT`, `TUNNEL_TOKEN` | `8080`, – | compose | Exposed port; Cloudflare Tunnel token (`--profile tunnel`) |

Docker: `docker compose up --build` (needs `PLATFORM_SECRET`) → nginx serves platform-web at `/` (SPA fallback, also for `/games/alibi/<code>`) and the alibi-web build at `/games/alibi/`, and proxies `/api/*` + `/socket.io/*` to platform-api and `/games/alibi/api/*` + `/games/alibi/socket.io/*` to alibi-api (single origin). See the root `README.md` for local dev and tunnel setup.

Continuous deployment: `.github/workflows/deploy.yml` – on push to `main`, a `checks` job (lint, typecheck, unit tests) runs on GitHub-hosted runners; when it passes, a `deploy` job on the self-hosted runner (label `cluedo`) runs `docker compose -p cluedo --env-file /srv/cluedo/.env --profile tunnel up -d --build --wait`. Deploys never overlap (`concurrency: deploy`). E2E tests are not part of the pipeline. Server setup and the required fork-PR approval setting are in the root `README.md`.
