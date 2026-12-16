import { setRoleSchema } from "@mystery-game/contracts";
import { setRole } from "@mystery-game/game";
import { defineCommand } from "./command.js";

export const setRoleHandler = defineCommand({
  event: "room:set_role",
  allowSpectator: true,
  schema: setRoleSchema,
  execute: (game, playerId, { role }) => setRole(game, playerId, role),
});
