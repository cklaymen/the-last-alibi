# Testing and Definition of Done

## Commands

```bash
pnpm install
pnpm --filter @mystery-game/game --filter @mystery-game/contracts --filter @party-games/game-sdk --filter @party-games/platform-contracts build   # dist packages, before api/web/typecheck
pnpm lint          # builds the dist packages, then ESLint: independence, layer + feature boundaries
pnpm typecheck
pnpm test          # Vitest: ui, game-sdk, game-dev-host, platform-api, platform-web, alibi game/api/web
pnpm build
pnpm test:e2e      # builds the dist packages, then the game e2e (games/alibi/e2e), then the platform e2e (apps/e2e)
```

Single package/file: `pnpm --filter <package name> test -- <pattern>` (e.g. `@mystery-game/game`, `@mystery-game/api`, `@mystery-game/web`, `@party-games/platform-api`, `@party-games/platform-web`, `@party-games/game-sdk`).
One e2e suite: `pnpm --filter @mystery-game/game-e2e e2e` or `pnpm --filter @mystery-game/e2e e2e`. First e2e run: `pnpm --filter @mystery-game/e2e exec playwright install chromium`.

## Definition of Done

A change is done when:
1. `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm test:e2e` are all green – **both e2e suites** (report failures with output; never claim success without running them).
2. New UI text exists in EN and PL; new colours are tokens in both themes; it works on both viewports and both themes.
3. No boundary violations, no rule duplication in the UI.
4. Docs in `docs/` updated where behaviour, rules, contracts or decisions changed (see [`../README.md`](../README.md#maintaining-these-docs)).

## Test levels

| Level | Tool | Location | What | Required for |
|---|---|---|---|---|
| Domain (game) | Vitest | `games/alibi/game/test/<module>.test.ts` | Every rule and edge case, deterministic `Rng` | Every domain change (TDD, one test per rule) |
| Domain (rooms) | Vitest | `apps/platform-api/src/modules/rooms/domain/test` | Pure room rules (join, roles, names, host fallback, limits) | Every room rule change |
| Contract | Vitest | `packages/game-sdk/test` | Sign → verify round trip, wrong secret / expiry, schemas | Contract changes |
| API (game) | Vitest + `@nestjs/testing` + `socket.io-client` | `games/alibi/api/test` | Session API, JWT handshake, commands, timers (fake clock/timer), presence events, **no private-data leakage** (record every event a third socket receives). Helpers in `test/helpers.ts`: `createSession`, `startedSession`, `member`, `signToken`, `platform`, `sessionEvent`, `addPlayer`. | Every API change; every new private field |
| API (platform) | Vitest + `@nestjs/testing` + `socket.io-client` | `apps/platform-api/test` | HTTP, room commands, presence, public list, membership flow against an **HTTP fake of the game API** | Every platform API change |
| Web | Vitest + Testing Library + jsdom | next to the code (`*.test.ts(x)`) in `games/alibi/web`, `apps/platform-web`, `packages/ui`, `packages/game-dev-host` | Pure selectors, deduction, notebook model, complex components, i18n key completeness | Logic in components/selectors |
| E2E (game) | Playwright | `games/alibi/e2e/tests/<feature>.spec.ts` | Game scenarios, standalone: alibi-api + alibi-web only, no platform processes (ADR-24) | Every game UI change |
| E2E (platform) | Playwright | `apps/e2e/tests/<feature>.spec.ts` | Platform scenarios with the real alibi game: room → game, roles, presence, preferences, MF | Every shell UI change and the room ↔ game path |

Domain test helpers (`games/alibi/game/test/helpers.ts`): `started`, `withState`, `unwrap`, `codeOf`, `diceRng`.

Web component helpers: `renderWithGame(ui, overrides?, replay?)` (`games/alibi/web/src/test/renderWithGame.tsx`) renders inside `GameContext` and `ReplayContext` (the optional third argument is a `fakeReplay({...})` value); `renderWithRoom` (`apps/platform-web/src/test/renderWithRoom.tsx`) renders inside the room context.

**jsdom cannot sign JWTs with `jose`** (cross-realm `Uint8Array`): web tests build a fake token by hand (pattern in `packages/game-dev-host/src/devHost.test.ts`). Node tests (APIs, game-sdk) sign normally.

## E2E conventions

- Projects: `mobile-chromium` (iPhone 13) and `desktop-chromium` (1440×900); some layout tests use 360×780.
- **Game suite** (`games/alibi/e2e`, `@mystery-game/game-e2e`): webServers alibi-api :3110 (`E2E_ALIBI_API_PORT`) and alibi-web dev :5184 (`E2E_ALIBI_WEB_PORT`). The fixture `table(n, { spectators })` creates a session through `POST /games/alibi/api/testing/sessions`, renames players to Ada/Bob/… with `player.renamed` (bearer `DEV_PLATFORM_SECRET`) and opens `/games/alibi/?token=…` per member. Page Objects in `games/alibi/e2e/pages` (`GamePage.ts` is append-only).
- **Platform suite** (`apps/e2e`, `@mystery-game/e2e`): four webServers – platform-api :3100 (`E2E_PLATFORM_API_PORT`, `PRESENCE_GRACE_MS=5000`), alibi-api :3120 (`E2E_ALIBI_API_PORT`), alibi-web dev :5194 (`E2E_ALIBI_WEB_PORT`), platform-web dev :5174 (`E2E_WEB_PORT`, proxies everything). Fixtures create N members in one room (separate browser contexts); Page Objects `JoinPage`, `RoomPage`, `GamePage` (the game inside the shell).
- Both suites use `ENABLE_TEST_API=1`. Deterministic game setup via the alibi scenario API ([`protocol.md` §C.6](protocol.md#c6-test-scenario-api)) – in the platform suite the session id is the room code and players are referenced by their real nicknames. There is no platform test API.
- Select with `getByRole` / `getByLabel` using **EN** names (tests run in `en-US`); `data-testid` only as a last resort.
- Privacy checks also assert that private text is **absent** from other players' DOM.
- `games/alibi/e2e` may import only alibi `contracts` and `game-sdk`; `apps/e2e` only `platform-contracts`, `game-sdk` and alibi `contracts`.
- A won game stays on the end screen: tests that need the setup screen again press **New game** as the host (there is no automatic return).

## Current suites

Domain (game): `accusation`, `board`, `end-screen`, `lobby`, `movement`, `presence`, `replay`, `room-cards`, `settings`, `setup`, `suggestion`, `time-limits`, `turn-flow`. Domain (rooms): `rooms`.
API (game): `end-screen`, `game`, `presence`, `sessions`, `settings`, `spectators`, `turn-clock`. API (platform): `commands`, `presence`, `public-rooms`, `rooms`.
E2E (game): `accusation`, `board`, `dialogs`, `game-start`, `layout`, `notebook`, `replay`, `room-cards`, `rules-help`, `settings`, `spectator`, `suggestion`, `timer`, `turn`.
E2E (platform): `lobby`, `module-federation`, `preferences`, `presence`, `public-rooms`, `room-access`, `room-flow`, `spectators`.

**Scroll position after the setup screen:** the page keeps its scroll position when the setup screen turns into the game screen (clicking Start on a long setup screen leaves the page scrolled down). Layout checks that use `toBeInViewport` scroll to the top first (`window.scrollTo(0, 0)`).

**Load flakiness:** with both suites on one machine a game-e2e test may time out once under load (seen: `game-start.spec.ts` "refresh restores the hand"); rerun with `--workers=2` before investigating.

## Areas that need extra care (regression hot spots)

1. A summoned player must not both suggest and move in the same turn (either order).
2. Timer races: a stale timeout (turn changed, game ended, room deleted) is a no-op; the turn timer pauses – not resets – during a disproof.
3. Room card ids must never reach players who have not stood in that room, nor public state/events.
4. Deduction uses facts only, terminates, and manual marks always win in display.
5. The notebook with 5 other players fits 360 px without horizontal page scroll.
6. **Token trust and spectator privacy:** the game socket accepts only valid JWTs for its own `game` and `sessionId`, and a `player` token only while `sub` is a player of the session; a spectator socket – also one that was a player in a previous game of the session – never receives `game:private`, hands, shown cards or room cards; spectators' game commands return `NOT_A_PLAYER` (`games/alibi/api/test/spectators.test.ts`, `sessions.test.ts`).
7. **Replay privacy and alignment:** `GET /sessions/:id/replay` returns `REPLAY_NOT_AVAILABLE` while a game runs (also for a member with a previous game) and 401 for a token of another session (`games/alibi/api/test/end-screen.test.ts`); `frames.length === events.length + 1` and the k-th `card_shown` frame carries the k-th reveal, also after `disprove_timed_out` (`games/alibi/game/test/replay.test.ts`).
8. **Host never lost:** host leaves while only spectators remain, host away (any state), spectating host leaves – the room keeps a present host (and the game gets `host.changed`) or is deleted when no member is left (`session.closed`) (`apps/platform-api/test`).
9. **Public list freshness:** every change of an entry (create, join, leave, role, settings incl. visibility, game selected/changed, delete, presence removal) reaches `/rooms` subscribers; a room switched to private disappears; entries carry no names but the host's (`apps/platform-api/test/public-rooms.test.ts`).
10. **Membership and presence mapping:** joining through the link during setup → player; when the game refuses → spectator (or the game's code with spectators off); kick / role switch during play refused with the game's code; "Change game" and the last member leaving close the session; a late event for a closed session is ignored; after the grace period a player is removed in setup but becomes `away` during play (platform tests use an HTTP fake of the game API, `apps/platform-api/test`; game side `games/alibi/api/test/sessions.test.ts`, `presence.test.ts`).
11. **Module Federation:** one React instance (no "invalid hook call"), the game's CSS does not restyle the shell (one CSS build, ADR-28), a role change does not remount the game (`apps/e2e/tests/module-federation.spec.ts`).
