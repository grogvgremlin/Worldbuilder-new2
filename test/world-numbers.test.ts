// Reading numbers from what's typed (clean-up, 12 Dec: one reader per need). A value's leading number
// ("12 miles"), with or without telling blank from not a number (positions.ts numberIn, numberOf); a number
// that may be a fraction ("1/256"), and a slice's size, above 0 (world-settings.ts readNumber, slices.ts).

import { describe, expect, it } from "vitest";
import { numberIn, numberOf } from "../src/world/positions";
import { readNumber } from "../src/world/world-settings";
import { readSlice } from "../src/world/slices";

describe("numbers as typed", () => {
  it("a value's leading number: blank is nothing; not a number is NaN, or nothing for numberOf", () => {
    expect([numberIn("12 miles"), numberIn("-2.5"), numberIn("  "), numberIn("mud")]).toEqual([12, -2.5, undefined, NaN]);
    expect([numberOf("12 miles"), numberOf("-2.5"), numberOf("  "), numberOf("mud"), numberOf(undefined)]).toEqual([12, -2.5, undefined, undefined, undefined]);
  });

  it("a fraction or a plain number; a slice is one above 0", () => {
    expect([readNumber("1/2"), readNumber(" 0.5 "), readNumber("2"), readNumber(""), readNumber("1/x"), readNumber("0")]).toEqual([0.5, 0.5, 2, undefined, undefined, 0]);
    expect([readSlice("1/256"), readSlice("0.5"), readSlice("2"), readSlice(undefined), readSlice("  "), readSlice("0"), readSlice("-1"), readSlice("1 / 4"), readSlice("abc")]).toEqual([1 / 256, 0.5, 2, undefined, undefined, undefined, undefined, 0.25, undefined]);
  });
});
