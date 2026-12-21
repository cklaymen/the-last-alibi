import { z } from "zod";
import { memberRoleSchema } from "./token.js";

/**
 * Game test API used by the dev host (ADR-24), only with `ENABLE_TEST_API=1`:
 * `POST /testing/sessions` creates a session and returns a token for each member;
 * `POST /testing/sessions/:id/role` changes a member's role (what the platform does on
 * `role.requested`) and returns their new token, or 409 `{ code }` when the game refuses.
 */
export const createTestSessionRequestSchema = z.object({
  players: z.number().int().min(0),
  spectators: z.number().int().min(0),
});
export type CreateTestSessionRequest = z.infer<typeof createTestSessionRequestSchema>;

export const createTestSessionResponseSchema = z.object({
  sessionId: z.string(),
  tokens: z.array(z.object({ id: z.string(), nick: z.string(), role: memberRoleSchema, token: z.string() })),
});
export type CreateTestSessionResponse = z.infer<typeof createTestSessionResponseSchema>;

export const setTestRoleRequestSchema = z.object({ token: z.string(), role: memberRoleSchema });
export type SetTestRoleRequest = z.infer<typeof setTestRoleRequestSchema>;
export const setTestRoleResponseSchema = z.object({ token: z.string() });
export type SetTestRoleResponse = z.infer<typeof setTestRoleResponseSchema>;
