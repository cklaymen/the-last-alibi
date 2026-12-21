# History – completed work batches

Archive of finished batches. **Not current** – the state of the app is described in [`../README.md`](../README.md). Files here are never edited except for the archive banner.

One folder per batch: `NN-<short-topic>/` with `todo.md` (the original requirements, Polish) and/or `plan.md` (the agent task plan). The number gives the order; add the next number when archiving a batch (see [`../README.md` → Work lifecycle](../README.md#work-lifecycle-todo--plan--docs--history)).

| # | Batch | Completed | Last commit | Summary | Described in |
|---|---|---|---|---|---|
| 01 | [foundations](01-foundations/) | 2026-11-15 | – | Monorepo, realtime lobby, room codes, character choice | `features.md` §2–4 |
| 02 | [mvp-vertical-slices](02-mvp-vertical-slices/) | 2026-11-15 | – | Sessions, themes, PL/EN, own identity, board, full gameplay, notebook, presence, Docker | `features.md` §1–12, 14–15; ADR-1…10 |
| 03 | [house-rules-and-game-ux](03-house-rules-and-game-ux/) | 2026-11-16 | `aaa098e` | House-rule options, turn/disprove timers, room cards, sticky action section, merged notebook with deductions, board highlights/tooltips, build version | `features.md` §4.1, 5–8, 11, 13; PD-3…6, 10, 13–25; ADR-11…16 |
| 04 | [ui-polish](04-ui-polish/) | 2026-11-17 | – | Shared tooltip + map edge clamp, card hints (suggestion room, hand marker), "Notebook" → "Cards", log icons, rules summary, room-setting explanations, in-game settings section | `features.md` FR-APP-8/9, FR-LOBBY-5, FR-LAYOUT-1…6, FR-BOARD-7, FR-DLG-1/3, FR-LOG-4, FR-NB-3/4, §4.1 |
| 05 | [public-rooms-spectators-replay](05-public-rooms-spectators-replay/) | 2026-12-09 | `bad5b8f` | Room visibility + spectator settings, spectators (roles, kick, presence, privacy), live public room list (`/rooms`), end screen with host's "New game", step-by-step replay with revealed cards and player knowledge | `features.md` §16–19, FR-HOME-4/5/7, FR-LOBBY-1/3/4/6–8, FR-LOG-5, FR-PRES-5/6, FR-PRIV-6–8, §4.1; PD-26…31; ADR-19…21 |
| 07 | [game-platform](07-game-platform/) | 2026-12-16 | `b4861be` | Party Games platform: shell + `platform-api` (rooms, roles, presence, public list, game choice, "Change game", room bar with invite link), alibi as an independent game (session API, JWT, MF remote, standalone dev host), shared `ui` / `game-sdk` packages, two e2e suites, Docker for both APIs | `features.md` §1–4, 14, 16–18; PD-32…38; ADR-22…24; `architecture.md`, `protocol.md`, `testing.md` |
| 08 | [room-url-roles-room-bar](08-room-url-roles-room-bar/) | 2026-12-17 | – | One room address `/room/<code>` and `/games/<game>` that creates a room; everyone joins as a spectator and becomes a player by picking a character (shell ↔ game events through `ctx`); no `allowSpectators`; collapsible room bar; setup screens start at the top | `features.md` FR-APP-1, FR-HOME, FR-ROOM, FR-LOBBY-8, FR-SPEC; PD-39…41; ADR-25, ADR-26 |

Note: number 06 is reserved for the open batch "Redis, admin panel, error logs" (`../todo.md`); batches are numbered in archiving order, so it will get the next free number (09). Batch 02's plan has a few unticked items; those still relevant are listed in [`../todo.md`](../todo.md).
