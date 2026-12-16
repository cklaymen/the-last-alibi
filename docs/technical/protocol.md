# Protocol – HTTP, Socket.IO, state and errors

Single source of truth is `games/alibi/contracts` (Zod schemas); this page is a readable map of it. Field-level details: `games/alibi/contracts/src/game/index.ts`, `rooms/index.ts`, `settings/index.ts`, `public-rooms/index.ts`, `replay/index.ts`, `events.ts`, `errors.ts`.

## 1. HTTP

| Method & path | Body / headers | Response | Errors |
|---|---|---|---|
| `GET /health` | – | `{ status: "ok" }` | – |
| `POST /rooms` | `{ playerName }` | `RoomSessionResponse` = `{ room: RoomSummary, session: { playerId, token } }` | `INVALID_PAYLOAD` |
| `POST /rooms/join` | `{ playerName, roomCode, role? }` – `role`: `"player"` (default) / `"spectator"` | `RoomSessionResponse` | `ROOM_NOT_FOUND`, `GAME_FULL` (6 players / 20 spectators), `GAME_NOT_IN_LOBBY` (player outside the lobby; anyone while `FINISHED`), `SPECTATORS_DISABLED` (spectator, running game, `allowSpectators` off), `NAME_TAKEN` |
| `GET /rooms/:code` | – | `RoomInfo` = `{ code, phase, playerCount, maxPlayers, allowSpectators }` (used by the room-link screen) | `ROOM_NOT_FOUND` (also for a malformed code) |
| `GET /rooms/:code/session` | `Authorization: Bearer <token>` | `RoomSessionResponse` (restore after refresh; players and spectators) | `UNAUTHORIZED`, `ROOM_NOT_FOUND` |
| `GET /rooms/:code/replay` | `Authorization: Bearer <token>` of any member (player or spectator) | `ReplayResponse` (§3) | `UNAUTHORIZED` (401, also a token of another room), `REPLAY_NOT_AVAILABLE` (409: game in progress, or lobby without a previous game) |
| `POST /testing/rooms/:code/scenario` | `Scenario` | – | only with `ENABLE_TEST_API=1`, see §6 |

Non-2xx bodies are `{ code: ErrorCode }`. Validation: `playerName` 2–24 chars trimmed; `roomCode` 4–6 digits.

## 2. Socket.IO

Connect with `auth: { token }`. Identity (room + member) is taken from the token; **payloads never contain player identity**. On connect the server emits `room:state` and, if a game exists, `game:state` and – to players of that game only – `game:private`. Spectators never receive `game:private`.

### 2.1 Client → server commands

All commands take an ack callback receiving `CommandResult` = `{ ok: true } | { ok: false, code }`. State changes are not returned in the ack; they arrive as pushes.

| Event | Payload | Who / when | Typical error codes |
|---|---|---|---|
| `room:choose_character` | `{ characterId }` | any player, lobby | `CHARACTER_TAKEN`, `GAME_NOT_IN_LOBBY` |
| `room:start` | `{}` | host, lobby, ≥ 2 players all with characters | `NOT_HOST`, `NOT_ENOUGH_PLAYERS`, `CHARACTER_REQUIRED` |
| `room:kick` | `{ playerId }` (a player or spectator id) | host; players in the lobby, spectators in any phase | `NOT_HOST`, `CANNOT_KICK_SELF`, `PLAYER_NOT_FOUND`, `GAME_NOT_IN_LOBBY` |
| `room:rename` | `{ name }` | any member | `NAME_TAKEN` |
| `room:settings` | partial `RoomSettings` | host; house rules in the lobby, `visibility`/`allowSpectators` in any phase | `NOT_HOST`, `GAME_NOT_IN_LOBBY`, `INVALID_SETTINGS` |
| `room:set_role` | `{ role: "player" \| "spectator" }` | any member, lobby; same role = no-op | `GAME_NOT_IN_LOBBY`, `GAME_FULL` (no free seat) |
| `room:new_game` | `{}` | host, `FINISHED` → lobby (same room, new game id; does not start a game) | `NOT_HOST`, `GAME_NOT_FINISHED` |
| `turn:roll` | `{}` | active player | `NOT_YOUR_TURN`, `ALREADY_ROLLED`, `ALREADY_MOVED`, `ALREADY_SUGGESTED`, `DISPROVE_PENDING` |
| `turn:move` | `{ to: Location }` | active player after rolling | `NOT_ROLLED`, `UNREACHABLE`, `ALREADY_SUGGESTED` |
| `turn:passage` | `{}` | active player at turn start in a corner room | `NO_SECRET_PASSAGE`, `ALREADY_ROLLED`, `ALREADY_SUGGESTED` |
| `turn:suggest` | `{ suspect, weapon }` (room = current room) | active player | `CANNOT_SUGGEST` |
| `turn:disprove` | `{ cardId }` | the current disprover | `NOT_YOUR_DISPROVE`, `CARD_NOT_MATCHING` |
| `turn:accuse` | `{ suspect, weapon, room }` | active player | `NOT_IN_ROOM`, `WRONG_ROOM`, `ACCUSE_AFTER_SUGGESTION_DISABLED`, `DISPROVE_PENDING` |
| `turn:end` | `{}` | active player | `DISPROVE_PENDING` |

Common to game commands: `GAME_NOT_IN_PROGRESS`, `NOT_YOUR_TURN`, `PLAYER_ELIMINATED`; transport: `INVALID_PAYLOAD`, `UNAUTHORIZED`, `INTERNAL`.

**Spectators** may send only `room:kick`, `room:rename`, `room:settings`, `room:set_role`, `room:new_game` and `room:start` (host-only commands still need the host); every other command returns `NOT_A_PLAYER` (flag `allowSpectator` on the handler).

### 2.2 Server → client pushes

| Event | Audience | Payload |
|---|---|---|
| `room:state` | room | `RoomSummary` |
| `game:state` | room | `PublicGameState` |
| `game:private` | one player | `PrivateGameState` |
| `room:kicked` | the removed member's sockets (then disconnected) | – |

### 2.3 Public room list – namespace `/rooms`

Unauthenticated (no token, same `/socket.io` path), read-only: no client commands. The authenticated game namespace `/` is unchanged.

| Event | When | Payload |
|---|---|---|
| `rooms:list` | on connect; then after any room change (create, join, leave, role change, settings, start, finish, new game, delete, presence removal), throttled to one broadcast per `PUBLIC_ROOMS_THROTTLE_MS` = 1000 ms | `PublicRoom[]` – full list |

**`PublicRoom`** – `code`, `hostName`, `playerCount`, `maxPlayers`, `spectatorCount`, `phase` (`LOBBY` / `IN_PROGRESS`), `settings`. Listed: `visibility = public` and (`LOBBY`, or `IN_PROGRESS` with `allowSpectators`). Order: lobby rooms with a free seat first, then by `playerCount` desc, then code.

## 3. State shapes (summary)

**`RoomSummary`** – `id` (current game id, changes when a new game starts; keys the notebook), `code`, `hostId`, `maxPlayers`, `phase` (`LOBBY` / `IN_PROGRESS` / `FINISHED` – the end screen, until `room:new_game`), `players[]` (`id`, `name`, `characterId?`, `presence`), `spectators[]` (`id`, `name`, `presence`), `lastResult` (`winnerId`, `winnerName`, `reason`, `envelope`) or null, `settings`.

**`RoomSettings`** – `accusationPlace`, `accuseAfterSuggestion`, `suggestAfterStaying`, `turnTimeLimitSec`, `disproveTimeLimitSec`, `roomCards`, `autoNotes`, `visibility` (`private` / `public`), `allowSpectators` (see [`../product/features.md` §4.1](../product/features.md#41-room-settings-house-rules)).

**`PublicGameState`** – `gameId`, `status`, `players[]` (`id`, `name`, `characterId`, `cardCount`, `eliminated`, `presence`), `turnOrder`, `turn` (`playerId`, `dice`, `hasMoved`, `pendingSuggestion` = `{ suggesterId, suggestion, disproverId }` or null), `pawns[]`, `weapons[]`, `events[]` (`{ seq, event }`, full history, oldest first), `winner`, `envelope` (only when finished), `settings`, `timer` (`kind`, `playerId`, `remainingMs`, `durationMs`) or null, `roomsWithCards[]`.

**`PrivateGameState`** – `gameId`, `playerId`, `hand`, `availableActions` (`roll`, `move`, `passage`, `suggest`, `accuse`, `end_turn`, `disprove`), `reachable[]`, `disproveRequest` (`suggesterId`, `suggestion`, `matchingCards`) or null, `seenCards[]` (`cardId`, `fromPlayerId`), `envelope` (eliminated accuser only) or null, `roomCards[]` (`roomId`, `cardId`; rooms the player has stood in).

**`ReplayResponse`** (`GET /rooms/:code/replay`) – `game` (`PublicGameState` of the finished game: status `FINISHED`, full event log, envelope, players at the end), `hands` (player id → cards), `envelope`, `roomCards[]` (`roomId`, `cardId`), `frames[]`. `frames.length = events.length + 1`: frame 0 = initial positions, frame *n* = after `events[n − 1]`. **`ReplayFrame`** – `pawns[]`, `weapons[]`, `eliminated[]` (player ids), `activePlayerId` (null before `game_started`), `lastRoll` (dice of the current turn, null until rolled), `shownCardId` (only on `card_shown` frames, from the k-th reveal), `known` (player id → cards that player knew at this step: own hand, cards shown to them, room cards seen).

**`Location`** – `{ kind: "cell", position: { row, col } }` or `{ kind: "room", roomId }` (a pawn is never "on a door").

## 4. Game events (public log)

`game_started`, `rolled`, `moved`, `passage_used`, `suggested`, `cannot_disprove`, `card_shown` (who → to whom, **no card**), `no_one_disproved`, `accused` (with `correct`), `turn_ended`, `turn_skipped` (away), `turn_timed_out`, `disprove_timed_out` (precedes the automatic `card_shown`), `game_won` (`ACCUSATION` / `LAST_STANDING`).

Events never carry hidden card ids; the client derives the log text and notebook deductions from them.

## 5. Error codes

Defined in `games/alibi/contracts/src/errors.ts` (`errorCodes`), mirrored from `GameErrorCode` in the domain, translated in `games/alibi/web/src/shared/errors/i18n.ts`.

- Transport / session: `INVALID_PAYLOAD`, `UNAUTHORIZED`, `ROOM_NOT_FOUND`, `NAME_TAKEN`, `INTERNAL`.
- Lobby: `GAME_FULL`, `PLAYER_ALREADY_JOINED`, `PLAYER_NOT_FOUND`, `CHARACTER_TAKEN`, `NOT_HOST`, `NOT_ENOUGH_PLAYERS`, `CHARACTER_REQUIRED`, `GAME_NOT_IN_LOBBY`, `GAME_NOT_FINISHED`, `CANNOT_KICK_SELF`, `INVALID_SETTINGS`.
- Spectators and replay: `SPECTATORS_DISABLED` (409), `NOT_A_PLAYER` (403), `REPLAY_NOT_AVAILABLE` (409).
- Game: `GAME_NOT_IN_PROGRESS`, `NOT_YOUR_TURN`, `PLAYER_ELIMINATED`, `DISPROVE_PENDING`, `ALREADY_ROLLED`, `ALREADY_MOVED`, `NOT_ROLLED`, `UNREACHABLE`, `NO_SECRET_PASSAGE`, `CANNOT_SUGGEST`, `ALREADY_SUGGESTED`, `NOT_YOUR_DISPROVE`, `CARD_NOT_MATCHING`, `NOT_IN_ROOM`, `WRONG_ROOM`, `ACCUSE_AFTER_SUGGESTION_DISABLED`.

Adding a code: domain `GameErrorCode` → `errorCodes` → HTTP status in `games/alibi/api/src/shared/app-error.ts` → EN + PL translation.

## 6. Test scenario API

`POST /testing/rooms/:code/scenario` (module loaded only with `ENABLE_TEST_API=1`; Playwright sets it). Applied to a **started** game; all fields optional; players referenced **by name**. Schema: `games/alibi/contracts/src/testing/index.ts`.

| Field | Effect |
|---|---|
| `envelope` | Set the solution |
| `hands` | `{ playerName: CardId[] }` |
| `pawns` | `{ characterId: Location }` |
| `weapons` | `{ weaponId: RoomId }` |
| `dice` | Queue of upcoming rolls, e.g. `[[3,4],[1,1]]` |
| `activePlayer` | Make this player active with a fresh turn (the `game_started` event keeps the original `firstPlayerId`) |
| `summonedTo` | `{ playerName: RoomId }` – mark as summoned (may suggest without moving) |
| `roomCards` | `{ roomId: CardId }` – replaces dealt room cards (hands not adjusted) |
| `settings` | Override house rules of the running game |
| `timeLimitsMs` | `{ turn?, disprove? }` – override limits in ms and restart countdowns |

The replay's initial positions (`play.initial`) are set to the pawns and weapons **after** the scenario is applied, so a replay of a scenario game starts from the scenario's board.

The scenario file is append-only (hot file) – add fields, never restructure.
