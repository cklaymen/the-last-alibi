import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";

export const memberRoleSchema = z.enum(["player", "spectator"]);
export type MemberRole = z.infer<typeof memberRoleSchema>;

/** Claims of the platform-signed JWT a member uses against a game API (ADR-22). */
export const gameTokenClaimsSchema = z.object({
  sub: z.string(),
  nick: z.string(),
  role: memberRoleSchema,
  sessionId: z.string(),
  game: z.string(),
});
export type GameTokenClaims = z.infer<typeof gameTokenClaimsSchema>;

const ALG = "HS256";
const DEFAULT_TTL_SECONDS = 24 * 60 * 60;

const key = (secret: string) => new TextEncoder().encode(secret);

/** Signs a member token (HS256). `ttlSeconds` defaults to 24 h. */
export async function signGameToken(claims: GameTokenClaims, secret: string, ttlSeconds = DEFAULT_TTL_SECONDS): Promise<string> {
  const { sub, ...rest } = claims;
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT(rest)
    .setProtectedHeader({ alg: ALG })
    .setSubject(sub)
    .setIssuedAt(now)
    .setExpirationTime(now + ttlSeconds)
    .sign(key(secret));
}

/** Verifies signature, expiry and claim shape. Throws `Error("UNAUTHORIZED")` on any failure. */
export async function verifyGameToken(token: string, secret: string): Promise<GameTokenClaims> {
  try {
    const { payload } = await jwtVerify(token, key(secret), { algorithms: [ALG] });
    return gameTokenClaimsSchema.parse(payload);
  } catch {
    throw new Error("UNAUTHORIZED");
  }
}

/**
 * Fixed secret used by an API started with `ENABLE_TEST_API=1` and no `PLATFORM_SECRET`
 * (dev and tests only; a production API refuses to start without `PLATFORM_SECRET`).
 */
export const DEV_PLATFORM_SECRET = "dev-platform-secret";
