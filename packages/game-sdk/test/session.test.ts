import { describe, expect, it } from "vitest";
import {
  addPlayerRequestSchema,
  createSessionRequestSchema,
  createTestSessionRequestSchema,
  removeReasonSchema,
  sessionEventSchema,
} from "../src/index.js";

describe("session schemas", () => {
  it("parses a create-session request", () => {
    expect(createSessionRequestSchema.parse({ sessionId: "ABCD", hostId: "p1" })).toEqual({ sessionId: "ABCD", hostId: "p1" });
    expect(createSessionRequestSchema.safeParse({ sessionId: "ABCD" }).success).toBe(false);
  });

  it("parses a player", () => {
    expect(addPlayerRequestSchema.safeParse({ id: "p1", nick: "Ann" }).success).toBe(true);
    expect(addPlayerRequestSchema.safeParse({ id: "p1" }).success).toBe(false);
  });

  it("accepts only known remove reasons", () => {
    expect(removeReasonSchema.options).toEqual(["left", "kicked", "spectate"]);
    expect(removeReasonSchema.safeParse("banned").success).toBe(false);
  });

  it("parses every session event", () => {
    const events = [
      { type: "player.presence", playerId: "p1", status: "away" },
      { type: "player.renamed", playerId: "p1", nick: "Bob" },
      { type: "host.changed", hostId: "p2" },
      { type: "session.closed" },
    ];
    for (const event of events) expect(sessionEventSchema.parse(event)).toEqual(event);
  });

  it("rejects unknown events and statuses", () => {
    expect(sessionEventSchema.safeParse({ type: "player.kicked", playerId: "p1" }).success).toBe(false);
    expect(sessionEventSchema.safeParse({ type: "player.presence", playerId: "p1", status: "gone" }).success).toBe(false);
  });

  it("parses a test-session request", () => {
    expect(createTestSessionRequestSchema.parse({ players: 3, spectators: 1 })).toEqual({ players: 3, spectators: 1 });
    expect(createTestSessionRequestSchema.safeParse({ players: -1, spectators: 0 }).success).toBe(false);
  });
});
