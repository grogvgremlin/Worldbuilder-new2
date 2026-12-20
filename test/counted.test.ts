// A count and its noun (src/app/words.ts; clean-up, 20 Dec: written out by hand on many World cards).
import { describe, expect, it } from "vitest";
import { counted } from "../src/app/words";

describe("counted", () => {
  it("one, or many with an s, or the many given", () => {
    expect(counted(1, "preset")).toBe("1 preset");
    expect(counted(0, "preset")).toBe("0 presets");
    expect(counted(3, "network type")).toBe("3 network types");
    expect(counted(1, "item has", "items have")).toBe("1 item has");
    expect(counted(2, "item has", "items have")).toBe("2 items have");
  });
});
