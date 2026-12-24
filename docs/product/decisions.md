# Product and rule decisions

Decisions about *what* the game does – especially where it deliberately differs from the official rulebook – and why. Architecture decisions are in [`../technical/adr.md`](../technical/adr.md). Status is **Accepted** unless stated otherwise. Ids are stable; append new ones.

Format: **Decision** · *Why* · *Consequences / where*.

---

## Rules and deviations from the rulebook

**PD-1 – Traditional game without clue cards.**
The 29 clue cards of the 2020 edition are not used.
*Why:* the rulebook allows it; the clue mechanic adds a lot of UI for little deduction value.
*Where:* `game-rules.md` intro.

**PD-2 – Movement "up to" the dice total.**
A player may stop on any reachable square within the total, instead of moving exactly the number rolled.
*Why:* on a touch screen choosing a destination is the natural interaction; exact counting adds friction and invites "wasted" turns.
*Where:* `games/alibi/game/src/movement/reachable.ts`.

**PD-3 – Suggestion only after entering (or being summoned) – staying is a house rule.**
By default a suggestion requires entering the room this turn or having been moved there by someone else's suggestion. The rulebook behaviour (suggest after staying) is the host option `suggestAfterStaying` (default off).
*Why:* the original app behaviour; prevents repeating the same suggestion turn after turn from one room. The option keeps the official rule available.

**PD-4 – A suggestion replaces movement.**
After suggesting, a player cannot roll, move or use a passage in that turn. A summoned player chooses: move **or** suggest in the room they were moved to.
*Why:* matches the rulebook ("on your next turn you may move your dice roll, or make a suggestion in that room") and closes a loophole (suggest, then walk away in the same turn). Error code `ALREADY_SUGGESTED`.

**PD-5 – Accusation only from a room.**
An accusation requires the pawn to stand in a room (any room by default). Host option `accusationPlace = named_room` additionally requires naming that room.
*Why:* the rulebook's reference section says you must be in a room to accuse; `named_room` is a popular stricter house rule. Error codes `NOT_IN_ROOM`, `WRONG_ROOM`.

**PD-6 – Accusing right after a suggestion is allowed, but can be disabled.**
Option `accuseAfterSuggestion` (default on, as in the rulebook). Off → wait until the next turn.
*Why:* some groups find "suggest, see nothing, accuse" too strong. Error code `ACCUSE_AFTER_SUGGESTION_DISABLED`.

**PD-7 – Last non-eliminated player wins automatically.**
The official "nobody wins" ending cannot happen.
*Why:* in an online game a lone remaining player has no meaningful game left; ending is cleaner.
*Where:* `winReason: "LAST_STANDING"`.

**PD-8 – Eliminated players keep disproving.**
They have no turns but must show cards; their pawn stays and can be summoned.
*Why:* rulebook; otherwise their cards would leave the information pool.

**PD-9 – Disproving is mandatory and automatic for players without a match.**
No "pass" button exists; the server passes for players with no matching card.
*Why:* rulebook says a player with a match must show; automation removes waiting for trivial passes.

**PD-10 – Face-down room cards instead of the 2-player variant.**
The official 2-player variant (4 cards face down in rooms) is generalised into the option `roomCards` 0–8 for any player count, default 0 (2 players get a normal 9/9 deal). A card can be peeked by anyone whose pawn has stood in that room this game, however they got there; it never disproves.
*Why:* one mechanic covers the official variant and lets groups balance hand sizes.

**PD-11 – Classic board with a Hall.**
The board follows the classic layout with the Hall (the 2020 edition has a Bathroom there), drawn originally.
*Why:* familiar layout; the drawing and geometry are our own.

**PD-12 – Own identity.**
Title "The Last Alibi", colour-named characters (`red` … `purple` → "Ms. Red", "Col. Yellow", …), own icons and artwork; no original names or images. Display names live only in `web/features/cards/i18n.ts`, artwork mapping in `cardArt.ts`.
*Why:* legal – the product must not present itself as Cluedo.

## Online play

**PD-13 – Host-configurable house rules in the lobby only.**
All house rules are set by the host before the game (the "Room" group – visibility and spectators – may also change later, PD-30), visible to everyone, kept when the room returns to the lobby.
*Why:* rules must not change under players' feet; keeping them avoids re-configuring every game.

**PD-14 – Time limits by default (turn 90 s, show a card 30 s).**
On expiry the server ends the turn / shows a random matching card. The turn timer pauses during a disproof.
*Why:* one slow or distracted player must not stall a 6-player game; pausing keeps the disprover's delay from eating the active player's time.

**PD-15 – Absent players are handled automatically.**
After a 30 s grace period a disconnected player leaves the lobby, or in a game becomes "away" (turns skipped, cards shown randomly). They can return at any time.
*Why:* a dropped connection must neither stop the game nor cost the seat.
*Note:* an older plan specified 60 s; 30 s is the implemented value (`DEFAULT_GRACE_MS`). Since the platform split the platform detects the absence and the game applies the effect (PD-36).

**PD-16 – No game-over screen; the room returns to the lobby immediately.** *(Superseded by PD-26.)*
The lobby shows the last-game summary (winner, reason, solution); the host can start a new game with the same players.
*Why:* fewer screens; "play again" becomes simply "start game". Superseded the earlier `room:restart` / `GameOverScreen` design.

**PD-17 – No joining mid-game, no spectators.** *(Superseded by PD-27; joining a running game as a player is still not possible.)*
*Why:* hands are dealt at start; a late joiner has nothing to do. Out of scope for now.

## Game screen UX

**PD-18 – One sticky action section.**
Everything that requires attention (turn buttons, disprove choice, suggestion result, timer, room card) is in one panel that stays visible (desktop: sticky top; mobile: sticky top *and* bottom, CSS only).
*Why:* players on phones missed prompts below the board.

**PD-19 – Attention highlight and urgency.**
Orange-yellow animated frame when I must act; red pulse in the last 10 s.
*Why:* the most common failure was not noticing it is your turn or that you must show a card.

**PD-20 – Suggestion result in the action section, not only in the log.**
Visible to all until the end of the turn; the card itself only to the suggester. The former "Seen cards" list was removed (history lives in the notebook and log).

**PD-21 – Merged notebook table with per-player columns.**
"My cards", notebook and "seen cards" became one table with a column per other player.
*Why:* real players track *who* has what; three separate panels duplicated information.

**PD-22 – Automatic notes are facts-only and overridable.**
Deductions use only provable facts (never manual marks); manual marks always win in display; automatic marks look lighter; only manual marks are stored. Host can turn automation off (`autoNotes`), leaving only facts the player knows directly.
*Why:* helpful for casual players without taking agency from experienced ones; never trust user input as fact (it may be wrong); recomputation keeps the notebook consistent across devices.

**PD-23 – Full event history sent to clients.**
The previous 50-event window was removed.
*Why:* deductions and the log must be identical after a refresh or on another device. The history is small (hundreds of events at most).

**PD-24 – No notebook migration.**
Notebook storage key is versioned (`notebook:v2:`); older entries are ignored.
*Why:* a new version means a server restart, which wipes all games anyway.

**PD-25 – Visible build version on the home screen.**
UTC build timestamp (minutes) plus optional short commit hash; `dev` locally. Computed at build time without git inside the Docker build (`.git` is ignored) – the hash is passed as `GIT_SHA`.
*Why:* lets testers report which build they played.

## Public rooms, spectators and replay

**PD-26 – End screen; "New game" goes through the lobby.**
A won game stays `FINISHED` on the game screen (final board, result, solution, "Review game"). Only the host has "New game" (`room:new_game`), which returns the room to the lobby (same members, characters kept but changeable, settings kept, absent players removed); the game is then started with the normal Start. Nobody joins while `FINISHED` and the room is not on the public list. An away host on the end screen is replaced by the first present player, else the first present spectator.
*Why:* players want to look at the final board and review the game before moving on; going through the lobby lets new players join a public room before the next game and lets members switch roles. Replaces PD-16.
*Where:* `lobby/returnToLobby` (host check in the domain, `NOT_HOST` / `GAME_NOT_FINISHED`). The away-host replacement is now done by the platform in any state (PD-37); "not on the public list while `FINISHED`" no longer holds (PD-35).

**PD-27 – Spectators see the public state only.**
A member is a player or a spectator (`Game.spectators`). Spectators get `room:state` + `game:state`, never `game:private`; player commands return `NOT_A_PLAYER`. They become players only in the lobby (`room:set_role`, needs a free seat). They may join a running game only when `allowSpectators` is on (default on); joining a running game **as a player** stays impossible. Max 20 spectators. A disconnected spectator is removed after the grace period in every phase. The host can remove spectators in any phase (players only in the lobby).
*Why:* lets people follow friends' or public games without any chance of leaking cards; removing spectators at any time protects games from trolls. Replaces PD-17.
*Since batch 07:* roles belong to the platform room (PD-32); "becoming a player" means the game accepts the member (alibi: only in setup); a player refused by the game may fall back to spectator (PD-33). *Since batch 08:* everyone joins as a spectator and watching is always allowed (PD-40).

**PD-28 – The host may be a spectator.**
The host role is independent of the member role: a spectating host manages the room (settings, start, kick, new game). When the host leaves, the first remaining player becomes host, else the first spectator; the room is deleted only when no players and no spectators remain.
*Why:* an organiser can run a table without playing; a room with only spectators left must still have someone in charge.

**PD-29 – Replay reveals everything, only for the last finished game, served on demand.**
After a game ends every member can review it step by step with all hands, the envelope, room cards and every shown card revealed – the only exception to the privacy rules, and only for a finished game (`FINISHED`, or the lobby before the next start). Only the last game is kept, in memory; the next start drops it. Each viewer navigates locally (no shared navigation). The replay is fetched on demand (`GET /games/alibi/api/sessions/:id/replay`, any member's game token) instead of being pushed to the room when the game ends, as the original requirement said.
*Why:* reviewing a finished game is how players learn deduction; nothing is secret any more once it is over. On demand gives the same result without re-sending a large payload on every lobby change, and late joiners get it for free.

**PD-30 – Rooms are private by default; spectating is on by default.** *(Spectating part superseded by PD-40: watching is always allowed, `allowSpectators` is gone.)*
New rooms have `visibility = private` and `allowSpectators = on`. Both are **room** settings of the platform (room bar → "Room settings"; "Spectators can join"), not game rules, and the host may change them **at any time**, also during a game and on the end screen. `allowSpectators` matters once a game is selected: it allows joining as a spectator and the fallback to spectator when the game refuses a player.
*Why:* nobody's table appears on a public list without the host choosing it; within a room watching is harmless (public state only) and convenient. They are not game rules, so changing them mid-game is fair, and it lets the host hide a game from the public list or close it to new spectators (e.g. against trolls).

**PD-31 – Public room list without names except the host's.** *(Superseded by PD-35.)*
Public rooms are listed live on the home screen (lobby rooms; running games only with spectators allowed; never `FINISHED`). An entry shows the host's nickname, counts, phase and a settings summary – no other members' names, nothing from the game.
*Why:* enough to choose a table; the list is readable without a session, so it must not expose people who did not create the room.

## Game platform (batch 07)

**PD-32 – Party Games: the platform owns rooms and people, the game decides who plays.**
The product is a platform (shell) into which games are loaded; The Last Alibi is the first game. Nickname, theme, language, rooms, roles, invitations, the public list and presence belong to the platform; the game keeps only its setup (characters, house rules), play, end screen and replay. The platform asks the game to add or remove a player and the game accepts or refuses (`GAME_FULL`, `GAME_ALREADY_STARTED`); the catalog's min/max are only shown, the game enforces them.
*Why:* rooms, presence and spectators are the same for every party game; later chat, accounts and rankings belong there too. Letting the game decide keeps its rules (seat limits, no joining mid-play) in one place. *Where:* ADR-22.

**PD-33 – Join through the invite link until play starts.** *(Superseded by PD-39 and PD-40: one room address; everyone joins as a spectator and becomes a player in the game.)*
Anyone with the link (`/room/<code>` or `/games/alibi/<code>`) chooses a nickname and "Join" (player, default) or "Watch". During the game setup a free seat makes them a player at once. When the game refuses (full, or play has started) they become a spectator if the room allows spectators, otherwise they get the game's error. Joining as a spectator after a game is selected also needs `allowSpectators` (`SPECTATORS_DISABLED`). Kicking a player and switching roles work only while the game agrees (alibi: setup); after "New game" a spectator can become a player again.
*Why:* friends arriving late should not need a new room; the same flow works for any future game.

**PD-34 – "Change game" returns everyone to the game picker.**
The host (with a confirmation) closes the game session; the room shows the game picker. Choosing a game adds the players in join order and the extra ones become spectators. With a single game in the catalog it is selected automatically when the room is created, so there is no separate room lobby and no "Go to game" button.
*Why:* one room can host several games in a row without re-inviting people; with one game the picker would be an empty step.

**PD-35 – Public list: every public room, no house rules.**
Every room with `visibility = public` is listed, whatever the game's phase (the platform does not know it): host's nickname, game, players `n/max`, spectators and one **Join** button – no house-rules summary, no phase. A public room on the end screen is listed too; joining then follows PD-33. Supersedes PD-31 (names still: only the host's).
*Why:* the platform must not read game state; one button with the game's decision behind it is simpler than predicting what is possible.

**PD-36 – Absence: the platform states it, the game decides the effect.**
After the grace period (30 s) a spectator, or anyone in a room without a game, is removed from the room. A player of a game is first offered to the game for removal (reason `kicked`): in the game setup the game removes them and they leave the room; during play or on the end screen the game refuses, so they stay in the room as **away** and the game skips their turns and shows cards for them. A returning player continues normally. Until they return, the platform asks again after every grace period, so once the game is back in setup ("New game") the away player is removed; a failed game API call is retried the same way.
*Why:* keeps the former behaviour (PD-15) without the platform knowing the game's phase.

**PD-37 – An away host is replaced at any time.**
When the host becomes away (or leaves), the first present player becomes host, else the first present spectator – in any state of the room, not only on the end screen. The game is told (`host.changed`), so start, house rules and "New game" follow the new host.
*Why:* a room must never be stuck without someone able to start or change the game; the platform cannot tell which game phase needs a host.

**PD-38 – "Leave room" at any time.**
The room bar has "Leave room" in every state. The member is removed from the room for good and the browser forgets the session; a player of a running game stays in it as permanently away (turns skipped). The last member leaving deletes the room and closes the game session.
*Why:* the room bar is always visible, so leaving is always possible; the game's rule decides what a departure means mid-play.

## Room address, roles and room bar (batch 08)

**PD-39 – One room address: `/room/<code>`.**
A room always lives at `/room/<code>`, also with a game selected; it is the invite link and the game's `basePath`. `/games/<game>` (e.g. `/games/alibi`) is an entry point that creates a room with that game – at once with a remembered nickname, otherwise after a nickname form – and then opens `/room/<code>`. The old `/games/<game>/<code>` and the URL replacement on game changes are gone.
*Why:* one link to share and bookmark, no URL jumping when the host changes the game; a game can still be linked to directly (a "play Alibi" link) without exposing room codes.

**PD-40 – Everyone joins as a spectator; roles come from the game's choice.**
Every member enters a room as a spectator, also its creator; there is no role on the join request and no role toggle in the room bar. A member becomes a player by what the game offers (Alibi: clicking a free character; "Give up my seat" goes back), through the shell's `room:set_role`; the game may refuse (`GAME_FULL`, `GAME_ALREADY_STARTED`) and shows the reason. Watching is always allowed (`allowSpectators` and `SPECTATORS_DISABLED` are gone): a public room from the list, a private one through the link, also during a game.
*Why:* picking a character is the natural "I play" in a party game; a separate role choice before seeing the table was confusing and duplicated the game's own seat rules. Watching only ever shows the public state, so a setting to forbid it added little. Supersedes PD-33 and the spectating part of PD-30. *Where:* ADR-25.

**PD-41 – A collapsible room bar.**
The room bar collapses to one line (`#<code>`, game or "Choosing a game", player count); expanded it shows members, actions (copy link, change game, leave) and the settings (only Visibility). Collapsed by default with a game, expanded in the game picker.
*Why:* during a game the board needs the space; the room details are needed mostly while gathering people.
