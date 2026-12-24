import { timingSafeEqual } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { signGameToken, verifyGameToken, type GameTokenClaims } from "@party-games/game-sdk";
import { AppError } from "../../shared/app-error.js";

/** Id of this game in the platform catalog; tokens for other games are refused. */
export const GAME_ID = "alibi";

export const PLATFORM_SECRET = Symbol("PLATFORM_SECRET");

/** Extracts the token from an `Authorization: Bearer <token>` header. */
export function bearerToken(header: string | undefined): string | undefined {
  const match = /^Bearer\s+(.+)$/i.exec(header ?? "");
  return match?.[1]?.trim();
}

/** Trust (ADR-22): platform calls carry the shared secret, members carry a platform-signed JWT. */
@Injectable()
export class AuthService {
  public constructor(@Inject(PLATFORM_SECRET) private readonly secret: string) {}

  /** Platform → game HTTP call: `Authorization: Bearer <PLATFORM_SECRET>` (UNAUTHORIZED otherwise). */
  public assertPlatform(authorization: string | undefined): void {
    const given = Buffer.from(bearerToken(authorization) ?? "");
    const secret = Buffer.from(this.secret);
    // Constant-time: the secret is also the JWT signing key.
    if (given.length !== secret.length || !timingSafeEqual(given, secret)) throw new AppError("UNAUTHORIZED");
  }

  /** A member JWT of this game (UNAUTHORIZED on a bad signature, expiry or another game). */
  public async verifyMember(token: string | undefined): Promise<GameTokenClaims> {
    if (!token) throw new AppError("UNAUTHORIZED");
    const claims = await verifyGameToken(token, this.secret).catch(() => {
      throw new AppError("UNAUTHORIZED");
    });
    if (claims.game !== GAME_ID) throw new AppError("UNAUTHORIZED");
    return claims;
  }

  /** Test API only (the platform signs tokens in production). */
  public sign(claims: Omit<GameTokenClaims, "game">): Promise<string> {
    return signGameToken({ ...claims, game: GAME_ID }, this.secret);
  }
}
