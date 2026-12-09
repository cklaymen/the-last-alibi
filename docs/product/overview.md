# Product overview

## What it is

**The Last Alibi** is an online, real-time deduction board game for **2–6 players** ("who, with what, where"). It follows the mechanics of the classic Hasbro rulebook (2020 edition, traditional game without clue cards – see [`game-rules.md`](game-rules.md)) but has its **own identity**: its own title, neutral colour-named characters, its own artwork and board drawing. It must not be presented as Cluedo or reuse protected names/artwork.

Players meet in a **room** identified by a numeric code or link, pick characters, and play on a shared board. Rooms are private by default; the host can make a room **public** so it appears on the home screen's live room list and strangers can join or watch. Members are **players** or **spectators** (public view only). One member (the **host**) configures house rules in the lobby. A finished game stays on an **end screen** with the solution and a step-by-step **replay** with all cards revealed; the host's "New game" brings everyone back to the same room's lobby.

## Product goals (requirements)

- **Faithful rules by default**, with deliberate, documented deviations and host-selectable house rules ([`decisions.md`](decisions.md)).
- **Fair and private:** the server decides everything; no client can see another player's cards, the envelope or cards shown to someone else.
- **Mobile first**, comfortable on a 360 px wide phone, responsive on desktop.
- **No accounts:** a nickname is enough; a page refresh or a short disconnection does not lose your seat.
- **Light / dark / system theme** and **Polish / English** interface.
- **Accessible:** every control has a role and accessible name; animations respect `prefers-reduced-motion`.
- **Helpful but optional assistance:** a detective notebook that can deduce facts automatically (host can turn this off).
- **Paced play:** configurable turn and card-showing time limits; absent players do not block the game.

## Out of scope (current product)

Accounts and login, matchmaking and searching/filtering the public room list, room names, chat (also for spectators), bots/AI players, ranking/statistics, offline play, clue cards, joining a game already in progress **as a player** (joining as a spectator is possible), transferring the host role manually, replays of games older than the last one, saved or shared (synchronised) replays, persistence across server restarts (all state is in memory).

## Glossary

| Term | Meaning |
|---|---|
| **Room** | A table with a 4–6 digit code (generated codes have 6 digits); holds the lobby and at most one running or finished game. |
| **Member** | Anyone in a room: a player or a spectator. Nicknames are unique among all members. |
| **Spectator** | A member who watches: sees only the public state (board, players, log, settings), never any cards; becomes a player only in the lobby. |
| **Public room** | A room with `visibility = public`: listed on the home screen (lobby, or running with spectators allowed). Private rooms are reachable by code/link only. |
| **Host** | The room creator (or the next member if the host leaves or is away on the end screen). Configures settings, starts the game, starts a new game from the end screen, can remove players in the lobby and spectators at any time. May be a spectator. |
| **Lobby** | Room phase before a game: join, choose a role and characters, set house rules. |
| **End screen** | Room phase `FINISHED` after a win: final board, result, solution, "Review game" and (host) "New game". |
| **Replay** | Step-by-step review of the last finished game with every card revealed and "what player X knew" highlighting; each viewer navigates locally. |
| **Character / pawn** | One of six colour-named suspects (`red`, `yellow`, `white`, `green`, `blue`, `purple`). All six pawns are on the board even if unplayed. |
| **Card** | 21 cards: 6 suspects, 6 weapons, 9 rooms. |
| **Envelope** | The hidden solution: one suspect + one weapon + one room. |
| **Hand** | Cards dealt to a player. |
| **Room card** | A face-down card lying in a room (optional variant); belongs to nobody. |
| **Suggestion** | "I suspect X with Y in this room" – asks the other players to disprove. |
| **Disprove** | Showing one matching card privately to the suggester. |
| **Accusation** | Final guess of the envelope; wrong = eliminated. |
| **Eliminated** | Player who accused wrongly: no more turns, but still disproves. |
| **Summoned** | A player whose pawn was moved into a room by someone else's suggestion. |
| **Presence** | `online` / `offline` (disconnected < grace period) / `away` (longer). |
| **Action section** | The sticky panel on the game screen showing what is happening and what I can do now. |
| **Notebook** (UI section "Cards") | The merged "my cards + notes" table with manual and automatic marks. |
| **Projection** | The server-built view of the game for everybody (public) or for one player (private). |
