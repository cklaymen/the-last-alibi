import {
  kickPlayerSchema,
  renamePlayerSchema,
  selectGameSchema,
  setRoleSchema,
  updateRoomSettingsSchema,
  type ClientToServerEvents,
} from "@party-games/platform-contracts";
import { parseOrThrow } from "../../shared/validation.js";
import type { RoomsService } from "./rooms.service.js";

/** May return a callback to run after the ack (e.g. closing the caller's own sockets). */
type Command = (
  rooms: RoomsService,
  code: string,
  memberId: string,
  payload: unknown,
) => void | Promise<void> | Promise<() => void>;

/** Room socket commands (identity from the handshake, payload validated here). */
export const roomCommands: Record<keyof ClientToServerEvents, Command> = {
  "room:kick": (r, code, id, p) => r.kick(code, id, parseOrThrow(kickPlayerSchema, p).playerId),
  "room:rename": (r, code, id, p) => r.rename(code, id, parseOrThrow(renamePlayerSchema, p).name),
  "room:settings": (r, code, id, p) => r.updateSettings(code, id, parseOrThrow(updateRoomSettingsSchema, p)),
  "room:set_role": (r, code, id, p) => r.setRole(code, id, parseOrThrow(setRoleSchema, p).role),
  "room:select_game": (r, code, id, p) => r.selectGame(code, id, parseOrThrow(selectGameSchema, p).game),
  "room:change_game": (r, code, id) => r.changeGame(code, id),
  "room:leave": (r, code, id) => r.leave(code, id),
};
