# Party Games – The Last Alibi

**Party Games** is a platform for online party games: a shell with nickname, theme, language, rooms with invite links, players and spectators, presence and a live public room list. Games are independent apps (own API and web) loaded into the shell with Module Federation.

The first game, **The Last Alibi**, is an online deduction board game for 2–6 players (a "who, with what, and where" mechanic) with its own original presentation. Players join a room via a code, an invite link or the public room list, pick a character, and then take turns rolling dice, moving around the board, suggesting, disproving, and accusing. The first player to correctly name the contents of the envelope wins.

- mobile first, responsive layout on desktop;
- light / dark / system theme, PL / EN interface;
- detective notebook saved in the browser;
- one room address and invite link (`/room/<code>`), `/games/alibi` creates a room with the game; remembered nickname, nickname change inside a room; everyone joins as a spectator and becomes a player by picking a character;
- collapsible room bar always on screen: code, game and player count; expanded: invite link, members, room settings, "Change game", "Leave room";
- player presence: after 30 s of absence a player leaves the game setup; during a game their turns are skipped and the server shows cards on their behalf;
- public rooms listed live on the home screen; spectators who watch a game without seeing any cards;
- after a game ends, an end screen with the solution and a step-by-step replay with all cards revealed; the host's "New game" returns everyone to the game setup.

Documentation: [`docs/README.md`](docs/README.md) – features ([`docs/product/features.md`](docs/product/features.md)), game rules ([`docs/product/game-rules.md`](docs/product/game-rules.md), the "Implementation clarifications" section is binding), decisions, architecture, protocol and testing.

## Technologies

| Area | Technologies |
|---|---|
| Monorepo | pnpm 10 (workspaces + catalog), Turborepo 2, TypeScript 5.9 (strict), Node.js ≥ 22 |
| Shared | `packages/ui` (CSS tokens, base components, i18n), `packages/game-sdk` (platform ↔ game contract, JWT with `jose`), `packages/game-dev-host`, `packages/platform-contracts` |
| Platform | `apps/platform-api` (NestJS 11, Socket.IO 4), `apps/platform-web` (React 19, Vite 7, Tailwind CSS 4, `@module-federation/vite` host) |
| Game domain (`games/alibi/game`) | pure TypeScript with no runtime dependencies, immutable functions returning `Result`, injected RNG |
| Game contracts (`games/alibi/contracts`) | Zod 4 – HTTP/WebSocket schemas, Socket.IO event types, error codes |
| Game API (`games/alibi/api`) | NestJS 11, Socket.IO 4, in-memory repository; session API for the platform |
| Game web (`games/alibi/web`) | React 19, Vite 7, Tailwind CSS 4, lucide-react, socket.io-client; Module Federation remote + standalone entry |
| Tests | Vitest (domains, APIs with `@nestjs/testing` and socket.io-client, webs with Testing Library + jsdom), Playwright (game e2e and platform e2e, `mobile-chromium` and `desktop-chromium` projects) |
| Deployment | Docker (multi-stage), docker compose, nginx (both webs + proxy for both APIs on one origin) |

### Architecture at a glance

```
packages/{ui,game-sdk,game-dev-host,platform-contracts}   shared look, platform ↔ game contract, dev host, platform schemas
apps/platform-api       rooms, members, presence, public list, game sessions
apps/platform-web       shell (header, home, room bar, game picker) – Module Federation host
games/alibi/game        game rules (pure functions)          ◄── the only source of game rules
games/alibi/contracts   Zod + types shared by the game API and web
games/alibi/api         game server: session API, game socket, projections, timers, replay
games/alibi/web         game views; Module Federation remote (`./mount`) + standalone dev host
apps/e2e, games/alibi/e2e   Playwright: platform suite, game suite (standalone)
```

- **Platform and game are independent.** They meet only in `@party-games/game-sdk`: the platform creates a game session, asks the game to add/remove players (the game may refuse) and sends events (presence, rename, host change, close); players talk to the game with a JWT signed by the platform.
- **The server is authoritative.** The client sends an intent (e.g. `turn:move`), the game server validates it with functions from `games/alibi/game` and broadcasts the state.
- **Projections.** The public state (`game:state`) goes to everyone, while the private state (`game:private`: hand, allowed actions, reachable cells, disprove request, shown cards) goes only to its owner. The envelope and other players' cards never reach the public state.
- **Feature folders** in every layer; i18n dictionaries per feature (EN + PL).

Details: [`docs/technical/architecture.md`](docs/technical/architecture.md).

## Room settings

The host sets house rules in the game setup (visible to everyone, kept between games): accusation location (any room / the named room), accusing after a suggestion in the same turn, suggesting after staying in a room, turn time limit (none–180 s, default 90 s), time to show a card (none–60 s, default 30 s), face-down cards in rooms (0–8) and automatic notes. Room settings (platform, any time): visibility (private by default / public) and whether spectators can join (default on). Details: [`docs/product/features.md`](docs/product/features.md) §4.0–4.2 and `docs/product/game-rules.md` → "Implementation clarifications".

## Running locally (dev)

Requirements: Node.js ≥ 22 and pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm --filter @mystery-game/game --filter @mystery-game/contracts --filter @party-games/game-sdk --filter @party-games/platform-contracts build   # shared libraries
pnpm dev     # platform-api :3001, alibi-api :3000, alibi-web :5173, platform-web :5170
```

The app runs at <http://localhost:5170> (platform-web proxies `/api`, `/socket.io` and `/games/alibi/*` to the other three). The game alone (without the platform) runs at <http://localhost:5173/games/alibi/>: a test page creates a session and gives one link per player and spectator. `pnpm dev` sets `ENABLE_TEST_API=1`. Environment variables are described in [`.env.example`](.env.example):

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3001` / `3000` | platform-api / alibi-api port |
| `WEB_ORIGIN` | `http://localhost:5173` | web origin (CORS) of both APIs |
| `PLATFORM_SECRET` | dev secret with `ENABLE_TEST_API=1` | shared by platform-api and alibi-api: signs player tokens, authorises platform → game calls (required in production) |
| `GAME_API_URL_ALIBI` | `http://localhost:3000` | where platform-api reaches alibi-api |
| `PRESENCE_GRACE_MS` | `30000` | platform-api: how many ms after disconnecting a member leaves the room / is marked as away in a game |
| `ENABLE_TEST_API` | — | `1` enables the alibi test API (`/games/alibi/api/testing/*`) and the dev secret (dev and E2E only) |
| `PLATFORM_API_URL`, `ALIBI_API_URL`, `ALIBI_WEB_URL` | `http://localhost:3001`, `:3000`, `:5173` | dev proxy targets of the Vite servers |

## Running in Docker

```bash
docker compose up --build
```

The game is available at <http://localhost:8080>; you can change the port with `WEB_PORT=9000 docker compose up`. `PLATFORM_SECRET` must be set (e.g. `PLATFORM_SECRET=$(openssl rand -hex 32) docker compose up --build`). The `web` container (nginx) serves platform-web at `/` and the alibi-web remote at `/games/alibi/`, and forwards `/api/*` and `/socket.io/*` to `platform-api` and `/games/alibi/api/*` and `/games/alibi/socket.io/*` to `alibi-api`, so everything runs on a single origin. State is kept in the APIs' memory, so restarting a container wipes all rooms/games.

The home screen shows the build version (UTC build time, e.g. `2026-11-16T14:32Z`); to append the commit hash, build with `GIT_SHA=$(git rev-parse --short HEAD) docker compose build`.

### Public deployment via Cloudflare Tunnel

1. In Cloudflare Zero Trust create a tunnel and add a Public Hostname (e.g. `cluedo.example.com`) with service `http://web:80`.
2. `cp .env.docker.example .env` and fill in `WEB_ORIGIN` (the public URL), `TUNNEL_TOKEN` and `PLATFORM_SECRET`.
3. `docker compose --profile tunnel up -d --build`

No ports are exposed to the outside world; `web` is bound to `127.0.0.1` only.

### Automatic deployment on push to `main`

`.github/workflows/deploy.yml` runs lint, typecheck and unit tests on GitHub-hosted runners, then rebuilds and restarts the stack on the server through a self-hosted runner (`docker compose -p cluedo --env-file /srv/cluedo/.env --profile tunnel up -d --build --wait`). It can also be started by hand from the Actions tab. Every deployment restarts the APIs, so rooms and games in progress are lost.

One-time server setup:

1. Create a user for the runner and give it Docker access: `sudo useradd -m github-runner && sudo usermod -aG docker github-runner`.
2. Install the runner in `/opt/actions-runner` (Settings → Actions → Runners → New self-hosted runner), configure it as `github-runner` with `--labels cluedo`, then install it as a service: `sudo ./svc.sh install github-runner && sudo ./svc.sh start`.
3. Put the env file at `/srv/cluedo/.env` (from `.env.docker.example`), owned by `github-runner`, mode `600`.
4. Stop any stack started by hand from another directory (`docker compose down` there), otherwise both compete for the port.
5. **The repository is public:** in Settings → Actions → General set fork pull request workflows to *Require approval for all external contributors*, and never approve workflow runs of foreign PRs. Otherwise a fork PR could run its own workflow on the self-hosted runner.

## Tests and quality

```bash
pnpm lint          # ESLint: platform/game independence, layers, feature boundaries
pnpm typecheck     # TypeScript in all packages
pnpm test          # unit tests: domains, APIs, webs, packages (Vitest)
pnpm build         # build all packages
pnpm test:e2e      # Playwright: the game suite (alibi only, standalone), then the platform suite (all four processes)
```

Before running E2E for the first time, install the browser: `pnpm --filter @mystery-game/e2e exec playwright install chromium`. Ports: game suite `E2E_ALIBI_API_PORT` / `E2E_ALIBI_WEB_PORT` (3110 / 5184); platform suite `E2E_PLATFORM_API_PORT`, `E2E_ALIBI_API_PORT`, `E2E_ALIBI_WEB_PORT`, `E2E_WEB_PORT` (3100 / 3120 / 5194 / 5174).

## Repository structure

```
packages/
  ui/                  shared CSS tokens, base components, i18n, storage helper
  game-sdk/            platform ↔ game contract (session API, JWT, mount ctx)
  game-dev-host/       standalone page for a game
  platform-contracts/  platform schemas, errors, game catalog
apps/
  platform-api/  NestJS: modules/{session,rooms,presence,public-rooms,games}, shared/
  platform-web/  React shell: app/, features/{join,public-rooms,session,room,game-slot,nickname,theme,locale}, shared/
  e2e/           platform Playwright: fixtures/, pages/, tests/
games/alibi/
  game/       src/{lobby,setup,board,movement,suggestion,accusation,turn-flow,presence,replay,room-cards,shared}
  contracts/  src/{rooms,settings,replay,game,testing}, errors.ts, events.ts
  api/        NestJS: modules/{auth,sessions,game,testing}, shared/
  web/        React: mount.tsx, main.tsx, app/, features/<feature>/, shared/
  e2e/        game Playwright (standalone): fixtures/, pages/, tests/
docker/       nginx configuration
docs/         product/ (features, rules, decisions), technical/ (architecture, protocol, ADRs, testing), todo.md, history/
```
