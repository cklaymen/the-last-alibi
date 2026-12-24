# Features – what the application offers

Functional reference of the current application, grouped by screen. Each requirement has a stable id (`FR-<AREA>-<n>`). Rule details are in [`game-rules.md`](game-rules.md); reasons behind choices in [`decisions.md`](decisions.md); wire-level details in [`../technical/protocol.md`](../technical/protocol.md).

Code locations are given as hints (`feature folder` or file) so a reader – human or AI – can jump to the implementation.

---

## 1. Global (every screen)

The **shell** (`apps/platform-web`) is the page; the game (`games/alibi/web`) is mounted into it with Module Federation (ADR-23) and also runs standalone with the dev host (ADR-24).

| Id | Requirement | Where |
|---|---|---|
| FR-APP-1 | Three URLs: `/` (home), `/room/<code>` (the room – game picker or the selected game; its only address and the invite link) and `/games/<game>` (e.g. `/games/alibi`: creates a room with that game – at once with a remembered nickname, otherwise after a nickname form "New room: {game}" – then `/room/<code>`). History API router, no routing library. | `platform-web/src/shared/lib/router`, `app/screens.tsx` |
| FR-APP-2 | Shell header: square **Party Games** logo ("PARTY" above "GAMES", same width; a link home, "Party Games – home", on every screen; inside a room it first asks "Leave room" and confirming is the same as the room bar's "Leave room"), inside a room the nickname button, the language switch (**EN / PL**, default from `navigator.language`) and the theme switch (**Light / Dark / System**, default System). | `platform-web/src/app/AppHeader.tsx`, `features/theme`, `features/locale`, `features/nickname` |
| FR-APP-3 | Theme choice is stored in `localStorage` (`theme`) and applied before first paint by an inline script in the shell's `index.html` (no flash). The user's choice overrides the system preference. The game gets the theme through `data-theme` on `<html>` (same tokens). | `platform-web/src/features/theme` |
| FR-APP-4 | Language is stored in `localStorage`; `<html lang>` follows it. The shell passes it to the game (`ctx.settings`), which follows changes live. All UI text exists in EN and PL. | `platform-web/src/features/locale`, `game-slot/store.ts`, per-feature `i18n.ts` |
| FR-APP-5 | Server errors arrive as codes and are shown translated (EN/PL) – platform codes by the shell, game codes by the game. | `platform-web/src/shared/errors`, `games/alibi/web/src/shared/errors` |
| FR-APP-6 | The app keeps working when `localStorage`/`sessionStorage` throws (private mode etc.); only persistence is lost. | `packages/ui/src/storage.ts` and every store |
| FR-APP-7 | Animations run only under `prefers-reduced-motion: no-preference`; otherwise static colours/borders remain. | `packages/ui/src/styles.css`, `games/alibi/web/src/styles.css` |
| FR-APP-8 | No game bar of its own: the game puts its **Rules** button on the shell's room bar line (`ctx.slots.bar`, ADR-27). It opens "How to play": five one-line base rules, then "In this room" lines generated from the current game settings, each marked with a "Room setting" chip. | `games/alibi/web/src/app/HostSlots.tsx`, `features/rules-help` (`rulesItems.ts`) |
| FR-APP-9 | **One tooltip behaviour** in the HTML UI (`@party-games/ui` → `Tooltip`): hover shows / leave hides (mouse), click or tap pins it, a second click, `Escape` or a press outside closes it; the bubble is linked with `aria-describedby`. Used by the Cards table headers and hand marker and by the setting explanations; the board's SVG tooltips follow the same rules. | `packages/ui/src/ui/Tooltip.tsx` |
| FR-APP-10 | The game is loaded only when a room has it selected; if the remote cannot be loaded the slot shows "The game could not be loaded. Please reload the page." A new game token (role change) is pushed to the game (`ctx.session`); the game reconnects without remounting. Shell and game share one CSS build (ADR-28). | `platform-web/src/features/game-slot` |

## 2. Home screen (join / create)

| Id | Requirement |
|---|---|
| FR-HOME-1 | Enter a nickname (2–24 characters, trimmed) and **Create room** – the server generates a 6-digit code and makes you host. The only game of the catalog (The Last Alibi) is selected at once, so you land in its setup at `/room/<code>` – as a spectator, like everyone: you become a player by picking a character (FR-LOBBY-8). |
| FR-HOME-2 | Or enter a **room code** (4–6 digits, digits-only input) and **Join room** (as a spectator, FR-HOME-5). |
| FR-HOME-3 | The last nickname is remembered in `localStorage` (`nickname`) and pre-filled. |
| FR-HOME-4 | Opening an invite link (`/room/<code>`) without a session shows "Join room {code}" (nickname only) with one **Join** button and a "Create a new room instead" option. The screen checks the room first (`GET /api/rooms/:code`); a malformed or unknown code reports `ROOM_NOT_FOUND` and disables Join. |
| FR-HOME-5 | Everyone joins a room as a **spectator** (also its creator), in every phase of the game; a member becomes a player in the game (Alibi: by picking a character, FR-LOBBY-8). Joining is refused with 20 spectators (`GAME_FULL`). The nickname must be unique among all members of that room (`NAME_TAKEN`, case-insensitive; the same nickname in another room is fine). |
| FR-HOME-7 | Below the nickname form: the live **public room list** (§16). |
| FR-HOME-6 | The footer shows the **build version**: UTC build time `YYYY-MM-DDTHH:MMZ`, optionally followed by the short commit hash (`2026-11-16T14:32Z (13c8392)`); `dev` when running `pnpm dev`. Computed at build time (`__APP_VERSION__` in `apps/platform-web/vite.config.ts`, `GIT_SHA` build arg in Docker). |

## 3. Session and reconnection

| Id | Requirement |
|---|---|
| FR-SES-1 | Creating/joining returns a platform **session token**; it identifies the member (player or spectator) for every room request and the room socket. Nicknames are never identity. With a game selected the room socket also delivers the member's **game token** (JWT with id, nickname and role), which the game uses for its own socket. |
| FR-SES-2 | The session is stored per room code in `sessionStorage` (this tab) with a `localStorage` fallback, so a refresh – or reopening the link after closing the tab – restores the member; the game then restores the character, hand and notebook. Two tabs in the same browser can be two different members. |
| FR-SES-3 | A fresh tab at `/` does not silently adopt another tab's room (the "last room" pointer is tab-only). |
| FR-SES-4 | While the room socket reconnects the room bar shows "Reconnecting…"; after reconnecting both servers push the full current state. |
| FR-SES-5 | **Change nickname** inside a room (header button → dialog); duplicates in the room are rejected (`NAME_TAKEN`). A player's new nickname also appears in the game. |
| FR-SES-6 | **Leave room** (room bar, at any time) removes the member from the room, forgets the session in this browser and returns home. A player who leaves a running game stays in it as permanently away (turns skipped). Kicked members return home with a notice. |

## 4. Room and game setup

### 4.0 Room (shell)

Code: `apps/platform-web/src/features/room`, API `apps/platform-api/src/modules/rooms`.

| Id | Requirement |
|---|---|
| FR-ROOM-1 | A room is shown as the **room bar** (region "Room", always visible, also during a game) above the content area. **Collapsed** it is one line: `#<code>`, the game's name (or "Choosing a game"), the game's own controls (`ctx.slots.bar`, e.g. Rules), then on the right the visibility (lock / globe icon, "Private" / "Public" from `sm`), the **player count** (users icon) and **spectator count** (eye icon) – each opens a popover with the members (FR-LOBBY-1) on hover or click – and the expand button (arrow, tooltip "Room settings", `aria-expanded`, accessible name "#<code> <game> Players: n"). A click on empty line space also toggles. **Expanded**: the actions **Copy invite link** (copies `/room/<code>`; "Link copied"), **Change game** (host, when a game is selected), the game's controls (`ctx.slots.panel`, e.g. the host's **End game**, FR-END-5) and **Leave room**, centred in one row; below them a centred column (same width as the game's setup screen) with the room settings (FR-ROOM-4). **Expanded** in the picker and during the game's setup; it **collapses when play starts** (the game's `game.status`, ADR-27; also after a reload mid-game) and expands again when the game returns to setup. The user can toggle it any time. |
| FR-ROOM-2 | **Content area:** without a game – the **game picker** "Choose a game": one card per catalog game with its name and "{min}–{max} players" (min/max from the `GAMES` catalog; the game enforces them). Only the host can choose ("Play The Last Alibi"); others see "Waiting for the host to choose a game." With a game – the game itself (setup → play → end screen). There is no separate room lobby. The picker and the Alibi setup screen start right under the bars (`ScreenLayout top`), without the centring gap of the home screen. |
| FR-ROOM-3 | **Change game** (host, confirmation "The current game ends for everyone and the room returns to the game choice."): the game session is closed and everyone returns to the picker. Choosing a game again adds the players in join order; those the game refuses (over its maximum) become spectators. |
| FR-ROOM-4 | **Room settings** in the expanded room bar, as compact label–control rows without a heading: only **Visibility** (`private` / `public`, default private – public rooms are listed on the home screen, §16). The host edits it at any time; others see it read-only. It has an info button ("About: {setting}"). Not a game rule: the rules summary does not list it. Watching is always allowed (a public room from the list, a private one through the link, also during a game). |

### 4.1 Game setup (The Last Alibi)

The game's own phase before play (`LOBBY` in code). Code: `games/alibi/web/src/features/lobby`.

| Id | Requirement |
|---|---|
| FR-LOBBY-1 | **Members** (popovers of the room bar counts, FR-ROOM-1): players ("Players (n/max)") with host badge, "(you)" and presence (offline / away), one per line; spectators ("Spectators (n)", or "No spectators") likewise. The game setup screen itself lists the players with their chosen characters and presence (no spectators, no room code). |
| FR-LOBBY-2 | **Character picker**: six character cards; available / selected / taken states. A character can be changed until the game starts; a taken one is rejected (`CHARACTER_TAKEN`). Spectators see it too and use it to become players (FR-LOBBY-8). |
| FR-LOBBY-3 | **Start game** (host only – also a host who is a spectator) is enabled with ≥ 2 players who have all chosen a character; spectators do not count. Others see "Waiting for host" and a hint. |
| FR-LOBBY-4 | The host can **remove a member** (not themselves) from the room bar's member popovers, and a player also from the game's setup list (Alibi: "Remove {name}" → `member.kick.requested` → `room:kick`, refusal shown in the setup screen): spectators at any time, players only while the game agrees (game setup; otherwise `GAME_ALREADY_STARTED`). The removed member's sockets get `room:kicked` and are disconnected. |
| FR-LOBBY-5 | **Game settings panel** (house rules, §4.2): the host edits, everyone else sees the values read-only. Every setting has an info button ("About: {setting}") with a one- or two-sentence explanation of its effect in play, available to everyone (also when the controls are disabled). Changes are allowed only by the host (`NOT_HOST`) and only in setup (`GAME_NOT_IN_LOBBY`). Settings survive "New game". |
| FR-LOBBY-6 | **Last game** summary after a finished game: winner ("You win!" / "{name} wins!"), "Last detective standing" when won by elimination, the envelope solution and **Review game** (opens the replay, §19, until the next game starts). |
| FR-LOBBY-7 | If the host leaves or becomes away, the first present player becomes host, or – with no players left – the first present spectator, at any time (PD-37); the game follows (`host.changed`). When the last member (player or spectator) leaves, the room is deleted and the game session closed. |
| FR-LOBBY-8 | **Roles come from picking a character** (ADR-25). A spectator clicks a free character → the game emits `role.requested` (player) → the shell sends `room:set_role` → the game must agree (setup and a free seat; else `GAME_FULL` / `GAME_ALREADY_STARTED`, sent back as `role.refused` and shown in the setup screen). The new token reaches the game through `ctx.session` (no remount); once its socket has reconnected as a player it chooses the clicked character by itself. A player has **Give up my seat** ("Zrezygnuj") → `role.requested` (spectator), only in setup (frees the character). The host stays host in either role. There is no role toggle in the room bar. |

### 4.2 Game settings (house rules)

Defined in `games/alibi/game/src/shared/types.ts` (`DEFAULT_ROOM_SETTINGS`, option constants). Rule semantics: [`game-rules.md` → Implementation clarifications](game-rules.md#implementation-clarifications-binding-for-this-project). Room settings (visibility, spectators) are platform settings: FR-ROOM-4.

| Setting (UI label) | Field | Options | Default | Effect |
|---|---|---|---|---|
| Accusation location | `accusationPlace` | `any_room` / `named_room` | `any_room` | Accuse from any room, or only naming the room you stand in (room locked in the dialog). Accusing from a corridor is never allowed. |
| Accuse after suggestion in the same turn | `accuseAfterSuggestion` | on / off | on | Off → after suggesting you must wait for your next turn to accuse. |
| Suggest after staying in a room | `suggestAfterStaying` | on / off | off | On → starting the turn in a room allows suggesting there without moving (instead of moving). |
| Turn time limit | `turnTimeLimitSec` | none / 30 / 60 / 90 / 120 / 180 s | 90 s | Server ends the turn when it runs out. |
| Time to show a card | `disproveTimeLimitSec` | none / 15 / 30 / 45 / 60 s | 30 s | Server shows a random matching card when it runs out. |
| Face-down cards in rooms | `roomCards` | 0–8 | 0 | That many cards are placed face down in different rooms instead of being dealt. |
| Automatic notes | `autoNotes` | on / off | on | Cards-table deductions on/off (facts always shown). |

The controls and explanations live in `games/alibi/web/src/features/room-settings` (`RoomSettingsView`), shared by the setup panel and the in-game section (FR-LAYOUT-6).

## 5. Game screen – layout

| Id | Requirement |
|---|---|
| FR-LAYOUT-1 | **Desktop:** board on the left; right column with, in order: action section (sticky at the top), event log, **Cards** (the notebook; players only), **Game settings**. The room bar of the shell stays above the game (the game has no bar of its own). The same layout serves the end screen (§18) and the replay (§19). |
| FR-LAYOUT-2 | **Mobile:** board on top, then action section, event log, Cards, Game settings. The action section is a direct child of `<main>` and uses `position: sticky; top: 0; bottom: 0` – it sticks to the bottom while the board fills the screen and to the top after scrolling past it (pure CSS, no scroll listeners). It has its own background and shadow. |
| FR-LAYOUT-3 | Event log, Cards and Game settings are **collapsible** (the first two expanded by default, Game settings collapsed); the state is remembered per browser (`localStorage` `ui:collapsed:<id>`). |
| FR-LAYOUT-4 | Below the board, in one line: the **players bar** (left, scrolls horizontally if needed) and the **map controls** + / − / reset (right, always visible). |
| FR-LAYOUT-5 | With 6 players the whole screen, including the Cards table, fits 360 px width without horizontal page scrolling. |
| FR-LAYOUT-6 | **Game settings** (last section, collapsed by default, `ui:collapsed:settings`): the game's house rules with the same explanations as in setup, read-only for everyone. Room visibility is changed in the room bar (FR-ROOM-4). |

## 6. Board

| Id | Requirement | Where |
|---|---|---|
| FR-BOARD-1 | Own 24×25 board as inline SVG: 9 rooms with labels, corridors, walls, inaccessible centre, doors (entry only from the corridor square in front), secret-passage markers (kitchen ↔ study, conservatory ↔ lounge), six start squares. | `game/src/board/layout.ts`, `web/features/board` |
| FR-BOARD-2 | All six pawns and six weapons are drawn (room slots or corridor squares); each has an accessible label, e.g. "Ms. Red – Kitchen". | |
| FR-BOARD-3 | **Zoom and pan** (pointer/touch on `viewBox`) with + / − / reset buttons. | `useBoardView.ts` |
| FR-BOARD-4 | **Reachable squares/rooms** (from `me.reachable`) are highlighted and clickable ("Move to row r, column c", "Enter {room}"); clicking moves the pawn. Movement is animated (reduced-motion aware). | |
| FR-BOARD-5 | **My pawn** has a ring; the **active player's pawn** has a distinct (pulsing/accent) highlight. | |
| FR-BOARD-6 | During a suggestion (until the turn ends) the suggested **suspect's pawn** and **weapon** are framed. | `board/selectors.ts` |
| FR-BOARD-7 | **Tooltips** on pawns and weapons: tap/click or long-press (and hover on desktop). Pawn: character name + player nickname if played; weapon: name. A tooltip opens only on a click without drag, so panning, zooming and moving to adjacent squares keep working. The text is clamped to the visible view (also when zoomed) and moves below the token at the top edge (`tooltipAnchor` in `geometry.ts`). | |
| FR-BOARD-8 | Rooms holding a **face-down room card** show a marker ("Face-down card") to everyone. | |

## 7. Players bar

| Id | Requirement |
|---|---|
| FR-PLAYERS-1 | Compact chips in turn order: character avatar + shortened nickname. |
| FR-PLAYERS-2 | Card count, presence (offline / away) and eliminated state as small badges / tooltip; full information in `aria-label`. |
| FR-PLAYERS-3 | The active player is clearly marked (accent frame/background, `aria-current`). |

## 8. Action section

The sticky panel that always says what is going on and what I can do. Components: `TurnPanel` (`features/turn`), `DisprovePanel` + `SuggestionResult` (`features/disprove`), `TimerBar` (`features/timer`), `RoomCardPeek` (`features/room-cards`); composed in `features/game/ActionSection.tsx`.

| Id | Requirement |
|---|---|
| FR-ACT-1 | Shows whose turn it is ("Your turn" / "{name}'s turn") and the latest roll ("You rolled 3 + 4 = 7"). |
| FR-ACT-2 | Buttons appear **only** for actions in `me.availableActions`: **Roll dice**, **Secret passage**, **Suggest**, **Accuse**, **End turn**. After rolling: "Choose where to move on the board." The UI never decides legality itself. Rejected commands show the translated error. |
| FR-ACT-3 | While waiting for a disproof: "Waiting for {name} to show a card…". |
| FR-ACT-4 | **Disprove panel** for the player who must show a card: the suggestion text and a choice among **only the matching cards**; there is no "pass" button (passing is automatic for players without a match). |
| FR-ACT-5 | **Suggestion result** visible to everyone until the turn ends: suggester sees "Nobody could disprove" or "{name} showed you a card:" + the card; others see "Nobody could disprove {name}'s suggestion" or "{by} showed a card to {name}" (never the card). |
| FR-ACT-6 | **Timer bar** attached to the section, visible to all: shows the running countdown – the turn timer, or the disprove timer while someone must show a card (label "Time left for {name}: {s} s"). |
| FR-ACT-7 | **Attention state:** when I must act (my turn with actions, or I must show a card) the section gets an orange-yellow framed highlight with a subtle shimmering animation. In the **last 10 s** (`URGENT_MS`) it additionally pulses red together with the timer. Colours are theme tokens; animation only without reduced motion. |
| FR-ACT-8 | **Room card peek:** when my pawn stands in a room holding a face-down card, the section shows "Face-down card in this room:" with the card (only to me). |
| FR-ACT-9 | An eliminated player sees the banner "You are out – you still have to show cards." |
| FR-ACT-10 | A spectator sees the notice "You are watching this game" instead of controls – no buttons, no attention highlight; whose turn it is, the roll, the timer bar and suggestion results (without cards) stay visible. |

## 9. Dialogs

| Id | Requirement |
|---|---|
| FR-DLG-1 | **Suggestion dialog:** choose suspect and weapon on card grids; the room is fixed to the current room ("You suggest the room you are in") and shows the same hints as the other cards (FR-DLG-3). |
| FR-DLG-2 | **Accusation dialog:** suspect, weapon, room grids and a warning that a wrong accusation eliminates you. With `named_room` the room is preset to the current room and locked. |
| FR-DLG-3 | In both dialogs each card – including the fixed room of a suggestion – shows hints: "In your hand" chip and my current Cards-table mark (live). Shared component `cards/CardHint.tsx`. |
| FR-DLG-4 | Dialogs are modal with focus handling and Cancel; `Escape` or a click on the backdrop closes them. |

## 10. Event log

| Id | Requirement |
|---|---|
| FR-LOG-1 | Human-readable, translated log of all public events: game start, rolls, moves/room entries, passages, suggestions, "cannot disprove", "X showed a card to Y", "Nobody could disprove", accusations (correct / wrong + elimination), turn end, turn skipped (away), turn timed out, disprove timed out (random card shown), win. |
| FR-LOG-2 | The **full** history is sent by the server (no window) so the log and notebook deductions are identical after refresh or on another device. |
| FR-LOG-3 | The log never contains hidden information (no shown card ids, no room card ids). |
| FR-LOG-4 | Suggestion and accusation entries start with icons of the three named cards (suspect, weapon, room; decorative, `aria-hidden`), followed by the unchanged sentence. |
| FR-LOG-5 | Entries are **numbered** `#1…#N` (always, also during the game); entry *n* is replay step *n* (§19). |

## 11. Cards (detective notebook)

The section is titled **Cards** (PL "Karty"); code, storage keys and docs still call it the notebook. One table that replaces the former "My cards", "Notebook" and "Seen cards" panels. Code: `web/features/notebook` (`deduction.ts` – pure deduction, `notebookModel.ts` – marks, `notebookStore.ts` – storage).

| Id | Requirement |
|---|---|
| FR-NB-1 | One row per card, in three sections: suspects / weapons / rooms, with icon + name (truncates on narrow screens). |
| FR-NB-2 | Columns: card | **Overall** mark | one narrow column per **other** player in turn order (no column for me). |
| FR-NB-3 | Player column header: dot in the character colour with the nickname's initial; tooltip with the full nickname (FR-APP-9). Eliminated players keep their column (they still disprove), greyed out. |
| FR-NB-4 | **My cards:** distinct background/border, a hand marker ("In hand" chip, only the hand icon when the column is narrow; tooltip "In your hand"), ✓ overall and ✗ in every player column; locked (not editable). |
| FR-NB-5 | Every cell (player × card) and every overall mark cycles on click: **auto → ✓ → ✗ → ? → auto**. "auto" shows the computed value (or nothing). |
| FR-NB-6 | **Manual always wins** over automatic. Automatic marks are rendered lighter, manual ones normal. |
| FR-NB-7 | Only **manual** marks are stored, in `localStorage` per game and player (`notebook:v2:<gameId>:<playerId>`). Automatic marks are recomputed live, never stored. Older notebook formats are ignored (no migration). Open dialogs see changes immediately. |
| FR-NB-8 | "Shown to me": a ✓ in the column of the player who showed me the card, visually emphasised; mentioned in the cell's `aria-label`. |
| FR-NB-9 | **Show player columns** toggle (default on, `localStorage` `notebook:showPlayers`). Off → only card + overall mark. |
| FR-NB-10 | Accessible `<table>` with row/column headers; cell label "card – player – state (automatic/manual)". |
| FR-NB-11 | **Automatic notes** (setting `autoNotes`, default on) – see §11.1. When off: no automatic marks at all (cells, overall, "in envelope"); still shown because they are facts, not deductions: my cards (highlight + lock) and ✓ "shown to me". |

### 11.1 Automatic deduction rules

Pure function `deduce()` in `features/notebook/deduction.ts`. Inputs: full public event history, my hand, cards shown to me, room cards I have seen, every player's card count. **Manual marks are never an input.** Cell values are monotone (a decided cell is never overwritten) and iteration is bounded, so it always terminates.

Base facts:
1. Player X `cannot_disprove` a suggestion → ✗ at X for its three cards.
2. X showed **me** a card → ✓ at X for that card.
3. X showed a card to **someone else** → constraint "X holds at least one of these three cards"; displayed as **?** at X for those cards not already ✗ (no ? once one of them is ✓ at X).
4. My cards and room cards I have seen → ✗ at every other player.

Propagation (until nothing changes):
5. ✓ at one player → ✗ at all other players.
6. Number of ✓ of a player = their card count → ✗ in all their remaining cells.
7. A "?" constraint with only one card not ✗ at X → ✓ at X.
8. **Envelope:** the last card of a section that nobody is known to hold → "in envelope"; also a card with ✗ at every other player and not mine – but only once every face-down room card is known to me (otherwise it could lie in an unvisited room). Envelope cards are ✗ for everyone.

Overall mark (automatic): ✓ when the card is held by someone (✓ at a player, in my hand or a seen room card); the row is highlighted **"in envelope"** per rule 8.

## 12. Gameplay mechanics (summary)

Full rules: [`game-rules.md`](game-rules.md). The domain functions live in `games/alibi/game/src/<module>`.

| Id | Mechanic | Module |
|---|---|---|
| FR-GAME-1 | **Setup:** all 6 pawns on start squares; 6 weapons in 6 random rooms; envelope = 1+1+1 random; optional room cards; remaining cards dealt round-robin (uneven counts possible, 9/9 for 2 players). | `setup`, `room-cards` |
| FR-GAME-2 | **Turn order:** red first if played, then clockwise by `SEAT_ORDER` (red, yellow, white, green, blue, purple), skipping unplayed characters. | `setup` |
| FR-GAME-3 | **Movement:** roll 2 dice on the server, move orthogonally **up to** the total; no passing occupied corridor squares; rooms via doors only; entering a room ends the move; no re-entering the room left this turn. | `movement` |
| FR-GAME-4 | **Secret passage** from a corner room at the start of the turn, instead of rolling. | `movement` |
| FR-GAME-5 | **Suggestion** in the room entered this turn, or the room you were summoned to (or – with `suggestAfterStaying` – the room you started in). One per turn. It **replaces** movement: no roll/move/passage after it. Moves the named pawn and weapon into the room; a moved player becomes *summoned*. | `suggestion` |
| FR-GAME-6 | **Disproving:** clockwise from the suggester, including eliminated players; players without a match pass automatically; the first with a match must show exactly one card of their choice; only the suggester sees it. | `suggestion` |
| FR-GAME-7 | **Accusation:** on your own turn, not while a disproof is pending, only standing in a room; constrained by `accusationPlace` and `accuseAfterSuggestion`. Correct → win. Wrong → eliminated (sees the envelope privately, turn ends, pawn stays, keeps disproving). | `accusation` |
| FR-GAME-8 | **End of game:** correct accusation, or the last non-eliminated player wins automatically. The room stays `FINISHED` on the end screen (§18) until the host starts a new game (`returnToLobby`: game setup with the last-game summary and a new game id). | `accusation`, `lobby` |
| FR-GAME-9 | **End turn** any time during your turn except while a disproof is pending (also without using the full roll). | `turn-flow` |
| FR-GAME-10 | **Room cards:** a player whose pawn has stood in a room with a face-down card this game (by any means) may see it privately; it stays there; never used for disproving; everyone sees which rooms hold one. | `room-cards` |

## 13. Time limits

| Id | Requirement |
|---|---|
| FR-TIME-1 | Turn countdown with the room's `turnTimeLimitSec`; on expiry the server ends the turn (`turn_timed_out`). |
| FR-TIME-2 | While a suggestion waits for a disproof, the turn countdown is **paused** (not reset) and the disprove countdown (`disproveTimeLimitSec`) runs for the disprover; on expiry the server shows a random matching card (`disprove_timed_out` + `card_shown`). The turn countdown then resumes with the remaining time. |
| FR-TIME-3 | "None" disables the respective countdown. |
| FR-TIME-4 | The public state carries the running timer (`kind`, `playerId`, `remainingMs`, `durationMs`); clients count down locally. |

## 14. Presence and absent players

| Id | Requirement |
|---|---|
| FR-PRES-1 | Presence per member across all their room sockets/tabs, kept by the platform: `online`, `offline` (disconnected for less than the grace period), `away` (longer). Grace period 30 s (`PRESENCE_GRACE_MS`, default `DEFAULT_GRACE_MS`). Changes of players are sent to the game (`player.presence`), which shows and applies them (PD-36). |
| FR-PRES-2 | **No game or game setup:** a member disconnected longer than the grace period is removed from the room (in setup the game removes the player first). |
| FR-PRES-3 | **Game:** an away player keeps the seat; their turns are skipped (`turn_skipped`) and when they must disprove the server shows a random matching card. If every remaining player is away, turns are not skipped. A returning player continues normally. A player who left the room during play is permanently away. An away player who has not returned is removed once the game is back in setup ("New game"). |
| FR-PRES-4 | Presence is visible in the room bar's member lists, the setup player list and the players bar. |
| FR-PRES-5 | **Spectators:** a spectator disconnected longer than the grace period is removed from the room at any time; spectators never affect turns or timers. |
| FR-PRES-6 | **Host:** when the host becomes away, the first present player (else the first present spectator) becomes host at any time, so Start and "New game" are always available. Players who left the room during the game are dropped when "New game" is pressed. |

## 15. Privacy guarantees

| Id | Guarantee |
|---|---|
| FR-PRIV-1 | The envelope is never sent to anyone during the game, except privately to a player eliminated by a wrong accusation; it becomes public only when the game is finished (end screen, replay and the setup screen's last-game summary). |
| FR-PRIV-2 | A hand is sent only to its owner. Other players see only card counts. |
| FR-PRIV-3 | A shown card is sent only to the suggester (`seenCards`); everyone else learns only who showed a card to whom. |
| FR-PRIV-4 | Room card ids are sent only to players who have stood in that room; others see only which rooms hold a card. |
| FR-PRIV-5 | The disprover alone receives the list of their matching cards. |
| FR-PRIV-6 | Spectators (game token with role `spectator`, or any member not among the game's players) receive only the game's `room:state` and `game:state`, never `game:private` – also a member who was a player in a previous game of the room. Their game commands are refused (`NOT_A_PLAYER`). A player token stops working once the member is no longer a player. |
| FR-PRIV-7 | The replay (all hands, envelope, room cards, shown cards) is served only for a finished game – on the end screen or in setup before the next start; during a game `GET /games/alibi/api/sessions/:id/replay` returns `REPLAY_NOT_AVAILABLE`. This is the only exception to FR-PRIV-1…5. |
| FR-PRIV-8 | Public room list entries contain no names except the host's and nothing from the game except which game it is. The platform never receives game state. |

Each guarantee is covered by API tests that record every event a third player's socket receives, and by e2e checks that the private text is absent from other players' DOM.

## 16. Public room list (home screen)

Code: `apps/platform-web/src/features/public-rooms` (`usePublicRooms` connects to the `/rooms` namespace), API `apps/platform-api/src/modules/public-rooms`.

| Id | Requirement |
|---|---|
| FR-ROOMS-1 | The home screen subscribes to the unauthenticated `/rooms` namespace and shows the list live: full list on connect, then the full list again after any change of a room (at most once per second). No polling. |
| FR-ROOMS-2 | Every room with `visibility = public` is listed, whatever the game's phase (PD-35): rooms with a free seat first (no game counts as free), then by player count, then code. Empty state: "No public rooms – create your own". |
| FR-ROOMS-3 | An entry shows "{host}'s room", the code, the game ("The Last Alibi", or "Choosing a game"), players `n/max` (max from the catalog) and "{n} watching". No house rules. |
| FR-ROOMS-4 | One **Join** button per entry. It uses the nickname from the form above (2–24 characters; disabled otherwise) and joins as a spectator (FR-HOME-5); errors (`GAME_FULL`, `NAME_TAKEN`, `ROOM_NOT_FOUND` when the room vanished) are shown translated. |

## 17. Spectators

| Id | Requirement |
|---|---|
| FR-SPEC-1 | A member is a **player** or a **spectator** (a platform role). Everyone joins as a spectator (FR-HOME-5), at any time. Max 20 spectators (`MAX_SPECTATORS`). |
| FR-SPEC-2 | Roles change in the game while it agrees (FR-LOBBY-8); in Alibi only in setup – during play and on the end screen there is no picker. After "New game" a spectator can become a player again. |
| FR-SPEC-3 | In a running game a spectator sees the board, players bar, event log and game settings; the action section shows the spectator notice (FR-ACT-10); there is no Cards section and no reachable squares. |
| FR-SPEC-4 | The host may be a spectator and still manages the room and the game (room settings, start, house rules, kick, "New game", "Change game"). |
| FR-SPEC-5 | The host can remove a spectator at any time (room bar). |
| FR-SPEC-6 | Spectators can change their nickname (unique among all members, FR-SES-5) and leave the room (FR-SES-6); presence: FR-PRES-5; privacy: FR-PRIV-6. |

## 18. End screen

Code: `games/alibi/web/src/features/game/EndPanel.tsx` (action slot), domain `lobby/returnToLobby`.

| Id | Requirement |
|---|---|
| FR-END-1 | After a win the room stays in phase `FINISHED`. Everyone (players and spectators) sees the game screen with the final board; the action section shows the winner ("You win!" / "{name} wins!", "Last detective standing" when won by elimination), the envelope solution and **Review game** (§19). Players still see their Cards. |
| FR-END-2 | Only the host sees **New game** (`room:new_game`); others see "Waiting for the host to start a new game". |
| FR-END-3 | "New game" returns the game to its setup (same players, characters kept but changeable, settings kept, players who left removed, new game id, "Last game" summary). It does not start a game: new people can join as players again and the game starts with the normal Start. |
| FR-END-4 | While the game is `FINISHED` the game refuses new players (`GAME_ALREADY_STARTED`), so people joining through the link or the public list become spectators (if allowed). An away host is replaced (FR-PRES-6). |
| FR-END-5 | **End game** (host only, while the game is `IN_PROGRESS`; in the expanded room bar, injected by the game, ADR-27): after the confirmation "End the game?" / "The game ends for everyone and returns to the lobby." the game returns to its setup without a result (`room:end_game`): same players and characters (minus those who left), settings kept, countdowns cancelled, no "Last game" summary (also not an older one). Everyone sees the setup and the room bar expands. |

## 19. Replay

Code: `web/features/replay` (`ReplayProvider`, `ReplayControls`, `RevealedCards`, `replayView.ts`), domain `replay/buildReplay`. The frames are computed by the server; the web only switches between them.

| Id | Requirement |
|---|---|
| FR-REPLAY-1 | **Review game** (end screen, or "Last game" in setup until the next start) fetches `GET /games/alibi/api/sessions/:id/replay` (with the member's game token) and opens the replay: the game layout with the board of the current step. Any member (player or spectator) may open it. When the next game starts an open replay closes (only the last game is kept, in memory). |
| FR-REPLAY-2 | Step 0 = the initial positions, step *n* = the state after log entry *n*. The board shows pawns, weapons, eliminated players, the active player and the current roll of that step; tokens animate for single steps and jump without animation for larger jumps. |
| FR-REPLAY-3 | The action section becomes the **navigation bar**: First step, Previous step, "Step n of N", Next step, Last step (← / → keys outside text inputs) and **Exit review** (back to the end screen or setup). Each viewer navigates locally in their browser. |
| FR-REPLAY-4 | **Log in replay:** every entry is a "Go to step n" button; the current entry is highlighted (`aria-current="step"`), later entries are dimmed; "X showed a card to Y" entries also show the card. Entries where the selected player gave or received a card are highlighted. |
| FR-REPLAY-5 | **Revealed cards** replaces the Cards section: every card with its owner (player's hand, "Face down in {room}", or Envelope). The **Player's knowledge** selector (default: me; for a spectator the first player in turn order) marks the cards that player knew at the current step ("known", eye icon: own hand, cards shown to them so far, room cards seen); others are dimmed. |
