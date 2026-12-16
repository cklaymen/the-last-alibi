import { describe, expect, it } from "vitest";
import { signGameToken, verifyGameToken, type GameTokenClaims } from "../src/index.js";

const claims: GameTokenClaims = { sub: "p1", nick: "Ann", role: "player", sessionId: "ABCD", game: "alibi" };
const secret = "test-secret";

describe("game token", () => {
  it("round-trips the claims", async () => {
    const token = await signGameToken(claims, secret);
    await expect(verifyGameToken(token, secret)).resolves.toEqual(claims);
  });

  it("rejects a token signed with another secret", async () => {
    const token = await signGameToken(claims, "other-secret");
    await expect(verifyGameToken(token, secret)).rejects.toThrow("UNAUTHORIZED");
  });

  it("rejects an expired token", async () => {
    const token = await signGameToken(claims, secret, -60);
    await expect(verifyGameToken(token, secret)).rejects.toThrow("UNAUTHORIZED");
  });

  it("rejects garbage", async () => {
    await expect(verifyGameToken("not-a-jwt", secret)).rejects.toThrow("UNAUTHORIZED");
  });

  it("rejects a token with an invalid role", async () => {
    const token = await signGameToken({ ...claims, role: "admin" as never }, secret);
    await expect(verifyGameToken(token, secret)).rejects.toThrow("UNAUTHORIZED");
  });
});
