// Conditions in model formulas (owner, 15 Dec: "Also add conditions to the models - if/or/and >< etc.").
// Build log "15 Dec: the traveller's models, and models on features (agreed, not built)", point 6.
import { describe, expect, it } from "vitest";
import { formulaWords, hasConditions, namesIn, readBack, readFormula, workOut } from "../src/world/formula";
import { readLine } from "../src/world/model-lines";

const value = (text: string, values: Record<string, number> = {}) => {
  const read = readFormula(text);
  if (!read.formula) throw new Error(read.problem);
  return workOut(read.formula, values);
};

describe("conditions in formulas", () => {
  it("if(condition, then, else), else left off is 0", () => {
    expect(value("if(weariness > 8, 0, speed)", { weariness: 9, speed: 30 })).toBe(0);
    expect(value("if(weariness > 8, 0, speed)", { weariness: 2, speed: 30 })).toBe(30);
    expect(value("if(weariness > 8, 5)", { weariness: 2 })).toBe(0);
    expect(value("if(weariness > 8, 5)", { weariness: 9 })).toBe(5);
  });

  it("every comparison, ≠ and the other signs too", () => {
    const v = { a: 3 };
    expect([value("a < 4", v), value("a > 4", v), value("a <= 3", v), value("a >= 4", v), value("a = 3", v), value("a == 3", v), value("a != 3", v), value("a ≠ 2", v), value("a ≤ 3", v), value("a ≥ 3", v)]).toEqual([1, 0, 1, 0, 1, 1, 0, 1, 1, 1]);
  });

  it("a comparison on its own is 1 or 0: speed * (weariness < 5)", () => {
    expect(value("speed * (weariness < 5)", { speed: 30, weariness: 2 })).toBe(30);
    expect(value("speed * (weariness < 5)", { speed: 30, weariness: 7 })).toBe(0);
  });

  it("and, or, not: comparisons first, then not, then and, then or", () => {
    expect(value("a > 1 and b > 1", { a: 2, b: 2 })).toBe(1);
    expect(value("a > 1 and b > 1", { a: 2, b: 0 })).toBe(0);
    expect(value("a > 1 or b > 1", { a: 0, b: 2 })).toBe(1);
    expect(value("not a > 1", { a: 2 })).toBe(0);
    // or binds last: 1 or (0 and 0)
    expect(value("a = 1 or a = 2 and b = 3", { a: 1, b: 0 })).toBe(1);
    expect(value("(a = 1 or a = 2) and b = 3", { a: 1, b: 0 })).toBe(0);
    // sums before comparisons
    expect(value("a + 1 > 2", { a: 2 })).toBe(1);
  });

  it("conditions sit inside other functions and other conditions", () => {
    expect(value("max(1, if(t > 2, speed / 2, speed))", { t: 3, speed: 10 })).toBe(5);
    expect(value("if(a > 1, if(b > 1, 2, 3), 4)", { a: 2, b: 0 })).toBe(3);
  });

  it("a missing name makes the condition unknown (NaN), not true", () => {
    expect(value("if(w > 8, 0, 1)")).toBeNaN();
  });

  it("the names read leave out and, or, not and if", () => {
    expect(namesIn(readFormula("if(not w > 8 and t < 2, speed, 0)").formula!)).toEqual(["w", "t", "speed"]);
  });

  it("what's wrong is said", () => {
    expect(readFormula("if(w > 8)").problem).toMatch(/if takes a condition, a value if so and \(if you like\) one if not/);
    expect(readFormula("a > 1 > 2").problem).toMatch(/one comparison at a time/);
    expect(readFormula("a and").problem).toMatch(/ends too soon/);
  });

  it("read back in words on the cards", () => {
    expect(hasConditions("speed * 2")).toBe(false);
    expect(hasConditions("if(w > 8, 0, speed)")).toBe(true);
    expect(formulaWords("if(weariness > 8, 0, speed)")).toBe("0 if weariness is over 8, else speed");
    expect(formulaWords("if(weariness > 8, 5)")).toBe("5 if weariness is over 8, else 0");
    expect(formulaWords("speed * (weariness < 5)")).toBe("speed × (1 if weariness is under 5, else 0)");
    expect(formulaWords("if(a <= 1 and not b = 2 or c != 3, a, b)")).toBe("a if a is at most 1 and not (b is 2), or c isn't 3, else b");
    expect(formulaWords("if(a >= 1, 1)")).toBe("1 if a is at least 1, else 0");
  });

  it("in words with the values, on a leg", () => {
    expect(readBack("if(weariness > 8, 0, speed)", { weariness: 9, speed: 30 })).toBe("0 if weariness 9 is over 8, else speed 30");
    // without conditions, as before
    expect(readBack("speed * mud", { speed: 30, mud: 0.8 })).toBe("speed 30 × mud 0.8");
  });

  it("a formula line splits at its output's =, not at a comparison inside brackets", () => {
    expect(readLine("pace = if(w = 3, 1, 2)")).toEqual({ output: "pace", formula: "if(w = 3, 1, 2)" });
    expect(readLine("if(w = 3, 1, 2)")).toEqual({ formula: "if(w = 3, 1, 2)" });
    expect(readLine("pace = speed * (w <= 3)")).toEqual({ output: "pace", formula: "speed * (w <= 3)" });
  });
});
