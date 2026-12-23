import { endGame, gameId } from "@mystery-game/game";
import { defineCommand, emptyPayloadSchema } from "./command.js";

/** Host only, IN_PROGRESS only: ends the running game and returns to the lobby of the same room. */
export const endGameHandler = defineCommand({
  event: "room:end_game",
  allowSpectator: true,
  schema: emptyPayloadSchema,
  execute: (game, playerId, _payload, deps) => endGame(game, playerId, gameId(deps.newId())),
});
