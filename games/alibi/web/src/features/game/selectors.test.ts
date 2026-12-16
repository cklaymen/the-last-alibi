import { describe, expect, it } from "vitest";
import { attentionFor, isSpectator } from "./selectors.js";
import { testRoom } from "../../test/renderWithGame.js";
import { makeMe } from "./testFixtures.js";

describe("attentionFor", () => {
  it("is none when I have nothing to do", () => {
    expect(attentionFor(makeMe({ availableActions: [] }), false)).toBe("none");
    expect(attentionFor(makeMe({ availableActions: [] }), true)).toBe("none");
  });

  it("is action when I have something to do", () => {
    expect(attentionFor(makeMe({ availableActions: ["disprove"] }), false)).toBe("action");
  });

  it("is none for a spectator (no private state)", () => {
    expect(attentionFor(null, true)).toBe("none");
  });

  it("is urgent when I have something to do and the timer is running out", () => {
    expect(attentionFor(makeMe({ availableActions: ["roll"] }), true)).toBe("urgent");
  });
});

describe("isSpectator", () => {
  it("is true only for members on the spectator list", () => {
    const room = { ...testRoom, spectators: [{ id: "s1", name: "Zed", presence: "online" as const }] };
    expect(isSpectator(room, "s1")).toBe(true);
    expect(isSpectator(room, "p1")).toBe(false);
  });
});
