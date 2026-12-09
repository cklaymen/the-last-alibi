import { gameId, returnToLobby } from "@mystery-game/game";
import { defineCommand, emptyPayloadSchema } from "./command.js";

/** Host only, FINISHED only: back to the lobby of the same room (the game is kept for the replay). */
export const newGameHandler = defineCommand({
  event: "room:new_game",
  allowSpectator: true,
  schema: emptyPayloadSchema,
  execute: (game, playerId, _payload, deps) => returnToLobby(game, playerId, gameId(deps.newId())),
});
