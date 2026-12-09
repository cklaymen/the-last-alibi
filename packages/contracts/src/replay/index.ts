import { z } from "zod";
import { cardIdSchema, characterIdSchema, roomIdSchema, weaponIdSchema } from "../ids.js";
import {
  diceSchema,
  locationSchema,
  publicGameStateSchema,
  tripleSchema,
} from "../game/index.js";

/** Board state after one step of a finished game (frame 0 = start, frame n = after events[n - 1]). */
export const replayFrameSchema = z.object({
  pawns: z.array(z.object({ characterId: characterIdSchema, location: locationSchema })),
  weapons: z.array(z.object({ weaponId: weaponIdSchema, roomId: roomIdSchema })),
  eliminated: z.array(z.string()),
  /** Player whose turn it is after this step; null before `game_started`. */
  activePlayerId: z.string().nullable(),
  /** Dice rolled in the current turn so far; null until rolled. */
  lastRoll: diceSchema.nullable(),
  /** Card shown in this step (`card_shown` frames only). */
  shownCardId: cardIdSchema.nullable(),
  /** Per player id: cards they knew at this step. */
  known: z.record(z.string(), z.array(cardIdSchema)),
});

/**
 * `GET /rooms/:code/replay` (any member's token): the last finished game with
 * everything revealed. Only while the room is FINISHED or back in the lobby
 * before the next start (else REPLAY_NOT_AVAILABLE).
 */
export const replayResponseSchema = z.object({
  /** Public state of the finished game (status FINISHED, timer null). */
  game: publicGameStateSchema,
  hands: z.record(z.string(), z.array(cardIdSchema)),
  envelope: tripleSchema,
  roomCards: z.array(z.object({ roomId: roomIdSchema, cardId: cardIdSchema })),
  frames: z.array(replayFrameSchema),
});

export type ReplayFrame = z.infer<typeof replayFrameSchema>;
export type ReplayResponse = z.infer<typeof replayResponseSchema>;
