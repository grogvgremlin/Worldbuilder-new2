// World: an inherited field hidden where it doesn't apply (owner, 6 Dec: "inherited things should be able
// to drop or hide fields that don't apply"; "fields and features are needed"). Hidden, not removed:
// a flavour or an item lists `of|field` in fieldsHidden; Show here takes it back.
import { describe, expect, it } from "vitest";
import type { Item, Thing } from "../src/items/items";
import { newThing, newThingKind, newWorld, thingKindsIn } from "../src/world/world";
import { fieldsOffered } from "../src/world/kinds";

function setUp() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const W = "mine";
  const place = { ...thingKindsIn(items, W)[0], fields: [{ name: "population" }, { name: "terrain" }] };
  items = items.map((i) => (i.key === place.key ? place : i));
  const ruin = newThingKind(items, W, "Ruin", { flavourOf: place.key, fields: [{ name: "age" }], fieldsHidden: [`${place.key}|population`] });
  items = [...items, ruin];
  return { items, W, place, ruin };
}
const shown = (rows: ReturnType<typeof fieldsOffered>) => rows.filter((r) => !r.hidden).map((r) => r.field.name);

describe("hiding an inherited field", () => {
  it("a flavour hides its parent's field; the parent keeps it", () => {
    const { items, W, place, ruin } = setUp();
    expect(shown(fieldsOffered(items, W, ruin.key))).toEqual(["terrain", "age"]);
    expect(fieldsOffered(items, W, ruin.key).find((r) => r.field.name === "population")?.hidden).toBe(true);
    expect(shown(fieldsOffered(items, W, place.key))).toEqual(["population", "terrain"]);
  });

  it("an item hides one more for itself", () => {
    const { items, W, place, ruin } = setUp();
    const tower = { ...newThing(items, W, "Old tower", [ruin.key]), fieldsHidden: [`${place.key}|terrain`] } as Thing;
    expect(shown(fieldsOffered([...items, tower], W, ruin.key, tower))).toEqual(["age"]);
  });
});
