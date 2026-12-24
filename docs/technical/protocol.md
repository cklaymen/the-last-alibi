# Protocol – HTTP, Socket.IO, state and errors

Three wire contracts, each with Zod schemas as the single source of truth; this page is a readable map of them:

- **A. Platform API** (browser ↔ `platform-api`) – `packages/platform-contracts/src` (`rooms.ts`, `session.ts`, `public-rooms.ts`, `games.ts`, `events.ts`, `errors.ts`).
- **B. Game session contract** (platform ↔ any game) – `packages/game-sdk/src` (`session.ts`, `token.ts`, `host.ts`, `testing.ts`).
- **C. Alibi game API** (browser ↔ `alibi-api`) – `games/alibi/contracts/src` (`game/`, `rooms/`, `settings/`, `replay/`, `events.ts`, `errors.ts`, `testing/`).

Non-2xx HTTP bodies are always `{ code: ErrorCode }`. Socket commands take an ack callback receiving `CommandResult` = `{ ok: true } | { ok: false, code }`; state changes are not returned in the ack, they arrive as pushes. **Payloads never contain the caller's identity** – it comes from the handshake token.

---

## A. Platform API (`/api`, `/socket.io`)

### A.1 HTTP (prefix `/api`)

| Method & path | Body / headers | Response | Errors |
|---|---|---|---|
| `GET /api/health` | – | `{ status: "ok" }` | – |
| `POST /api/rooms` | `{ playerName, game? }` | `RoomSessionResponse` = `{ room: RoomSummary, session: { playerId, token } }`. `game` (or else the only catalog game) is selected at once and its session opened; the host starts as a spectator (no players yet). | `INVALID_PAYLOAD` (also an unknown `game`) |
| `POST /api/rooms/join` | `{ playerName, roomCode }` | `RoomSessionResponse`. Always as a spectator, in any phase; the member becomes a player with `room:set_role` (from the game, ADR-25). | `ROOM_NOT_FOUND`, `NAME_TAKEN`, `GAME_FULL` (20 spectators) |
| `GET /api/rooms/:code` | – | `RoomInfo` = `{ code, game, playerCount, maxPlayers }` (`maxPlayers` from the catalog, null without a game; used by the invite-link screen) | `ROOM_NOT_FOUND` (also for a malformed code) |
| `GET /api/rooms/:code/session` | `Authorization: Bearer <session token>` | `RoomSessionResponse` (restore after refresh) | `UNAUTHORIZED` |

Validation: `playerName` 2–24 chars trimmed, unique in the room (case-insensitive); `roomCode` 4–6 digits (generated codes have 6).

### A.2 Room socket (default namespace, path `/socket.io`)

Connect with `auth: { token: <session token> }`; a bad token → `connect_error` `UNAUTHORIZED`. On connect the server emits `room:state` and, with a selected game, `game:token` (only to that member).

| Command | Payload | Who / when | Typical error codes |
|---|---|---|---|
| `room:kick` | `{ playerId }` (a player or spectator id) | host; a player only while the game agrees (alibi: setup) | `NOT_HOST`, `CANNOT_KICK_SELF`, `PLAYER_NOT_FOUND`, `GAME_ALREADY_STARTED` |
| `room:rename` | `{ name }` | any member (players' new nick goes to the game as `player.renamed`) | `NAME_TAKEN` |
| `room:settings` | `{ visibility? }` | host, any time | `NOT_HOST`, `INVALID_SETTINGS` |
| `room:set_role` | `{ role: "player" \| "spectator" }` | any member; same role = no-op; with a game the game must agree. Sent by the shell on the game's `role.requested` (B.3). | `GAME_FULL`, `GAME_ALREADY_STARTED` |
| `room:select_game` | `{ game }` | host, only while no game is selected | `NOT_HOST`, `GAME_ALREADY_SELECTED` |
| `room:change_game` | `{}` | host; closes the game session (`session.closed`, waited for, so selecting the game again gets a fresh session), `game` → null | `NOT_HOST` |
| `room:leave` | `{}` | any member; removes the member for good (ack first, then the server closes all the member's sockets). A player of a running game stays there as permanently away (reason `left`). | – |

Transport errors: `INVALID_PAYLOAD`, `UNAUTHORIZED`, `INTERNAL`.

| Push | Audience | Payload |
|---|---|---|
| `room:state` | room, after every change (also presence) | `RoomSummary` |
| `game:token` | one member: on connect, to everyone after `room:select_game`, to the member after `room:set_role` | `{ game, role, token }` – the member's game JWT (§B.2) and its role; the shell remounts the game only when `game` or `role` differs from the token it holds (a reconnect keeps the mounted game) |
| `room:kicked` | the kicked member's sockets (then disconnected) | – |

**`RoomSummary`** – `code`, `hostId`, `game` (`GameId` or null = game picker), `players[]` and `spectators[]` (`id`, `name`, `presence` = `online` / `offline` / `away`; players in join order), `settings` (`visibility` `private` / `public`; default `DEFAULT_ROOM_SETTINGS` = private). Watching is always allowed. The platform never stores the game's own phase.

### A.3 Public room list – namespace `/rooms`

Unauthenticated (no token, same `/socket.io` path), read-only: no client commands.

| Event | When | Payload |
|---|---|---|
| `rooms:list` | on connect; then after any room change (create, join, leave, role, settings, game selected/changed, delete, presence removal), throttled to one broadcast per `PUBLIC_ROOMS_THROTTLE_MS` = 1000 ms | `PublicRoom[]` – full list |

**`PublicRoom`** – `code`, `hostName`, `game` (or null), `playerCount`, `maxPlayers` (from the catalog, null without a game), `spectatorCount`. Listed: every room with `visibility = public`, whatever the game's phase (the platform does not know it). Order: free seat first (`maxPlayers` null counts as free), then `playerCount` desc, then code.

### A.4 Error codes (`packages/platform-contracts/src/errors.ts`)

`INVALID_PAYLOAD`, `UNAUTHORIZED`, `ROOM_NOT_FOUND`, `NAME_TAKEN`, `INTERNAL`, `PLAYER_ALREADY_JOINED`, `PLAYER_NOT_FOUND`, `NOT_HOST`, `CANNOT_KICK_SELF`, `INVALID_SETTINGS`, `GAME_ALREADY_SELECTED`, and the game's refusals `GAME_FULL`, `GAME_ALREADY_STARTED` (passed through unchanged). Status map: `apps/platform-api/src/shared/app-error.ts`; texts EN+PL: `apps/platform-web/src/shared/errors/i18n.ts`.

---

## B. Game session contract (`@party-games/game-sdk`, ADR-22)

### B.1 Session API (platform → game)

Served by every game under its own prefix (alibi: `/games/alibi/api`). `Authorization: Bearer <PLATFORM_SECRET>`; internal network only. `sessionId` = the room code (one session per room at a time). Wrong/missing bearer → 401 `UNAUTHORIZED`; bad body → 400 `INVALID_PAYLOAD`.

| Method & path | Body | Response |
|---|---|---|
| `POST /sessions` | `{ sessionId, hostId }` | 201 `{ ok: true }`; idempotent for the same `sessionId` |
| `POST /sessions/:id/players` | `{ id, nick }` | 200 \| 409 `{ code: "GAME_FULL" \| "GAME_ALREADY_STARTED" }` \| 404 `ROOM_NOT_FOUND` (unknown session). An existing player = 200, unchanged. |
| `DELETE /sessions/:id/players/:playerId?reason=left\|kicked\|spectate` | – (reason required) | 200 \| 409 `GAME_ALREADY_STARTED` \| 404 `PLAYER_NOT_FOUND`. Alibi: setup – removed for any reason; play / end screen – `left` = permanently away, other reasons refused. Removal closes that player's game sockets. |
| `POST /sessions/:id/events` | `SessionEvent` | 200 `{ ok: true }`; ignored for an unknown or closed session |

**`SessionEvent`**:
- `player.presence` `{ playerId, status: online | offline | away }` – players only; alibi: `away` during play → `resolveAway` (turn skipped, card shown); back `online` → normal turns. In setup the game does not remove an away player – the platform removes them with `DELETE …?reason=kicked`, asked again after every grace period until it succeeds or the player returns.
- `player.renamed` `{ playerId, nick }`.
- `host.changed` `{ hostId }` – the host may be a non-player (spectator); host-only game commands check it.
- `session.closed` – the game deletes the session and disconnects all its sockets.

### B.2 Player token (JWT)

The platform signs one JWT per member and game (`signGameToken`, HS256 with `PLATFORM_SECRET`, 24 h): claims `sub` (member id), `nick`, `role` (`player` / `spectator`), `sessionId`, `game`. The game verifies it (`verifyGameToken`) on its socket and HTTP calls. A token is reissued (`game:token`) when the member's role changes; a removed player's old token is refused.

### B.3 Shell → game web

The game web exposes `./mount` (Module Federation, ADR-23): `mount(el, ctx) → unmount`, where `ctx: GameHostContext` = `{ session: Observable<{ token, me: { id, nick, role } }>, settings: Observable<{ locale }>, basePath, emit, events, slots: { bar, panel } }` (a new role pushes a new `session`; the game reconnects, it is not remounted) (`basePath` = `/room/<code>`; `slots` = containers in the shell's room bar the game fills, ADR-27). The theme comes from `data-theme` on `<html>`.

Events (ADR-25), discriminated unions in `game-sdk/host.ts`:

| Direction | Event | Meaning |
|---|---|---|
| game → shell (`ctx.emit`) | `{ type: "role.requested", role }` | The member asks to become a player (Alibi: clicked a free character) or a spectator ("Give up my seat"). The shell sends `room:set_role`; on success the new `game:token` is pushed to `ctx.session` (no remount). |
| game → shell (`ctx.emit`) | `{ type: "member.kick.requested", memberId }` | The host removes a member (Alibi: Remove in the setup player list). The shell sends `room:kick`. |
| shell → game (`ctx.events`) | `{ type: "member.kick.refused", code }` | The kick was refused (e.g. `GAME_ALREADY_STARTED`); the game shows the code. |
| game → shell (`ctx.emit`) | `{ type: "game.status", playing }` | Sent on mount and on every change (Alibi: `playing` = phase is not `LOBBY`). The shell collapses the room bar while playing and expands it otherwise (ADR-27). |
| shell → game (`ctx.events`) | `{ type: "role.refused", code }` | The request was refused (`GAME_FULL`, `GAME_ALREADY_STARTED`, …); the game shows the code. |

### B.4 Test sessions (`ENABLE_TEST_API=1` only)

`POST /testing/sessions { players, spectators }` → 201 `{ sessionId, tokens: [{ id, nick, role, token }] }` (schemas in `game-sdk/testing.ts`; used by the dev host and the game e2e). Alibi: `sessionId` = 6 digits, nicks "Player N" / "Spectator N", host = the first player.
`POST /testing/sessions/:id/role { token, role }` → 200 `{ token }`: what the platform does on `role.requested` (adds / removes the token's member as a player, returns a token with the new role); 409 `{ code }` when the game refuses, 401 for a token of another session. The dev host uses it and pushes the new token to `ctx.session` (no remount, no reload).

---

## C. Alibi game API (`/games/alibi/api`, `/games/alibi/socket.io`)

### C.1 HTTP

| Method & path | Body / headers | Response | Errors |
|---|---|---|---|
| `GET /games/alibi/api/health` | – | `{ status: "ok" }` | – |
| Session API (§B.1) | bearer `PLATFORM_SECRET` | | |
| `GET /games/alibi/api/sessions/:id/replay` | `Authorization: Bearer <member JWT>` (player or spectator; `sessionId` claim must match) | `ReplayResponse` (§C.3) | `UNAUTHORIZED` (401), `REPLAY_NOT_AVAILABLE` (409: game in progress, or setup without a previous game) |
| `POST /games/alibi/api/testing/sessions` | §B.4 | | `ENABLE_TEST_API=1` only |
| `POST /games/alibi/api/testing/sessions/:id/scenario` | `Scenario` (§C.6) | – | `ENABLE_TEST_API=1` only |

### C.2 Game socket

Connect with `io({ path: "/games/alibi/socket.io", auth: { token: <JWT> } })`. Refused (`connect_error` `UNAUTHORIZED`) for a bad signature or expiry, `game !== "alibi"`, an unknown session, or role `player` whose `sub` is not a player of the session (a spectator token works for any id). On connect the server emits `room:state`, `game:state` (if a game runs or finished) and – to players of that game only – `game:private`. Spectator sockets join only the session channel.

| Command | Payload | Who / when | Typical error codes |
|---|---|---|---|
| `room:choose_character` | `{ characterId }` | any player, setup | `CHARACTER_TAKEN`, `GAME_NOT_IN_LOBBY` |
| `room:start` | `{}` | host, setup, ≥ 2 players all with characters | `NOT_HOST`, `NOT_ENOUGH_PLAYERS`, `CHARACTER_REQUIRED` |
| `room:settings` | partial `RoomSettings` (house rules) | host, setup | `NOT_HOST`, `GAME_NOT_IN_LOBBY`, `INVALID_SETTINGS` |
| `room:new_game` | `{}` | host, `FINISHED` → setup (same session, new game id; does not start a game) | `NOT_HOST`, `GAME_NOT_FINISHED` |
| `room:end_game` | `{}` | host, `IN_PROGRESS` → setup: ends the game early without a result (same players and characters minus those who left, new game id; countdowns cancelled; `lastResult` cleared) | `NOT_HOST`, `GAME_NOT_IN_PROGRESS` |
| `turn:roll` | `{}` | active player | `NOT_YOUR_TURN`, `ALREADY_ROLLED`, `ALREADY_MOVED`, `ALREADY_SUGGESTED`, `DISPROVE_PENDING` |
| `turn:move` | `{ to: Location }` | active player after rolling | `NOT_ROLLED`, `UNREACHABLE`, `ALREADY_SUGGESTED` |
| `turn:passage` | `{}` | active player at turn start in a corner room | `NO_SECRET_PASSAGE`, `ALREADY_ROLLED`, `ALREADY_SUGGESTED` |
| `turn:suggest` | `{ suspect, weapon }` (room = current room) | active player | `CANNOT_SUGGEST` |
| `turn:disprove` | `{ cardId }` | the current disprover | `NOT_YOUR_DISPROVE`, `CARD_NOT_MATCHING` |
| `turn:accuse` | `{ suspect, weapon, room }` | active player | `NOT_IN_ROOM`, `WRONG_ROOM`, `ACCUSE_AFTER_SUGGESTION_DISABLED`, `DISPROVE_PENDING` |
| `turn:end` | `{}` | active player | `DISPROVE_PENDING` |

Common to game commands: `GAME_NOT_IN_PROGRESS`, `NOT_YOUR_TURN`, `PLAYER_ELIMINATED`; transport: `INVALID_PAYLOAD`, `UNAUTHORIZED`, `INTERNAL`.

**Spectators** (role `spectator`, or any member not in `players`) may send only `room:start`, `room:settings`, `room:new_game` and `room:end_game` (still host-only); every other command returns `NOT_A_PLAYER` (flag `allowSpectator` on the handler).

| Push | Audience | Payload |
|---|---|---|
| `room:state` | session | `RoomSummary` |
| `game:state` | session | `PublicGameState` |
| `game:private` | one player | `PrivateGameState` |

### C.3 State shapes (summary)

**`RoomSummary`** (the game session, `room:state` of the game socket) – `id` (current game id, changes when a new game starts; keys the notebook), `code` (= session id = platform room code), `hostId` (may be a spectator), `maxPlayers`, `phase` (`LOBBY` = game setup / `IN_PROGRESS` / `FINISHED` – the end screen, until `room:new_game`), `players[]` (`id`, `name`, `characterId?`, `presence` as reported by the platform; players who left a running game show as `away`), `lastResult` (`winnerId`, `winnerName`, `reason`, `envelope`) or null, `settings`. Spectators are not listed: a member whose id is not in `players` is a spectator.

**`RoomSettings`** – `accusationPlace`, `accuseAfterSuggestion`, `suggestAfterStaying`, `turnTimeLimitSec`, `disproveTimeLimitSec`, `roomCards`, `autoNotes` – house rules only (see [`../product/features.md` §4.2](../product/features.md#42-game-settings-house-rules)).

**`PublicGameState`** – `gameId`, `status`, `players[]` (`id`, `name`, `characterId`, `cardCount`, `eliminated`, `presence`), `turnOrder`, `turn` (`playerId`, `dice`, `hasMoved`, `pendingSuggestion` = `{ suggesterId, suggestion, disproverId }` or null), `pawns[]`, `weapons[]`, `events[]` (`{ seq, event }`, full history, oldest first), `winner`, `envelope` (only when finished), `settings`, `timer` (`kind`, `playerId`, `remainingMs`, `durationMs`) or null, `roomsWithCards[]`.

**`PrivateGameState`** – `gameId`, `playerId`, `hand`, `availableActions` (`roll`, `move`, `passage`, `suggest`, `accuse`, `end_turn`, `disprove`), `reachable[]`, `disproveRequest` (`suggesterId`, `suggestion`, `matchingCards`) or null, `seenCards[]` (`cardId`, `fromPlayerId`), `envelope` (eliminated accuser only) or null, `roomCards[]` (`roomId`, `cardId`; rooms the player has stood in).

**`ReplayResponse`** (`GET /sessions/:id/replay`) – `game` (`PublicGameState` of the finished game: status `FINISHED`, full event log, envelope, players at the end), `hands` (player id → cards), `envelope`, `roomCards[]` (`roomId`, `cardId`), `frames[]`. `frames.length = events.length + 1`: frame 0 = initial positions, frame *n* = after `events[n − 1]`. **`ReplayFrame`** – `pawns[]`, `weapons[]`, `eliminated[]` (player ids), `activePlayerId` (null before `game_started`), `lastRoll` (dice of the current turn, null until rolled), `shownCardId` (only on `card_shown` frames, from the k-th reveal), `known` (player id → cards that player knew at this step: own hand, cards shown to them, room cards seen).

**`Location`** – `{ kind: "cell", position: { row, col } }` or `{ kind: "room", roomId }` (a pawn is never "on a door").

### C.4 Game events (public log)

`game_started`, `rolled`, `moved`, `passage_used`, `suggested`, `cannot_disprove`, `card_shown` (who → to whom, **no card**), `no_one_disproved`, `accused` (with `correct`), `turn_ended`, `turn_skipped` (away), `turn_timed_out`, `disprove_timed_out` (precedes the automatic `card_shown`), `game_won` (`ACCUSATION` / `LAST_STANDING`).

Events never carry hidden card ids; the client derives the log text and notebook deductions from them.

### C.5 Error codes

Defined in `games/alibi/contracts/src/errors.ts` (`errorCodes`), mirrored from `GameErrorCode` in the domain, translated in `games/alibi/web/src/shared/errors/i18n.ts`.

- Transport / session: `INVALID_PAYLOAD`, `UNAUTHORIZED`, `ROOM_NOT_FOUND` (unknown session), `INTERNAL`.
- Setup and membership: `GAME_FULL`, `GAME_ALREADY_STARTED`, `PLAYER_NOT_FOUND`, `CHARACTER_TAKEN`, `NOT_HOST`, `NOT_ENOUGH_PLAYERS`, `CHARACTER_REQUIRED`, `GAME_NOT_IN_LOBBY`, `GAME_NOT_FINISHED`, `INVALID_SETTINGS`.
- Spectators and replay: `NOT_A_PLAYER` (403), `REPLAY_NOT_AVAILABLE` (409).
- Game: `GAME_NOT_IN_PROGRESS`, `NOT_YOUR_TURN`, `PLAYER_ELIMINATED`, `DISPROVE_PENDING`, `ALREADY_ROLLED`, `ALREADY_MOVED`, `NOT_ROLLED`, `UNREACHABLE`, `NO_SECRET_PASSAGE`, `CANNOT_SUGGEST`, `ALREADY_SUGGESTED`, `NOT_YOUR_DISPROVE`, `CARD_NOT_MATCHING`, `NOT_IN_ROOM`, `WRONG_ROOM`, `ACCUSE_AFTER_SUGGESTION_DISABLED`.

Adding a code: domain `GameErrorCode` → `errorCodes` → HTTP status in `games/alibi/api/src/shared/app-error.ts` → EN + PL translation.

### C.6 Test scenario API

`POST /games/alibi/api/testing/sessions/:id/scenario` (module loaded only with `ENABLE_TEST_API=1`; both e2e suites set it; `:id` = session id = platform room code). Applied to a **started** game; all fields optional; players referenced **by name** (nick). Schema: `games/alibi/contracts/src/testing/index.ts`.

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
