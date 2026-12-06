// World: other names for templates, fields and features (owner, 6 Dec: "item aliases that work
// everywhere, e.g. one 'political area' card known variously as Country, Barony"; "fields and features
// should also take alias … as well as the current"). Quick add takes any of the names; an item made or
// changed by another name of a template shows that name for it.
import { describe, expect, it } from "vitest";
import type { Item, Thing } from "../src/items/items";
import { newFeature, newThingKind, newWorld, thingsIn } from "../src/world/world";
import { featuresOf } from "../src/world/features";
import { quickAdd } from "../src/world/quick";
import { kindNameFor } from "../src/world/kinds";

function setUp() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const W = "mine";
  const area = newThingKind(items, W, "Political area", { otherNames: ["Country", "Barony"], fields: [{ name: "population", otherNames: ["pop", "people"] }] });
  items = [...items, area];
  const walls = newFeature(items, W, "Walls", "feature", { otherNames: ["Ramparts"], fields: [{ name: "height" }] });
  items = [...items, walls];
  return { items, W, area, walls };
}
const thing = (items: Item[], W: string, name: string) => thingsIn(items, W).find((t) => t.name === name) as Thing;

describe("other names", () => {
  it("Quick add takes a template's other name, and the item shows it", () => {
    const { items: start, W, area } = setUp();
    const done = quickAdd(start, W, "@Drakenhof :Barony +Ramparts {people: 300}");
    expect(done.problems).toEqual([]);
    const d = thing(done.items, W, "Drakenhof");
    expect(d.kinds).toEqual([area.key]);
    expect(kindNameFor(done.items, d, area.key)).toBe("Barony");
    expect(d.fields).toEqual([{ of: area.key, field: "population", value: "300" }]);
    expect(featuresOf(done.items, d.key).map((f) => f.feature.name)).toEqual(["Walls"]);
  });

  it("by its own name, the template's name stays", () => {
    const { items: start, W, area } = setUp();
    const done = quickAdd(start, W, "@Sylvania :Political area");
    expect(kindNameFor(done.items, thing(done.items, W, "Sylvania"), area.key)).toBe("Political area");
  });
});
