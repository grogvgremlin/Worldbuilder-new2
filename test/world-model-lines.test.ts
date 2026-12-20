// A model's formula as one line, its output first (owner, 12 Dec: "the output variable should be named at
// the start of the line and parsed via an ="), and the names to hand (owner, 12 Dec: "possible inputs
// being inputs and output variables that are used in other models"). src/world/model-lines.ts.
import { describe, expect, it } from "vitest";
import type { Item } from "../src/items/items";
import { newWorld } from "../src/world/world";
import { addReadyMadeModels, modelsIn, newModel } from "../src/world/models";
import { nameAt, namesToHand, readLine, writeLine } from "../src/world/model-lines";
import { outputOf } from "../src/world/journey-models";

const W = "mine";

describe("a model's formula line", () => {
  it("reads the output before the first plain =", () => {
    expect(readLine("pace = speed * mud")).toEqual({ output: "pace", formula: "speed * mud" });
    expect(readLine("speed * 2")).toEqual({ formula: "speed * 2" });
    expect(readLine("= speed")).toEqual({ formula: "speed" });
    expect(readLine("fast = max(a, b >= c)").formula).toBe("max(a, b >= c)");
    expect(readLine("two words = 3").problem).toMatch(/one word/);
  });

  it("writes it back with the output it gives (speed, wait, or the carried name)", () => {
    const m = newModel([], W, "Pace", { rate: "speed * mud" });
    expect(writeLine(m)).toBe("speed = speed * mud");
    expect(writeLine({ ...m, output: "pace" })).toBe("pace = speed * mud");
    expect(outputOf({ ...m, measure: "wait" })).toBe("wait");
    expect(outputOf({ ...m, measure: "carried", carries: "weariness" })).toBe("weariness");
  });

  it("finds the name being typed at the cursor", () => {
    expect(nameAt("max(low", 7)).toEqual({ from: 4, to: 7, typed: "low" });
    // In the middle of a name: picking one replaces all of it (owner, 12 Dec: "speedspeed").
    expect(nameAt("max(speed, 2)", 6)).toEqual({ from: 4, to: 9, typed: "sp" });
    expect(nameAt("max(", 4)).toBeUndefined();
  });
});

describe("names to hand", () => {
  it("gives its inputs, the built-ins, the running totals, others' inputs and what others give", () => {
    const items: Item[] = addReadyMadeModels(newWorld([], "Mine", "blank"), W);
    const slowed = modelsIn(items, W).find((m) => m.name === "Speed, slowed by weariness")!;
    const names = namesToHand(items, W, slowed);
    const group = (g: string) => names.filter((n) => n.group === g).map((n) => n.name);
    expect(group("Its inputs")).toEqual(["base_speed", "slowing", "lowest"]);
    expect(group("Built in")).toEqual(["t", "length", "traveller", "transport", "here"]); // what something is (20 Dec)
    expect(group("Running totals")).toEqual(["weariness"]);
    expect(group("Other models' inputs")).toContain("tiring");
    expect(names.filter((n) => n.name === "base_speed")).toHaveLength(1); // each name once
  });
});
