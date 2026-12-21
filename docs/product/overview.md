# Product overview

## What it is

**Party Games** is an online platform for party games played in the browser. The platform (the **shell**) owns everything that is the same for every game: nickname, theme and language, **rooms** with invite links, players and spectators, presence, the public room list and the choice of game. Each game is an independent app (its own API and web) loaded into the shell; today the catalog has one game.

**The Last Alibi** is an online, real-time deduction board game for **2–6 players** ("who, with what, where"). It follows the mechanics of the classic Hasbro rulebook (2020 edition, traditional game without clue cards – see [`game-rules.md`](game-rules.md)) but has its **own identity**: its own title, neutral colour-named characters, its own artwork and board drawing. It must not be presented as Cluedo or reuse protected names/artwork.

People meet in a **room** identified by a numeric code or invite link. Rooms are private by default; the host can make a room **public** so it appears on the home screen's live room list. Members are **players** or **spectators** (public view only). The room bar (one collapsible line: code, game, player count; expanded: invite link, members, room settings, "Change game", "Leave room") stays on screen above the game. A room has one address, `/room/<code>`; `/games/alibi` creates a room with the game. Creating a room selects The Last Alibi at once. Everyone enters as a spectator and becomes a player by picking a character in the **game setup**, where the host also sets house rules; once play starts newcomers watch. A finished game stays on an **end screen** with the solution and a step-by-step **replay** with all cards revealed; the host's "New game" brings everyone back to the setup of the same room.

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

Accounts and login, matchmaking and searching/filtering the public room list, room names, chat (also for spectators), bots/AI players, ranking/statistics and game history (later in the platform), a second game, offline play, clue cards, joining a game already in progress **as a player** (joining as a spectator is possible), transferring the host role manually, replays of games older than the last one, saved or shared (synchronised) replays, persistence across server restarts (all state is in memory).

## Glossary

| Term | Meaning |
|---|---|
| **Platform / shell** | Party Games: the page around the games (header, home, room bar) and `platform-api`. |
| **Game catalog** | The games the platform offers (`GAMES` in `platform-contracts`): id, min/max players, remote entry. Today: The Last Alibi (2–6). |
| **Room** | A platform table with a 4–6 digit code (generated codes have 6 digits) and invite link `/room/<code>`; holds the members, room settings and at most one selected game. |
| **Game session** | One running instance of a game for a room (session id = room code), opened when the game is selected and closed by "Change game" or when the room is deleted. |
| **Member** | Anyone in a room: a player or a spectator. Nicknames are unique among all members. |
| **Spectator** | A member who watches: sees only the public game state, never any cards. Becomes a player only when the game accepts (Alibi: in setup). |
| **Public room** | A room with `visibility = public`: listed on the home screen. Private rooms are reachable by code/link only. |
| **Host** | The room creator (or the next present member if the host leaves or is away). Manages room settings, chooses/changes the game, starts the game, sets house rules, starts a new game from the end screen, removes members. May be a spectator. |
| **Game setup** | The game's phase before play (`LOBBY` in code): choose characters, set house rules, join as a player. |
| **End screen** | Game phase `FINISHED` after a win: final board, result, solution, "Review game" and (host) "New game". |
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
| **Presence** | `online` / `offline` (disconnected < grace period) / `away` (longer); detected by the platform, applied by the game. |
| **Action section** | The sticky panel on the game screen showing what is happening and what I can do now. |
| **Notebook** (UI section "Cards") | The merged "my cards + notes" table with manual and automatic marks. |
| **Projection** | The server-built view of the game for everybody (public) or for one player (private). |
| **Game token** | A JWT signed by the platform (member id, nickname, role, session, game) that a member's browser uses to talk to the game API. |
