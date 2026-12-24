import { z } from "zod";

/** Platform → game API (`Authorization: Bearer <PLATFORM_SECRET>`), ADR-22. */
export const sessionPlayerSchema = z.object({ id: z.string(), nick: z.string() });
export type SessionPlayer = z.infer<typeof sessionPlayerSchema>;

/** `POST /sessions` → 201 (idempotent for the same sessionId). */
export const createSessionRequestSchema = z.object({ sessionId: z.string(), hostId: z.string() });
export type CreateSessionRequest = z.infer<typeof createSessionRequestSchema>;

/** `POST /sessions/:id/players` → 200 | 409 `{ code: GameRefusalCode }`. */
export const addPlayerRequestSchema = sessionPlayerSchema;
export type AddPlayerRequest = z.infer<typeof addPlayerRequestSchema>;

/**
 * `DELETE /sessions/:id/players/:playerId?reason=` → 200 | 409 `{ code: "GAME_ALREADY_STARTED" }`.
 * Setup phase: removed for any reason; during play: "left" = permanently away, others are refused.
 */
export const removeReasonSchema = z.enum(["left", "kicked", "spectate"]);
export type RemoveReason = z.infer<typeof removeReasonSchema>;

/** `POST /sessions/:id/events` → 200 (ignored for an unknown/closed session). */
export const sessionEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("player.presence"), playerId: z.string(), status: z.enum(["online", "offline", "away"]) }),
  z.object({ type: z.literal("player.renamed"), playerId: z.string(), nick: z.string() }),
  z.object({ type: z.literal("host.changed"), hostId: z.string() }),
  z.object({ type: z.literal("session.closed") }),
]);
export type SessionEvent = z.infer<typeof sessionEventSchema>;

export const gameRefusalCodes = ["GAME_FULL", "GAME_ALREADY_STARTED"] as const;
export type GameRefusalCode = (typeof gameRefusalCodes)[number];
