// World: identical items flagged (owner, 6 Dec: "two John Smiths with exactly the same values need some
// way to tell them apart"; answered: "tier three warning with a click that brings up all similar items").
// Tier three is the Information level (the outlined triangle): one flag per set, naming all of them.
import { describe, expect, it } from "vitest";
import type { Item, Thing } from "../src/items/items";
import { newThing, newWorld, thingKindsIn } from "../src/world/world";
import { flagsIn } from "../src/world/kinds";

function twoJohns(second: Partial<Thing> = {}) {
  let items: Item[] = newWorld([], "Mine", "starter");
  const W = "mine";
  const person = thingKindsIn(items, W)[0].key;
  const a = newThing(items, W, "John Smith", [person], { fields: [{ field: "age", value: "40" }] } as Partial<Thing>);
  items = [...items, a];
  const b = { ...newThing(items, W, "john smith ", [person], { fields: [{ field: "age", value: "40" }] } as Partial<Thing>), ...second };
  items = [...items, b];
  return { items, W, a, b };
}

describe("identical items", () => {
  it("are flagged once, as information, naming them all", () => {
    const { items, W, a, b } = twoJohns();
    const flags = flagsIn(items, W).filter((f) => f.similar);
    expect(flags).toHaveLength(1);
    expect(flags[0].level).toBe("info");
    expect(flags[0].similar).toEqual([a.key, b.key]);
    expect(flags[0].why).toContain("John Smith");
  });

  it("aren't flagged once any value differs", () => {
    const { items, W } = twoJohns({ fields: [{ field: "age", value: "41" }] } as Partial<Thing>);
    expect(flagsIn(items, W).filter((f) => f.similar)).toHaveLength(0);
  });
});
