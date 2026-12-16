import type { CommandResult } from "./errors.js";
import type { PublicRoom } from "./public-rooms.js";
import type {
  GameToken,
  KickPlayerRequest,
  RenamePlayerRequest,
  RoomSummary,
  SelectGameRequest,
  SetRoleRequest,
  UpdateRoomSettingsRequest,
} from "./rooms.js";

/**
 * Room socket (path `/socket.io`, default namespace). Identity comes from the handshake
 * (`auth: { token }` = platform session token). On connect the server emits `room:state`
 * and – with a selected game – `game:token`.
 */
export const ClientEvents = {
  kick: "room:kick",
  rename: "room:rename",
  /** Host only; partial settings, any time. */
  updateSettings: "room:settings",
  /** Switches the caller between player and spectator (a game may refuse). */
  setRole: "room:set_role",
  /** Host only; only while no game is selected. */
  selectGame: "room:select_game",
  /** Host only; closes the game session, everyone returns to the game picker. */
  changeGame: "room:change_game",
  /** Leaves the room for good. */
  leave: "room:leave",
} as const;

export const ServerEvents = {
  roomState: "room:state",
  /** The member's game JWT; sent on connect, on game selection and when the role changes. */
  gameToken: "game:token",
  /** Sent to a kicked member's sockets right before they are disconnected. */
  kicked: "room:kicked",
  /** `/rooms` namespace (no token): full list of public rooms. */
  roomsList: "rooms:list",
} as const;

type Ack = (result: CommandResult) => void;
type Empty = Record<string, never>;

export interface ClientToServerEvents {
  "room:kick": (payload: KickPlayerRequest, ack: Ack) => void;
  "room:rename": (payload: RenamePlayerRequest, ack: Ack) => void;
  "room:settings": (payload: UpdateRoomSettingsRequest, ack: Ack) => void;
  "room:set_role": (payload: SetRoleRequest, ack: Ack) => void;
  "room:select_game": (payload: SelectGameRequest, ack: Ack) => void;
  "room:change_game": (payload: Empty, ack: Ack) => void;
  "room:leave": (payload: Empty, ack: Ack) => void;
}

export interface ServerToClientEvents {
  "room:state": (room: RoomSummary) => void;
  "game:token": (token: GameToken) => void;
  "room:kicked": () => void;
}

/** Events of the unauthenticated `/rooms` namespace (no client commands). */
export interface PublicRoomsServerEvents {
  "rooms:list": (rooms: PublicRoom[]) => void;
}
