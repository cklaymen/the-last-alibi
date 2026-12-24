import type { CommandResult } from "./errors.js";
import type {
  AccuseCommand,
  DisproveCommand,
  MoveCommand,
  PrivateGameState,
  PublicGameState,
  SuggestCommand,
} from "./game/index.js";
import type { ChooseCharacterRequest, RoomSummary } from "./rooms/index.js";
import type { UpdateSettingsRequest } from "./settings/index.js";

/**
 * Socket.IO event names (path `/games/alibi/socket.io`). Identity comes from the
 * platform-signed JWT in the handshake (`auth: { token }`); on connect the server
 * joins the socket to its session and immediately emits `room:state` and – if a
 * game exists – `game:state` + `game:private` (players only, never spectators).
 * Joining, leaving, kicking, roles and names are platform concerns (session API).
 * When a game ends the room stays FINISHED until the host sends `room:new_game`; the host may
 * end a running game early with `room:end_game` (back to the lobby, no result).
 */
export const ClientEvents = {
  chooseCharacter: "room:choose_character",
  start: "room:start",
  /** Host only, LOBBY only; partial settings. */
  updateSettings: "room:settings",
  /** Host only, FINISHED only; returns the room to the lobby. */
  newGame: "room:new_game",
  /** Host only, IN_PROGRESS only; ends the game early and returns the room to the lobby. */
  endGame: "room:end_game",
  roll: "turn:roll",
  move: "turn:move",
  passage: "turn:passage",
  suggest: "turn:suggest",
  disprove: "turn:disprove",
  accuse: "turn:accuse",
  endTurn: "turn:end",
} as const;

export const ServerEvents = {
  roomState: "room:state",
  gameState: "game:state",
  gamePrivate: "game:private",
} as const;

type Ack = (result: CommandResult) => void;

export interface ClientToServerEvents {
  "room:choose_character": (payload: ChooseCharacterRequest, ack: Ack) => void;
  "room:start": (payload: Record<string, never>, ack: Ack) => void;
  "room:settings": (payload: UpdateSettingsRequest, ack: Ack) => void;
  "room:new_game": (payload: Record<string, never>, ack: Ack) => void;
  "room:end_game": (payload: Record<string, never>, ack: Ack) => void;
  "turn:roll": (payload: Record<string, never>, ack: Ack) => void;
  "turn:move": (payload: MoveCommand, ack: Ack) => void;
  "turn:passage": (payload: Record<string, never>, ack: Ack) => void;
  "turn:suggest": (payload: SuggestCommand, ack: Ack) => void;
  "turn:disprove": (payload: DisproveCommand, ack: Ack) => void;
  "turn:accuse": (payload: AccuseCommand, ack: Ack) => void;
  "turn:end": (payload: Record<string, never>, ack: Ack) => void;
}

export interface ServerToClientEvents {
  "room:state": (room: RoomSummary) => void;
  "game:state": (state: PublicGameState) => void;
  "game:private": (state: PrivateGameState) => void;
}
