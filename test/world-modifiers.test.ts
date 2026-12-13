// Modifiers on a feature's values (owner, 13 Dec: "replace → add → multiply → limits"; the value box reads
// +n, -n, *n or xn, /n, ^n, fix(n), min(n), max(n); a plain number does what World → Settings says).
import { describe, expect, it } from "vitest";
import type { Item, Link } from "../src/items/items";
import { applyModifiers, isChange, readModifier, type Modifier } from "../src/world/modifiers";
import { linkKindsIn, newFeature, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { activateFeature, setFeatureValue } from "../src/world/features";
import { characteristicsOf, partsWords } from "../src/world/journey-inputs";
import { setWorldSettings } from "../src/world/world-settings";

const mod = (text: string, from = "f"): Modifier => ({ ...readModifier(text)!, text, from });

describe("reading a modifier", () => {
  it("reads each form", () => {
    expect(readModifier("+2")).toEqual({ op: "add", n: 2 });
    expect(readModifier("-1.5")).toEqual({ op: "add", n: -1.5 });
    expect(readModifier("*0.5")).toEqual({ op: "multiply", n: 0.5 });
    expect(readModifier("x2")).toEqual({ op: "multiply", n: 2 });
    expect(readModifier("×3")).toEqual({ op: "multiply", n: 3 });
    expect(readModifier("/4")).toEqual({ op: "multiply", n: 0.25 });
    expect(readModifier("^2")).toEqual({ op: "power", n: 2 });
    expect(readModifier("fix(3)")).toEqual({ op: "replace", n: 3 });
    expect(readModifier("min( 10 )")).toEqual({ op: "min", n: 10 });
    expect(readModifier("MAX(1/2)")).toEqual({ op: "max", n: 0.5 });
  });

  it("a plain number takes the world's default; a word isn't one", () => {
    expect(readModifier("12 miles")).toEqual({ op: "add", n: 12 });
    expect(readModifier("1/2")).toEqual({ op: "add", n: 0.5 });
    expect(readModifier("4", "replace")).toEqual({ op: "replace", n: 4 });
    expect(readModifier("paved")).toBeUndefined();
    expect(readModifier("x-ray")).toBeUndefined();
    expect(readModifier("/0")).toBeUndefined();
    expect(isChange("+2")).toBe(true);
    expect(isChange("2")).toBe(false);
  });
});

describe("the fixed order", () => {
  it("replace → add → multiply → limits, whatever order they come in", () => {
    const mods = [mod("*2"), mod("min(30)"), mod("+3"), mod("fix(10)"), mod("+2")];
    expect(applyModifiers(4, mods).value).toBe(30); // (10 + 5) × 2 = 30, at most 30
    expect(applyModifiers(4, mods).applied.map((m) => m.op)).toEqual(["replace", "add", "add", "multiply", "min"]);
  });

  it("the nearest replace wins; the tightest limit wins; at most beats at least", () => {
    expect(applyModifiers(1, [mod("fix(5)", "near"), mod("fix(9)", "far")]).value).toBe(5);
    expect(applyModifiers(50, [mod("min(30)"), mod("min(20)")]).value).toBe(20);
    expect(applyModifiers(1, [mod("max(3)"), mod("max(6)")]).value).toBe(6);
    expect(applyModifiers(1, [mod("max(10)"), mod("min(5)")]).value).toBe(5);
  });

  it("powers after multiplying; nothing to start from", () => {
    expect(applyModifiers(3, [mod("^2"), mod("*2")]).value).toBe(36);
    expect(applyModifiers(undefined, [mod("+2")]).value).toBe(2);
    expect(applyModifiers(undefined, [mod("*2")]).value).toBeUndefined();
  });
});

describe("features on a connector", () => {
  const W = "mine";
  function road() {
    const start = newWorld([], "Mine", "starter");
    const place = thingKindsIn(start, W)[0].key;
    let items: Item[] = [...start, ...["a", "b"].map((n) => ({ key: `${W}.thing.${n}`, kind: "thing" as const, world: W, name: n, kinds: [place], fields: [] }))];
    const kind = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
    const made = join(items, W, `${W}.thing.a`, kind, `${W}.thing.b`);
    items = setLinkValue(made.items, made.link!, "speed", "8");
    const link = made.link!;
    const add = (name: string, value: string) => {
      const f = newFeature(items, W, name, "feature", { on: ["connectors"], fields: [{ name: "speed" }] });
      items = activateFeature([...items, f], link, f.key).items;
      items = setFeatureValue(items, link, f.key, "speed", value);
    };
    const chars = () => characteristicsOf(items, items.find((i) => i.key === link) as Link, "from to");
    return { add, chars, get items() { return items; }, set items(v) { items = v; } };
  }

  it("changes the connector's number in the fixed order, and says how", () => {
    const r = road();
    r.add("Mud", "*0.5");
    r.add("Rest house", "2");
    const speed = r.chars().find((c) => c.name === "speed")!;
    expect(speed.number).toBe(5); // (8 + 2) × 0.5
    expect(partsWords(speed)).toBe("8 (the connector) + 2 (Rest house) × 0.5 (Mud)");
  });

  it("a plain number sets it where World → Settings says so", () => {
    const r = road();
    r.add("Paved", "12");
    r.items = setWorldSettings(r.items, "mine", { plainNumber: "replace" });
    expect(r.chars().find((c) => c.name === "speed")!.number).toBe(12);
  });
});
