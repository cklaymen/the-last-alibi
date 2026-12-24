# Room bar cleanup + game slots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One platform logo on every screen, one room bar per room with game-injected controls (rules, end game), bar collapsing only once play starts.

**Architecture:** `GameHostContext` gains `slots: { bar, panel }` (DOM containers rendered by the shell's `RoomBar`, filled by the game via `createPortal`) and a new game → shell event `game.status { playing }`. Alibi gets a host-only `end_game` command (`IN_PROGRESS` → `LOBBY`).

**Tech Stack:** React 19, Tailwind 4, Module Federation, NestJS + Socket.IO, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-room-bar-game-slots-design.md`

## Global Constraints

- Platform never imports `games/*`; the platform never learns the game phase (only `playing: boolean`).
- Every UI string in `features/<x>/i18n.ts`, `en` + `pl`. Tokens only for colours.
- `game-sdk`, `@mystery-game/game`, `contracts` are consumed from `dist/` – rebuild after changing them.
- Hot files append-only: `commands/index.ts`, `game/src/index.ts`, `GamePage.ts`.
- Playwright uses EN accessible names. Commit after each task (Conventional Commits).
- Visibility keeps the `<select>` labelled "Visibility" (existing tests use `getByLabel`) – compaction is layout only (deviation from spec's "segmented toggle": simpler, same space).

## Review Focus

- Page refresh mid-game: game mounts with phase `IN_PROGRESS` → emits `playing: true` on mount → bar collapsed (Task 5 test: mount emits status).
- "Change game" / picker → `playing` resets to false, bar expanded (Task 2 test).
- Host changes mid-game: end-game button follows `room.hostId` (Task 5 test with non-host sees no button).
- End game during a pending disprove / running turn timer: timers cancelled, lobby keeps players + characters (Task 4 API test asserts no `turn_timed_out` after end).
- Narrow screen (375px) in a room: logo + nickname + switchers fit; PL room bar does not wrap the collapsed line (Task 6 e2e at 375px).

---

### Task 1: SDK contract + dev host

**Files:**
- Modify: `packages/game-sdk/src/host.ts`
- Modify: `packages/game-dev-host/src/devHost.ts`, test `packages/game-dev-host/src/devHost.test.ts`

**Interfaces:**
- Produces:
  - `export interface GameSlots { bar: HTMLElement; panel: HTMLElement }`
  - `GameHostContext.slots: GameSlots`
  - `GameToHostEvent = { type: "role.requested"; role: MemberRole } | { type: "game.status"; playing: boolean }`

- [ ] Step 1: devHost test: the mounted `ctx.slots.bar` and `ctx.slots.panel` are elements in the document (bar before the game element); `ctx.emit({ type: "game.status", playing: true })` does not call fetch.
- [ ] Step 2: run `pnpm --filter @party-games/game-dev-host test` → FAIL.
- [ ] Step 3: add types to `host.ts`; dev host renders `bar` (in its toolbar row) and `panel` (below toolbar) containers, `emit` switches on `event.type` (only `role.requested` calls `requestRole`).
- [ ] Step 4: rebuild game-sdk, run tests → PASS. Commit `feat(game-sdk): game slots and game.status event`.

### Task 2: Shell room bar – slots, collapse on play, compaction

**Files:**
- Modify: `apps/platform-web/src/features/room/RoomBar.tsx`, `RoomSettingsForm.tsx`, `i18n.ts`, test `RoomBar.test.tsx`
- Modify: `apps/platform-web/src/app/screens.tsx`, `apps/platform-web/src/features/game-slot/GameSlot.tsx`, test `apps/platform-web/src/app/App.test.tsx`

**Interfaces:**
- Consumes: `GameSlots`, `game.status` (Task 1).
- Produces: `RoomBar` props `{ playing: boolean; slotRefs: { bar: (el: HTMLDivElement | null) => void; panel: (el: HTMLDivElement | null) => void } }`; `GameSlot` prop `slots: GameSlots` (passed into `ctx.slots`).

- [ ] Step 1: RoomBar tests: with a game and `playing=false` the panel is expanded; rerender `playing=true` → collapsed (`aria-expanded="false"`); rerender `playing=false` → expanded; no "Room settings" heading; the toggle has `title="Room settings"`; the panel slot container stays in the DOM when collapsed (`hidden`). App test: `ctx.slots.bar`/`panel` are elements; `ctx.emit({type:"game.status",playing:true})` collapses the bar; `room:state` with `game: null` expands it.
- [ ] Step 2: run `pnpm --filter @party-games/platform-web test -- RoomBar App` → FAIL.
- [ ] Step 3: implement:
  - `RoomBar`: expanded state reset by the existing derived-state pattern keyed on `room.game` + `playing` → `expanded = room.game === null || !playing`. Collapsed line = toggle `<button>` + sibling `<div ref={slotRefs.bar}>` (not inside the button). Panel always rendered, `hidden={!expanded}`; its action row ends with `<div ref={slotRefs.panel}>`. Drop the settings `<h3>`; `RoomSettingsForm` becomes one row (label + info + select), placed in the action row on `lg`. Toggle gets `title={t("settings")}`.
  - `screens.tsx`: `useState` for `playing` (reset to false when `room.game` changes) and for the two slot elements; `GameSlot` renders only once both exist. `onEvent` switches: `game.status` → `setPlaying(event.playing)`, return `null`; `role.requested` as today.
- [ ] Step 4: tests PASS; check PL at 375px in `pnpm dev`. Commit `feat(platform-web): game slots in the room bar, collapse on play`.

### Task 3: Logo

**Files:**
- Create: `apps/platform-web/src/shared/ui/PlatformLogo.tsx` (replaces `PlatformTitle.tsx`, delete it)
- Modify: `apps/platform-web/src/app/AppHeader.tsx`, `apps/platform-web/src/app/i18n.ts`, test `apps/platform-web/src/app/App.test.tsx`

**Interfaces:**
- Produces: `PlatformLogo()` – `<a href="/" aria-label="Party Games – home">` (i18n key `home`, PL "Party Games – strona główna") with an inline SVG: two `<text>` lines "PARTY" / "GAMES", same `textLength` and `lengthAdjust="spacingAndGlyphs"`, `fill` via `currentColor` + `text-brand-strong`, ~40px tall. Navigates with the router's `navigate("/")` (preventDefault on plain click).

- [ ] Step 1: App test: in a room the link "Party Games – home" is visible; clicking it goes to `/` (pathname `/`).
- [ ] Step 2: FAIL → implement (AppHeader always shows the logo, no `hidden sm:inline`) → PASS. Commit `feat(platform-web): square logo linking home`.

### Task 4: Alibi `end_game` (domain + API)

**Files:**
- Modify: `games/alibi/game/src/lobby/index.ts`, test `games/alibi/game/test/lobby.test.ts` (or the existing return-to-lobby test file)
- Create: `games/alibi/api/src/modules/game/commands/end-game.handler.ts`; Modify: `commands/index.ts` (append)
- Modify: `games/alibi/contracts/src/events.ts` (`endGame: "room:end_game"` + client event signature)
- Test: API e2e-style test next to the new-game handler test

**Interfaces:**
- Produces: `export function endGame(game: Game, byPlayerId: PlayerId, newId: GameId): GameResult` – `NOT_HOST` | `GAME_NOT_IN_PROGRESS`; result: `phase: "LOBBY"`, new id, players minus `left`, `left: []`, `play: null`, `lastPlay`/`lastResult` unchanged. Socket event `room:end_game` (empty payload, `allowSpectator: true`).

- [ ] Step 1: domain tests: host ends `IN_PROGRESS` → LOBBY with same players/characters; non-host → `NOT_HOST`; LOBBY/FINISHED → `GAME_NOT_IN_PROGRESS`.
- [ ] Step 2: API test: host emits `room:end_game` mid-game with a turn limit → all sockets get state with phase LOBBY; advancing the fake timer past the limit produces no `turn_timed_out`.
- [ ] Step 3: FAIL → implement (export from `game/src/index.ts`, append), rebuild game + contracts → PASS. Commit `feat(alibi): host can end a running game`.

### Task 5: Alibi web – portals, status, end game, labels

**Files:**
- Create: `games/alibi/web/src/app/HostSlots.tsx` (portals + status effect), `games/alibi/web/src/features/game/EndGameButton.tsx`
- Modify: `games/alibi/web/src/app/screens.tsx`, `App.tsx`, `games/alibi/web/src/shared/host/*` (channel carries `slots`), `features/game/index.ts`, `features/game/i18n.ts`, `features/lobby/i18n.ts`, tests `mount.test.tsx`, `features/game/GameScreen.test.tsx`, `features/lobby/RoomSettingsPanel.test.tsx`
- Delete: `games/alibi/web/src/shared/ui/GameTitle.tsx` if unused

**Interfaces:**
- Consumes: `ctx.slots`, `game.status` (Task 1), `room:end_game` (Task 4).
- Produces: `EndGameButton()` – visible when `room.phase === "IN_PROGRESS"` and `myId === room.hostId`; label "End game" / "Zakończ grę"; `ModalDialog` "End the game?" with text "The game ends for everyone and returns to the lobby." / "Gra kończy się dla wszystkich i wraca do lobby." and confirm "End game".

- [ ] Step 1: tests: mount with `ctx.slots` → "Rules" button inside `slots.bar`, no game title bar; `emit` called with `{type:"game.status",playing:false}` in LOBBY and `playing:true` when state phase IN_PROGRESS (also on first mount mid-game); host in IN_PROGRESS sees "End game" in `slots.panel`, confirm sends `room:end_game`; non-host sees none; lobby/game section label "Game settings" (PL "Ustawienia gry").
- [ ] Step 2: FAIL → implement: `HostSlots` uses `createPortal(<RulesButton/>, slots.bar)` and `createPortal(<EndGameButton/>, slots.panel)`; `useEffect` on `room.phase !== "LOBBY"` → `emit({type:"game.status", playing})`. Without slots (unit tests) render nothing. Remove the bar in `screens.tsx`. Update existing tests/e2e names "Room settings" → "Game settings" (`LobbyPage.ts`, `settings.spec.ts`).
- [ ] Step 3: PASS. Commit `feat(alibi-web): rules and end game in the room bar, report play status`.

### Task 6: E2E, docs, full check

**Files:**
- Modify: `apps/e2e/tests/room-flow.spec.ts` (+ `apps/e2e/pages/RoomPage.ts`), `games/alibi/e2e/tests/rules-help.spec.ts`, `games/alibi/e2e/tests/game-start.spec.ts`
- Modify docs: `docs/technical/adr.md` (ADR-27 game slots + `game.status`; note in ADR-25), `docs/technical/protocol.md` (`room:end_game`, `game.status`), `docs/product/features.md`, `docs/technical/architecture.md` (ctx fields)

- [ ] Step 1: platform e2e: after picking Alibi the bar is expanded; after start it collapses; "Rules" button is in the room bar; host expands the bar → "End game" → confirm → everyone sees the lobby and the bar expands; logo link goes home; 375px PL: collapsed bar line height ≤ 48px.
- [ ] Step 2: game e2e: rules button still reachable standalone (dev host slots); end game standalone.
- [ ] Step 3: update docs; run `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm test:e2e` → all green. Commit `docs: game slots, end game, room bar`.

---

## Round 2 tasks (spec §8–13)

### Task 7: One CSS build in the shell
- Shell `apps/platform-web/src/styles.css`: `@source "../../../games/*/web/src";` + `@import` of each game's `tokens.css`? No – tokens stay the game's: create `games/alibi/web/src/tokens.css` (the `:root` blocks moved out of `styles.css`); `styles.css` imports it; `mount.tsx` imports only `tokens.css`, `main.tsx` imports `styles.css`.
- Test: platform e2e `module-federation.spec.ts` (header style unchanged after the game loads) – run that one spec only. Check: no `.px-2` rule in the alibi MF CSS chunk (`pnpm --filter @mystery-game/web build`, grep dist).
- Docs: ADR-28, architecture (styles), CLAUDE.md Conventions → Styles line.

### Task 8: `ctx.session` observable, no remount
- game-sdk: `session: Observable<{ token: string; me: { id; nick; role } }>` replaces `token` and `me`.
- Shell `GameSlot`: session store (like `hostSettings.ts`), mount effect deps `[game]` only; `set` on token/me change. Dev host: `session.set` instead of unmount/start.
- Alibi: `App`/`GameProvider` read the session (`useSyncExternalStore`), reconnect when the token changes.
- Tests: App.test "a new role updates ctx.session, no remount" (mount called once, `session.get().token === "jwt-2"`); devHost test (mount once, session updated); alibi mount test (new token → new socket, tree kept: a marker state survives).

### Task 9: Collapsed line + popovers + panel layout
- ui: `Tooltip` prop `interactive` (wrapper-level hover, content `role="dialog"` with `aria-label={label}`); `ContentColumn` (`mx-auto w-full max-w-103.5`), used by `ScreenLayout` too.
- `RoomBar` per spec §10–11; `MemberCount` (icon, count, popover with `PlayerRow`s); remove `PlayerList`/`SpectatorList` usage from the panel (delete if unused).
- Tests: RoomBar unit (layout order, popover lists + host Remove → `room:kick`, guest has none, line click toggles, click on a count does not toggle); update platform e2e page objects (`members()` → popover).

### Task 10: Kick from the Alibi setup list
- game-sdk events `member.kick.requested` / `member.kick.refused`; shell maps to `room:kick`; dev host: ignore (or test API if trivial – no).
- Alibi `PlayerRow` Remove button (host, not self) → emit; show refusal.
- Tests: alibi LobbyScreen test (host sees Remove for others, emits event; guest none); App.test mapping.

### Task 11: Docs + todo
- features (FR-ROOM-1/4, FR-LOBBY-1/4), protocol (ctx, events), ADR-25/27 notes, ADR-28, `docs/todo.md` (PL): e2e on every PR in CI.
