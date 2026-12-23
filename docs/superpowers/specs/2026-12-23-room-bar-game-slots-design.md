# Room bar cleanup + game slots – design

## Why
Before merging `platform` → `main`: one platform identity on every screen, one bar per room
(the game's own title bar wastes space), and the game – not the platform – decides what it adds
to the bar and when the bar collapses.

## Goals
1. **Logo** – a square SVG logo: "PARTY" above "GAMES", both exactly the same width (`textLength`),
   a link to `/`, visible on every screen (also in a room and below `sm`). Replaces `PlatformTitle` text.
2. **No game title bar** – Alibi drops its bar (`GameTitle` + `RulesButton`). The room bar already
   shows the game name, room code and player count.
3. **Game slots (ADR-27)** – `GameHostContext.slots: { bar: HTMLElement; panel: HTMLElement }`.
   The shell renders two empty containers in `RoomBar` (`bar`: the collapsed line, next to the toggle,
   not inside it; `panel`: the expanded panel's actions). The game fills them with `createPortal`
   from its own React tree (keeps access to its state/socket). The platform knows nothing about
   their content. Standalone dev host passes its own containers.
   - Alibi: `RulesButton` → `slots.bar`; "End game" (host only, while playing) → `slots.panel`.
4. **Collapse on play** – new game → shell event `{ type: "game.status"; playing: boolean }` via
   `ctx.emit`, sent on mount and on every change. Alibi: `playing = phase !== "LOBBY"`. The room bar
   is expanded after a game is picked (and in the picker); it collapses on `playing: true` and
   expands on `playing: false`; the user can still toggle it by hand. The platform still does not
   know the game's phase.
5. **End game** – Alibi command `end_game` (host only, `IN_PROGRESS` → `LOBBY`, same players and
   characters, like `returnToLobby`; error `GAME_NOT_IN_PROGRESS` otherwise) with a confirm dialog.
   Generic for any game by convention: each game injects its own button into `slots.panel`.
6. **Room bar compaction** – drop the "Room settings" heading; visibility becomes a compact
   Private/Public segmented toggle with the info tooltip; the expand toggle gets the
   "Room settings" label/tooltip. Check PL at 375px.
7. **Alibi label** – lobby and game "Room settings" → "Game settings" / "Ustawienia gry".

## Non-goals
- No platform-level end-game command / session event; no platform knowledge of phases.
- No new MF remote exposes (only `./mount`).

## Approaches considered (slots)
- **Portal targets in `ctx` (picked)** – simplest, game keeps its state, no new MF expose.
- Separate MF expose `./toolbar` – no access to the game's state; rejected.
- Declarative button descriptors sent to the shell – the rules modal still needs the game; rejected.

## Left to the builder
Exact logo font/size, toggle styling, test split (Vitest for SDK/shell/domain, Playwright for
bar collapse, logo link, end game, slots in both e2e suites), docs: ADR-27, protocol, features.
