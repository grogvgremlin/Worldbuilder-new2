// World: an item renamed, or given other templates, in place on the Diagram (owner's parked list: "rename
// and change kind in place"). Core: changeThing (src/world/world.ts).
import { describe, expect, it } from "vitest";
import type { Item, Thing } from "../src/items/items";
import { changeThing, newThingKind, newWorld, thingKindsIn } from "../src/world/world";
import { parentOf } from "../src/world/places";

const W = "averland-borders";
const sample = () => newWorld([], "Averland borders", "sample");
const thing = (items: Item[], name: string) => items.find((i) => i.kind === "thing" && i.name === name) as Thing;

describe("changing an item in place", () => {
  it("a new name keeps its key, so it stays where it was", () => {
    const items = sample();
    const heideck = thing(items, "Heideck");
    const parent = parentOf(items, W, heideck.key);
    const done = changeThing(items, heideck.key, { name: "  Heideck Castle " });
    expect(done.problem).toBeUndefined();
    const after = done.items.find((i) => i.key === heideck.key) as Thing;
    expect(after.name).toBe("Heideck Castle");
    expect(parentOf(done.items, W, heideck.key)).toBe(parent);
    expect(done.items.length).toBe(items.length);
  });

  it("a blank name, or no template left, changes nothing and says why", () => {
    const items = sample();
    const heideck = thing(items, "Heideck");
    expect(changeThing(items, heideck.key, { name: " " })).toMatchObject({ items, problem: "An item needs a name." });
    expect(changeThing(items, heideck.key, { kinds: [] }).problem).toMatch(/item template/);
    expect(changeThing(items, heideck.key, { kinds: ["not-a-template"] }).problem).toMatch(/item template/);
    expect(changeThing(items, "nobody", { name: "x" }).problem).toMatch(/isn't in the world/);
  });

  it("other templates: the world's own only; a name it was shown by goes with its template", () => {
    const base = sample();
    const items = [...base, newThingKind(base, W, "Castle")];
    const heideck = thing(items, "Heideck");
    const others = thingKindsIn(items, W).map((k) => k.key).filter((k) => !heideck.kinds.includes(k));
    expect(others.length).toBeGreaterThan(0);
    const shownAs = items.map((i) => (i.key === heideck.key ? { ...heideck, kindNames: [{ kind: heideck.kinds[0], name: "Burg" }] } : i));
    const done = changeThing(shownAs, heideck.key, { kinds: [others[0], others[0], "not-a-template"] });
    const after = done.items.find((i) => i.key === heideck.key) as Thing;
    expect(after.kinds).toEqual([others[0]]);
    expect(after.kindNames).toBeUndefined();
    expect(after.name).toBe("Heideck");
  });
});
