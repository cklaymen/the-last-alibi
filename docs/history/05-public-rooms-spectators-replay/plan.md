> **Archived – not current.** Kept for history only. Current state: [`docs/README.md`](../../README.md). Do not use this file as a source of requirements or tasks.

# Batch 05 Implementation Plan (public rooms, spectators, end screen, game replay)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **How to assign a task:** *"Implement task `A2` from `docs/todo-plan.md`. First read: Global Constraints, Review Focus and your task. Spec: `docs/todo.md` → batch 05 (section named in the task)."* One task = branch `todo/<ID>-<short-name>` off `main`, TDD, tick `[x]` here and in `docs/todo.md` when done. Default execution is **inline and sequential** (one session, no parallel worktrees); targeted tests per task, the full Done suite once per section (A, B, C) and at the end.

**Goal:** Members can be players or spectators; public rooms are listed live on the home screen; a finished game stays on an end screen with "New game" (→ lobby) and a step-by-step replay with all cards revealed and "what player X knew" highlighting.

**Architecture:** Spectators are room members in the domain (`Game.spectators`), with the same session/token mechanism as players; the projector never sends them `game:private`. Public rooms are pushed over a separate, unauthenticated Socket.IO namespace `/rooms`, fed by change notifications of the game repository. A finished game is kept (`FINISHED` phase, then `Game.lastPlay` after "New game"); a pure domain function `buildReplay` turns it into frames, served on demand over HTTP; the web only switches frames.

**Tech Stack:** pnpm + Turborepo, TypeScript strict, Zod 4, NestJS 11 + Socket.IO 4, React 19 + Vite + Tailwind 4, Vitest, Testing Library, Playwright.

**Spec:** `docs/todo.md` → "Do zrobienia – partia 05" (Polish). Binding background: `docs/technical/architecture.md`, `docs/technical/testing.md` (DoD), `docs/product/game-rules.md` → Implementation clarifications.

**Deviation from the spec (decided while planning):** the spec says the replay is *pushed* to the room once the game ends. The plan serves it **on demand** (`GET /rooms/:code/replay`, any member's token) when someone opens the replay. Reason: identical result for the user, no large payload re-sent on every lobby change, late joiners get it for free. Privacy is unchanged (not available while a game is in progress).

## Global Constraints

- **Simplicity first (user's explicit preference):** choose the simplest solution that meets the spec; reuse existing views/components instead of building new ones (the batch 06 admin panel will reuse the public room list, the spectator view and the replay view – build them so an "admin mode" can be added with props); one implementation per concern, no fallback/alternative paths; no extra safeguards or features the spec does not ask for.
- Layers: `game` ← `contracts` ← `api`/`web`; web imports from `@mystery-game/game` only static data + types (whitelist in `eslint.config.mjs`). No game logic in the web: replay frames come from the server.
- Domain: pure, immutable, `GameResult` (`ok`/`fail`), no exceptions; no `Math.random()`/`Date.now()`/`setTimeout` in logic (API uses the injected `Timer` from `presence/timer.ts`).
- New error codes `SPECTATORS_DISABLED`, `NOT_A_PLAYER`, `REPLAY_NOT_AVAILABLE`: in `GameErrorCode` (`packages/game/src/shared/result.ts`), `errorCodes` (`packages/contracts/src/errors.ts`), HTTP status in `apps/api/src/shared/app-error.ts`, EN+PL in `apps/web/src/shared/errors/i18n.ts`.
- Defaults (verbatim from spec): `visibility` = `private`; `allowSpectators` = on. `MAX_SPECTATORS = 20`. Player limit stays `MAX_PLAYERS = 6`.
- Room settings (incl. the two new ones) change only in `LOBBY`, only by the host (`PD-13`).
- Spectators: public state only, never `game:private`; may become players only in `LOBBY`; may join a running game only if `allowSpectators`; nobody joins in `FINISHED`.
- Replay: everything revealed to everyone, but **only** for a finished game (`FINISHED` or `lastPlay` in `LOBBY`); only the last game; in memory only.
- Public list shows only `visibility = public` rooms; `LOBBY` rooms in "Waiting for players", `IN_PROGRESS` rooms with `allowSpectators` in "Games in progress"; `FINISHED` rooms are not listed. Entries never contain names other than the host's.
- Hot files append-only (keep both entries on conflict): `apps/api/src/modules/game/commands/index.ts`, `apps/api/src/modules/testing/scenario.ts`, `packages/contracts/src/testing/index.ts`, `packages/game/src/index.ts`, `apps/web/src/features/game/ActionSection.tsx`, `apps/e2e/pages/GamePage.ts`.
- i18n EN+PL for every string; Tailwind tokens only; animations only under `prefers-reduced-motion: no-preference`; role + accessible name on interactive elements; Playwright by role/label with EN names; `localStorage` in try/catch.
- Rebuild `game` + `contracts` (`pnpm --filter @mystery-game/game --filter @mystery-game/contracts build`) after changing them.
- Web test quirk: run a single web test with `npx vitest run <path>` inside `apps/web`.

## Review Focus

1. **Spectator leaks private data.** A spectator socket in a running game (also one that was a player in a previous game of the room) must never receive `game:private`, hands, shown cards or room cards; `GET /rooms/:code/replay` must return `REPLAY_NOT_AVAILABLE` while a game is in progress (also for a member who has `lastPlay` from a previous game). → API tests in `A2` and `C2`.
2. **Host disappears.** Host leaves as the only player while spectators remain; host goes away on the end screen; host is a spectator and leaves. The room must always have a present host (or be deleted when nobody is left). → domain tests in `A1` (`removePlayer`/`removeSpectator` host fallback) and `C1` (`reassignHost`), API test in `C2`.
3. **Stale public list.** Every change that alters an entry (create, join, leave, role change, settings incl. visibility, start, finish, new game, room deleted, presence removal) must reach `/rooms` subscribers; a room switched to private must disappear. → API test in `B1` (`list follows visibility, phase and membership changes`).
4. **Replay off by one / mismatched cards.** `frames.length === events.length + 1`; the `shownCardId` of frame _n_ must be the card of the _k_-th `card_shown` event (k-th `reveals` entry), also when a `disprove_timed_out` precedes it; summoned pawns and weapons move on `suggested`. → domain tests in `C1`.
5. **Role switch edge cases.** Player with a character becomes spectator (character freed, start button state updates); spectator → player in a full room (`GAME_FULL`); role change outside the lobby (`GAME_NOT_IN_LOBBY`); a spectator's game command (`NOT_A_PLAYER`). → domain tests in `A1`, API tests in `A2`.

---

## Dependencies and order

```
A1 → A2 → A3
A1 → B1 → B2        (B1 also needs A2 for joins as spectator in tests)
A1 → C1 → C2 → C3   (C3 after A3: GameLayout already accepts me = null)
all → D1
```
Suggested sequential order: A1, A2, A3, B1, B2, C1, C2, C3, D1.

---

## Task A1: Domain + contracts – room settings, spectators, roles

Spec: section 1 (all items except UI).

**Files:**
- Modify: `packages/game/src/shared/types.ts`, `packages/game/src/shared/result.ts`, `packages/game/src/lobby/index.ts`, `packages/game/src/lobby/settings.ts`, `packages/game/src/index.ts`
- Test: `packages/game/test/spectators.test.ts` (new), `packages/game/test/settings.test.ts`
- Modify: `packages/contracts/src/settings/index.ts`, `packages/contracts/src/rooms/index.ts`, `packages/contracts/src/errors.ts`, `packages/contracts/src/events.ts`
- Modify: `apps/api/src/shared/app-error.ts`, `apps/web/src/shared/errors/i18n.ts`, test fixtures that build `RoomSettings`/`Game` literals (compile fixes only)

**Interfaces:**
- Produces (game):
  - `type RoomVisibility = "private" | "public"`; `RoomSettings` + `visibility: RoomVisibility`, `allowSpectators: boolean`; `DEFAULT_ROOM_SETTINGS` gets `visibility: "private"`, `allowSpectators: true`.
  - `type MemberRole = "player" | "spectator"`; `Game` + `spectators: readonly Player[]` (no `characterId`).
  - `MAX_SPECTATORS = 20`.
  - `joinAsSpectator(game: Game, member: Player): GameResult` — `LOBBY`: always; `IN_PROGRESS`: `SPECTATORS_DISABLED` unless `settings.allowSpectators`; `FINISHED`: `GAME_NOT_IN_LOBBY`; `GAME_FULL` at `MAX_SPECTATORS`; `NAME_TAKEN`; `PLAYER_ALREADY_JOINED`.
  - `setRole(game: Game, memberId: PlayerId, role: MemberRole): GameResult` — `GAME_NOT_IN_LOBBY` outside lobby; `PLAYER_NOT_FOUND`; spectator→player: `GAME_FULL` at `maxPlayers`, appended to `players`; player→spectator: removed from `players`, `characterId` dropped, appended to `spectators`; same role → `ok(game)` unchanged. Host keeps the host role in both directions.
  - `removeSpectator(game: Game, memberId: PlayerId): GameResult` — any phase; `PLAYER_NOT_FOUND`.
  - `isSpectator(game: Game, id: PlayerId): boolean`, `isMember(game: Game, id: PlayerId): boolean`.
  - Changed: `isNameTaken` checks players **and** spectators; `renamePlayer` works for spectators; `removePlayer` host fallback = first remaining player, else first spectator; `removeSpectator` host fallback = first player, else first other spectator; `kickPlayer` on a spectator target works in **any** phase (calls `removeSpectator`), on a player target unchanged (lobby only); `createGame` sets `spectators: []`; `isValidSettings` validates the new fields.
- Produces (contracts):
  - `roomSettingsSchema` + `visibility: z.enum(["private","public"])`, `allowSpectators: z.boolean()`.
  - `memberRoleSchema = z.enum(["player","spectator"])`; `joinRoomSchema` + `role: memberRoleSchema.default("player")`; `roomSummarySchema` + `spectators: z.array(playerSummarySchema)`; `roomInfoSchema = { code, phase, playerCount, maxPlayers, allowSpectators }` (type `RoomInfo`); `setRoleSchema = z.object({ role: memberRoleSchema })`.
  - `ClientToServerEvents` + `"room:set_role"`, `"room:new_game"` (payload `{}`); `ServerEvents.roomsList = "rooms:list"` (payload `PublicRoom[]`, schema added in B1 – declare the event name here only if the type is not needed yet).
  - `errorCodes` + `SPECTATORS_DISABLED`, `NOT_A_PLAYER`, `REPLAY_NOT_AVAILABLE`.

- [x] **Step 1: Write failing domain tests** in `packages/game/test/spectators.test.ts`:
  - `joins as spectator in the lobby even with allowSpectators off`
  - `joins a running game as spectator only when allowSpectators is on` (off → `codeOf(...) === "SPECTATORS_DISABLED"`)
  - `nobody joins a finished game` (`GAME_NOT_IN_LOBBY`)
  - `spectator limit is 20` (21st → `GAME_FULL`)
  - `name must be unique across players and spectators` (both directions, case-insensitive → `NAME_TAKEN`)
  - `player becoming spectator frees the character`
  - `spectator becomes player only with a free seat` (6 players → `GAME_FULL`)
  - `role change only in the lobby` (`GAME_NOT_IN_LOBBY`)
  - `host leaving as last player hands host to a spectator`; `spectator host leaving hands host to a player`
  - `host kicks a spectator during a game`; `host still cannot kick a player during a game` (`GAME_NOT_IN_LOBBY`)
  - `startGame ignores spectators` (2 players + 1 spectator start; `play.turnOrder` has 2 ids)
  - in `settings.test.ts`: defaults `visibility === "private"`, `allowSpectators === true`; invalid `visibility` → `INVALID_SETTINGS`.
- [x] **Step 2: Run** `pnpm --filter @mystery-game/game test -- spectators settings` → FAIL (missing exports).
- [x] **Step 3: Implement** the domain interfaces above; add error codes; export new functions/constants from `packages/game/src/index.ts` (append).
- [x] **Step 4: Run** game tests → PASS.
- [x] **Step 5: Contracts** – add the schemas/codes above; rebuild `game` + `contracts`; add EN+PL translations of the three codes; HTTP statuses (`SPECTATORS_DISABLED` 409, `NOT_A_PLAYER` 403, `REPLAY_NOT_AVAILABLE` 409); fix compile errors in API/web fixtures (`spectators: []`, new settings fields). Projector temporarily emits `spectators: []` if A2 is not done yet.
- [x] **Step 6: Run** `pnpm lint && pnpm typecheck && pnpm test` → PASS.
- [x] **Step 7: Commit** `feat(game): spectators, member roles and room visibility settings`

## Task A2: API – spectators

Spec: section 1 (join, role change, removal, privacy, presence).

**Files:**
- Modify: `apps/api/src/modules/rooms/rooms.service.ts`, `rooms.controller.ts`
- Modify: `apps/api/src/modules/game/game.service.ts`, `game.gateway.ts`, `projection/game.projector.ts`, `commands/command.ts`, the handlers listed in Step 3
- Create: `apps/api/src/modules/game/commands/set-role.handler.ts`; Modify (append): `commands/index.ts`
- Test: `apps/api/test/spectators.test.ts` (new), `apps/api/test/rooms.test.ts`

**Interfaces:**
- Consumes: A1 domain functions and contracts.
- Produces:
  - `POST /rooms/join` accepts `role`; `player` → `joinGame`, `spectator` → `joinAsSpectator`. `GET /rooms/:code` returns `RoomInfo` (with `maxPlayers`, `allowSpectators`).
  - `CommandHandler` + optional `allowSpectator?: true`; `GameService.execute` fails with `NOT_A_PLAYER` when the caller is a spectator and the handler lacks it. Set `allowSpectator: true` on: `rename`, `kick`, `settings`, `start`, `set_role` (and `new_game` in C2).
  - `GameService.hasPlayer` → `hasMember` (players + spectators), used by the gateway auth and `RoomsService.restore`.
  - Presence: a spectator whose grace expires is removed with `removeSpectator` in **every** phase.
  - Projector: `room()` emits `spectators` (id, name, presence); `privateState()` returns `null` for non-players (check `play.turnOrder.includes(playerId)`); publisher sends `game:private` only to players (unchanged loop over `game.players`).
  - Room deletion when `players.length === 0 && spectators.length === 0`.

- [x] **Step 1: Write failing API tests** (`apps/api/test/spectators.test.ts`):
  - `spectator joins over HTTP and appears in room:state spectators`
  - `spectator socket never receives game:private during a game` (start a 2-player game with a spectator; collect every event on the spectator socket for a roll + suggestion + disprove; assert no `game:private`, and no `hand`/`cardId`/`roomCards` keys anywhere in received payloads)
  - `player who switched to spectator gets no game:private in the next game`
  - `joining a running game as spectator respects allowSpectators` (`SPECTATORS_DISABLED`), `joining as player stays GAME_NOT_IN_LOBBY`
  - `spectator game command returns NOT_A_PLAYER` (`turn:roll`)
  - `room:set_role switches roles in the lobby` and `returns GAME_NOT_IN_LOBBY in a game`
  - `spectator host can change settings and start the game`
  - `disconnected spectator is removed after grace during a game` (fake timer as in `presence.test.ts`)
  - `host kicks a spectator during a game` (spectator socket gets `room:kicked`)
  - in `rooms.test.ts`: `GET /rooms/:code returns maxPlayers and allowSpectators`.
- [x] **Step 2: Run** `pnpm --filter @mystery-game/api test -- spectators rooms` → FAIL.
- [x] **Step 3: Implement** the interfaces above (set-role handler appended to `commands/index.ts`).
- [x] **Step 4: Run** API tests → PASS; then `pnpm lint && pnpm typecheck && pnpm test`.
- [x] **Step 5: Commit** `feat(api): spectators – join, role change, presence and privacy`

## Task A3: Web – room settings group, roles in the lobby, spectator view

Spec: section 1 (settings panel, link screen buttons, lobby toggle, spectator UI).

**Files:**
- Modify: `apps/web/src/features/room-settings/RoomSettingsView.tsx`, `i18n.ts`; `apps/web/src/features/rules-help/rulesItems.ts` (exclude the two room fields)
- Modify: `apps/web/src/features/join/JoinRoomScreen.tsx`, `useJoinRoom.ts`, `i18n.ts`; `apps/web/src/features/session/roomsApi.ts` (`join(name, code, role)`, `info()` returns `RoomInfo`)
- Modify: `apps/web/src/features/lobby/LobbyScreen.tsx`, `PlayerList.tsx`, `i18n.ts`; Create: `apps/web/src/features/lobby/RoleToggle.tsx`, `SpectatorList.tsx`
- Modify: `apps/web/src/features/game/GameScreen.tsx`, `ActionSection.tsx` (append a spectator slot), `GameContext.ts`/`selectors.ts` (`isSpectator(room, myId)`), `apps/web/src/features/board/Board.tsx` (`me: PrivateGameState | null`)
- Test: co-located Vitest tests; `apps/e2e/tests/spectators.spec.ts` (new); Modify: `apps/e2e/pages/LobbyPage.ts`, `JoinPage.ts`, `GamePage.ts` (append), `apps/e2e/fixtures/api.ts`

**Interfaces:**
- Consumes: A1 contracts, A2 endpoints/commands.
- Produces: `GameLayout` props `me: PrivateGameState | null` (null = spectator; Board then shows no reachable cells, Cards section hidden, action section shows the spectator banner). C3 reuses this for the replay view.

UI copy (EN / PL): settings group "Room" / "Pokój"; "Visibility" / "Widoczność" with "Private" / "Prywatny", "Public" / "Publiczny"; "Spectators can join a running game" / "Widzowie mogą dołączyć do trwającej gry"; role toggle radio group "I play" / "Gram", "I watch" / "Oglądam"; list heading "Spectators" / "Widzowie"; link screen buttons "Join" / "Dołącz", "Watch" / "Obserwuj"; game banner "You are watching this game" / "Oglądasz tę grę". Settings explanations follow the existing info-button pattern.

- [x] **Step 1: Write failing tests:** `RoomSettingsView.test.tsx` (`renders the Room group with visibility and spectators`), `rulesItems` test (`room fields are not listed as rules`), `LobbyScreen.test.tsx` (`role toggle sends room:set_role`, `spectators are listed`, `Start counts only players`), `GameScreen.test.tsx` (`spectator sees the banner, no Cards section, no action buttons` with `me = null`), `JoinRoomScreen.test.tsx` (`running game with spectators allowed shows only Watch`, `lobby shows Join and Watch`).
- [x] **Step 2: Run** `cd apps/web && npx vitest run src/features/{room-settings,lobby,game,join}` → FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** the same → PASS.
- [x] **Step 5: E2E** `spectators.spec.ts`: `a spectator watches a running game` (host + player start; third user opens the link, clicks "Watch", sees the board, the banner, no "Cards" region, no "Roll dice" button); `switching to spectator frees the character in the lobby`. Run `pnpm --filter @mystery-game/e2e exec playwright test spectators --workers=2` → PASS.
- [x] **Step 6: Full Done** `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm test:e2e` → green.
- [x] **Step 7: Commit** `feat(web): spectator role in the lobby and spectator game view`

## Task B1: API – public room list over `/rooms`

Spec: section 2 (channel, content of an entry).

**Files:**
- Modify: `apps/api/src/modules/game/repository/game.repository.ts` (listing + change listener)
- Create: `apps/api/src/modules/public-rooms/{public-rooms.module.ts,public-rooms.gateway.ts,public-rooms.service.ts,index.ts}`; register the module in the app module
- Create: `packages/contracts/src/public-rooms/index.ts` (export from contracts `index.ts`)
- Test: `apps/api/test/public-rooms.test.ts`

**Interfaces:**
- Produces (contracts): `publicRoomSchema = { code, hostName, playerCount, maxPlayers, spectatorCount, phase: z.enum(["LOBBY","IN_PROGRESS"]), settings: roomSettingsSchema }`; `type PublicRoom`; `ServerEvents.roomsList = "rooms:list"` with payload `PublicRoom[]`.
- Produces (API):
  - `GameRepository` + `all(): Game[]` and `onChange(listener: () => void): () => void` (called after every `save`/`delete`).
  - `PublicRoomsService.list(): PublicRoom[]` — filter per Global Constraints; order: `LOBBY` rooms with a free seat first, then by `playerCount` desc, then code.
  - `PublicRoomsGateway` on namespace `/rooms` (same `path: "/socket.io"`), **no auth middleware, no client commands**; on connection emits `rooms:list`; on repository change schedules one broadcast within `PUBLIC_ROOMS_THROTTLE_MS = 1000` via the injected `TIMER` (a pending broadcast absorbs further changes).
  - The authenticated game namespace is unchanged (connecting to `/` without a token still fails).

- [x] **Step 1: Write failing tests:** `new connection receives the current public list`; `private rooms are never listed`; `list follows visibility, phase and membership changes` (create public room → listed; join → `playerCount` 2; spectator joins → `spectatorCount` 1; start with `allowSpectators` on → `IN_PROGRESS`; with it off → gone; switch to private → gone; last member leaves → gone); `changes within the throttle window produce one broadcast` (fake timer); `entry contains only the host name` (no other player names in the payload).
- [x] **Step 2: Run** `pnpm --filter @mystery-game/api test -- public-rooms` → FAIL.
- [x] **Step 3: Implement.** Add an ADR draft note for D1 (unauthenticated read-only namespace).
- [x] **Step 4: Run** → PASS; `pnpm lint && pnpm typecheck && pnpm test`.
- [x] **Step 5: Commit** `feat(api): live public room list on the /rooms namespace`

## Task B2: Web – public room list on the home screen

Spec: section 2 (two sections, join from the list, settings summary).

**Files:**
- Create: `apps/web/src/features/public-rooms/{PublicRooms.tsx,RoomEntry.tsx,SettingsSummary.tsx,usePublicRooms.ts,i18n.ts,index.ts}` + tests
- Modify: `apps/web/src/features/join/JoinScreen.tsx` (render the list below the form, share the nickname value), `useJoinRoom.ts` (role)
- Test: `apps/e2e/tests/public-rooms.spec.ts`; Create: `apps/e2e/pages/HomePage.ts` if missing

**Interfaces:**
- Consumes: B1 `PublicRoom`, `rooms:list`; A2 `POST /rooms/join` with `role`.
- Produces: `usePublicRooms(): { rooms: PublicRoom[]; connected: boolean }` (socket to `/rooms`, closed on unmount).

UI: region "Public rooms" / "Pokoje publiczne"; sections "Waiting for players" / "Czekają na graczy" and "Games in progress" / "Trwające gry"; entry shows "{host}'s room" / "Pokój: {host}", "{n}/{max} players", "{k} watching", settings icons; buttons "Join" (only with a free seat) and "Watch" in the waiting section, "Watch" in the in-progress section; accessible names include the host, e.g. "Join {host}'s room". Empty state "No public rooms – create your own" / "Brak publicznych pokoi – utwórz własny". Settings summary: one `lucide-react` icon per setting (turn limit, show-card limit, room cards, auto notes, accusation place) with a `Tooltip` listing every setting as text (reuse the labels/values of `room-settings` via its `index.ts`); `aria-label` carries the same text. Joining uses the nickname field; invalid nickname shows the existing validation error; server errors are translated.

- [x] **Step 1: Write failing tests:** `splits rooms into waiting and in-progress sections`, `hides Join when the room is full`, `Join and Watch call join with the right role and nickname`, `shows the empty state`, `settings summary tooltip lists all settings`.
- [x] **Step 2: Run** `cd apps/web && npx vitest run src/features/public-rooms src/features/join` → FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** → PASS.
- [x] **Step 5: E2E** `public-rooms.spec.ts`: `a public room appears on another browser's home screen and can be joined` (host sets Visibility = Public; second page sees the entry without reload, clicks "Join" → lobby); `a private room is not listed`; `a running public game can be watched from the list`. Run targeted spec → PASS.
- [x] **Step 6: Full Done** → green.
- [x] **Step 7: Commit** `feat(web): public room list on the home screen`

## Task C1: Domain – keep the finished game, host on the end screen, replay frames

Spec: section 3 (data for the replay, host away on the end screen, "New game").

**Files:**
- Modify: `packages/game/src/shared/types.ts`, `packages/game/src/setup/index.ts`, `packages/game/src/lobby/index.ts`, `packages/game/src/index.ts` (append)
- Create: `packages/game/src/replay/index.ts`
- Test: `packages/game/test/replay.test.ts`, `packages/game/test/end-screen.test.ts`

**Interfaces:**
- Produces:
  - `PlayState` + `initial: { readonly pawns: Record<CharacterId, Location>; readonly weapons: Record<WeaponId, RoomId> }` – set by `startGame`.
  - `interface FinishedPlay { readonly play: PlayState; readonly players: readonly Player[] }`; `Game` + `lastPlay: FinishedPlay | null`.
  - `returnToLobby` additionally sets `lastPlay = { play, players }`; `startGame` sets `lastPlay = null`; `createGame` sets `lastPlay: null`.
  - `replaySource(game: Game): FinishedPlay | null` — `FINISHED` → `{ play, players }`; `LOBBY` → `lastPlay`; otherwise `null`.
  - `reassignHost(game: Game, absent: readonly PlayerId[]): Game` — if the host is in `absent`, host = first present player, else first present spectator; otherwise unchanged.
  - `interface ReplayFrame { pawns: Record<CharacterId, Location>; weapons: Record<WeaponId, RoomId>; eliminated: PlayerId[]; shownCardId: CardId | null; known: Record<string, CardId[]> }`
  - `interface Replay { hands: Record<string, CardId[]>; envelope: Envelope; roomCards: Partial<Record<RoomId, CardId>>; frames: ReplayFrame[] }`
  - `buildReplay(source: FinishedPlay): Replay` — frame 0 = `initial` (nobody eliminated, `known` = own hand); frame _n_ = frame _n−1_ after `events[n−1]`: `moved` → pawn of that player's character to `to`; `passage_used` → pawn to `to`; `suggested` → suspect's pawn and the weapon to `suggestion.room` (+ the summoned pawn's room counts as visited for that character's player); `accused` with `correct: false` → eliminated; `card_shown` → `shownCardId` = next entry of `play.reveals` (k-th `card_shown` ↔ k-th reveal), added to `known[toPlayerId]`; after every step, `known[p]` also gets the room card of any room p's pawn now stands in or has entered. `known` lists are deduplicated, ordered by `cardIds`.

- [x] **Step 1: Write failing tests** (`replay.test.ts`, using `started`, `withState`, `unwrap`, `diceRng`; drive a short game through the real domain functions, then finish it with an accusation):
  - `has one frame per event plus the initial one`
  - `frame 0 equals the initial positions`
  - `moves, passages and summons move pawns and weapons`
  - `card_shown frames carry the shown card in reveal order` (two suggestions with different disprovers, the second after a `disprove_timed_out` via `autoDisprove`)
  - `known grows with hand, shown cards and peeked room cards` (`roomCards: 2` setting; the card becomes known at the step the pawn enters that room, not earlier)
  - `wrong accusation marks the player eliminated from that frame on`
  - `end-screen.test.ts`: `startGame stores initial positions`; `returnToLobby keeps lastPlay and startGame clears it`; `replaySource is null during a game`; `reassignHost moves host to the first present player, then spectator`.
- [x] **Step 2: Run** `pnpm --filter @mystery-game/game test -- replay end-screen` → FAIL.
- [x] **Step 3: Implement** (fold over events; no other module changes).
- [x] **Step 4: Run** → PASS; rebuild `game`.
- [x] **Step 5: Commit** `feat(game): keep the finished game and build replay frames`

## Task C2: API – end screen, "New game", replay endpoint

Spec: section 3 (FINISHED stays, `room:new_game`, host away, replay availability).

**Files:**
- Modify: `apps/api/src/modules/game/game.service.ts` (`settle`), `projection/game.projector.ts`
- Create: `apps/api/src/modules/game/commands/new-game.handler.ts`; Modify (append): `commands/index.ts`
- Modify: `apps/api/src/modules/rooms/rooms.controller.ts`, `rooms.service.ts`
- Create: `packages/contracts/src/replay/index.ts` (export from contracts `index.ts`)
- Modify (append): `apps/api/src/modules/testing/scenario.ts` (scenario sets `play.initial` to the pawns/weapons after applying it)
- Test: `apps/api/test/end-screen.test.ts`

**Interfaces:**
- Consumes: C1 (`replaySource`, `buildReplay`, `reassignHost`, `returnToLobby`).
- Produces:
  - `settle`: no automatic `returnToLobby`. In `FINISHED`: `reassignHost(game, away)`. In `LOBBY`: remove away players/spectators (moved from the old FINISHED branch).
  - `room:new_game` (`{}`): host only (`NOT_HOST`), `FINISHED` only (`GAME_NOT_FINISHED`), `allowSpectator: true`; calls `returnToLobby(game, gameId(deps.newId()))`.
  - `GET /rooms/:code/replay` with `Authorization: Bearer <token>` (any member) → `ReplayResponse`; `REPLAY_NOT_AVAILABLE` when `replaySource` is null; `UNAUTHORIZED` as for `/session`.
  - Contracts `replayResponseSchema = { game: publicGameStateSchema, hands: z.record(z.string(), z.array(cardIdSchema)), envelope: tripleSchema, roomCards: z.array({ roomId, cardId }), frames: z.array(replayFrameSchema) }` where `replayFrameSchema = { pawns: [{characterId, location}], weapons: [{weaponId, roomId}], eliminated: string[], shownCardId: cardIdSchema.nullable(), known: z.record(z.string(), z.array(cardIdSchema)) }`. `game` = the projector's public state of the finished game (built from `replaySource`, `status: "FINISHED"`, `timer: null`).
  - Projector: `privateState` keeps returning the player's own view in `FINISHED` (unchanged); clock stops in `FINISHED` (verify `TurnClock.sync`).

- [x] **Step 1: Write failing tests:** `finished game stays FINISHED until the host starts a new game`; `room:new_game by a non-host is NOT_HOST`; `room:new_game returns everyone to the lobby with characters kept and away players removed`; `nobody can join while FINISHED` (player and spectator → `GAME_NOT_IN_LOBBY`); `replay is REPLAY_NOT_AVAILABLE during a game` (also in a room that has `lastPlay` from a previous game, after the second game started); `replay after the game reveals all hands and frames match events`; `replay stays available in the lobby until the next start`; `spectator can fetch the replay after the game`; `away host on the end screen is replaced by a present player`.
- [x] **Step 2: Run** `pnpm --filter @mystery-game/api test -- end-screen` → FAIL.
- [x] **Step 3: Implement.** Update existing API/e2e tests that relied on the automatic return to lobby (they now call `room:new_game`, or assert `FINISHED`).
- [x] **Step 4: Run** API tests → PASS; `pnpm lint && pnpm typecheck && pnpm test`.
- [x] **Step 5: Commit** `feat(api): end screen, new game command and replay endpoint`

## Task C3: Web – end screen, numbered log, replay mode

Spec: section 3 (end screen UI, navigation, numbered log, revealed cards, "Player's knowledge", replay from the lobby).

**Files:**
- Create: `apps/web/src/features/replay/{ReplayProvider.tsx,ReplayContext.ts,ReplayControls.tsx,RevealedCards.tsx,replayView.ts,i18n.ts,index.ts}` + tests
- Create: `apps/web/src/features/game/EndPanel.tsx`; Modify: `GameScreen.tsx`, `ActionSection.tsx` (append end-screen slot), `i18n.ts`
- Modify: `apps/web/src/app/screens.tsx` (`FINISHED` → `GameScreen`; replay open → replay view in any phase)
- Modify: `apps/web/src/features/game/GameProvider.tsx` (stop clearing state on `FINISHED`; keep clearing on `LOBBY`)
- Modify: `apps/web/src/features/event-log/EventLog.tsx`, `describe.ts`, `i18n.ts` (numbers, step buttons, shown card)
- Modify: `apps/web/src/features/lobby/LastGame.tsx` ("Review game" button)
- Modify: `apps/web/src/features/session/roomsApi.ts` (`replay(code, token): Promise<ReplayResponse>`)
- Test: `apps/e2e/tests/replay.spec.ts`; Modify (append): `apps/e2e/pages/GamePage.ts`

**Interfaces:**
- Consumes: C2 `ReplayResponse`, `room:new_game`; A3 `GameLayout` with `me = null`.
- Produces:
  - `replayView(replay: ReplayResponse, step: number): PublicGameState` — pure: `replay.game` with `pawns`/`weapons` from `frames[step]`, `events` = first `step` events, players' `eliminated` from the frame, `timer: null`, `turn.pendingSuggestion: null`.
  - `useReplay(): { open(): Promise<void>; close(): void; replay: ReplayResponse | null; step: number; goTo(step: number): void; perspective: string; setPerspective(id: string): void }` (state local to the browser).
  - `EventLog` props + optional `replay?: { step: number; onGoTo(step: number): void; shownCards: (CardId | null)[]; highlightPlayerId: string }`.

Behaviour: step _n_ shows the state after log entry _n_; step 0 = start. Log numbers `#1…#N` always (also during a game; `#` + `seq + 1`). In replay each entry is a button "Go to step {n}" / "Przejdź do kroku {n}", the current one has `aria-current="step"`, later ones are dimmed; `card_shown` entries show the card. Controls (group "Replay navigation" / "Nawigacja przeglądu"): "First step", "Previous step", "Step {n} of {N}", "Next step", "Last step", "Exit review" (PL: "Pierwszy krok", "Poprzedni krok", "Krok {n} z {N}", "Następny krok", "Ostatni krok", "Zakończ przegląd"); ←/→ keys when focus is not in an input. "Revealed cards" / "Odkryte karty" replaces the Cards section: every card with its owner (player name / "Envelope" / "Face down in {room}"), a select "Player's knowledge" / "Wiedza gracza" (default me; spectator → first player in turn order); cards known by that player at this step are marked (icon + text "known" / "znana", not colour only), others dimmed; log entries where that player gave or received a card are highlighted. End panel (action section, `FINISHED`): winner line (reuse `LastGame` texts), envelope, "Review game" / "Przegląd partii", host: "New game" / "Nowa gra", others: "Waiting for the host to start a new game" / "Czekamy, aż host zacznie nową grę". Board jumps without animation when the step changes by more than 1.

- [x] **Step 1: Write failing tests:** `replayView.test.ts` (`step 0 shows initial positions and no events`, `last step equals the final state`); `EventLog.test.tsx` (`entries are numbered`, `replay mode renders step buttons and marks the current step`, `shows the shown card in replay`); `ReplayControls.test.tsx` (`navigation buttons and arrow keys change the step`, `first/previous disabled at step 0`); `RevealedCards.test.tsx` (`marks cards known by the selected player`); `GameScreen.test.tsx` (`finished game shows the end panel; New game only for the host`); `LastGame` test (`Review game opens the replay`).
- [x] **Step 2: Run** `cd apps/web && npx vitest run src/features/{replay,event-log,game,lobby}` → FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** → PASS.
- [x] **Step 5: E2E** `replay.spec.ts` (scenario API: envelope, hands, dice, a suggestion with a disproof, then a correct accusation): `end screen shows the result and New game only to the host`; `replay steps through the game and reveals the shown card`; `Player's knowledge marks a card shown to that player only from that step on`; `New game returns to the lobby where characters can be changed and a new player can join`; `Review game is available from the lobby until the next start`. Update existing e2e specs that expected the automatic return to the lobby. Run targeted specs → PASS.
- [x] **Step 6: Full Done** → green.
- [x] **Step 7: Commit** `feat(web): end screen and step-by-step game replay`

## Task D1: Documentation + archive

Spec: "Dokumentacja (ostatnie zadanie planu)" in batch 05.

**Files:** `docs/product/overview.md`, `features.md`, `decisions.md`, `docs/technical/protocol.md`, `architecture.md`, `adr.md`, `testing.md`, `docs/history/README.md`, `docs/history/05-public-rooms-spectators-replay/{todo.md,plan.md}`, `docs/todo.md`.

- [x] **Step 1:** `overview.md` – scope (remove public rooms and spectators from "Out of scope"; joining as a player mid-game stays out), glossary: Spectator, Public room, End screen, Replay, Member.
- [x] **Step 2:** `features.md` – new sections: Public room list (`FR-ROOMS-*`), Spectators (`FR-SPEC-*`), End screen (`FR-END-*`), Replay (`FR-REPLAY-*`); update `FR-HOME-4/5`, `FR-LOBBY-1/3/4/6/7`, `FR-LOG-*` (numbering), §4.1 settings table (two new rows).
- [x] **Step 3:** `decisions.md` – `PD-16`, `PD-17` → *superseded*; new `PD-*`: end screen + "New game" via lobby; spectators see public state only, become players only in the lobby, may join a running game if allowed; replay reveals everything after the game, only the last game, in memory, served on demand; rooms private by default, spectating on by default; host may be a spectator.
- [x] **Step 4:** `protocol.md` – `POST /rooms/join` `role`, `GET /rooms/:code` fields, `GET /rooms/:code/replay`, `room:set_role`, `room:new_game`, `/rooms` namespace + `rooms:list`, `RoomSummary.spectators`, `RoomSettings` fields, error codes.
- [x] **Step 5:** `architecture.md` + `adr.md` – public-rooms module, repository change listener, unauthenticated read-only namespace (new ADR), replay frames built in the domain (new ADR); `testing.md` – spectator/replay privacy tests as hot spots.
- [x] **Step 6:** Archive: move batch 05 from `docs/todo.md` and this file to `docs/history/05-public-rooms-spectators-replay/` with the archive banner; add a row to `docs/history/README.md`; leave only open items in `docs/todo.md`.
- [x] **Step 7: Full Done** → green. **Commit** `docs: describe public rooms, spectators and replay; archive batch 05`
