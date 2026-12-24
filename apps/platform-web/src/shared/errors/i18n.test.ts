import { describe, expect, it } from "vitest";
import { errorCodes } from "@party-games/platform-contracts";
import { errorMessages } from "./i18n.js";

describe("error texts", () => {
  it("translate every platform error code in EN and PL", () => {
    for (const code of errorCodes) {
      expect(errorMessages.en).toHaveProperty(code);
      expect(errorMessages.pl).toHaveProperty(code);
    }
  });
});
