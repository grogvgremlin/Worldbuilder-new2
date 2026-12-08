// "Known as" (owner, 8 Dec): the template name an item goes by (a Political area known as Barony),
// shown on the Diagram's boxes and in its List view.
import { describe, expect, it } from "vitest";
import type { Item, Thing } from "../src/items/items";
import { newThingKind, newWorld, thingsIn } from "../src/world/world";
import { quickAdd } from "../src/world/quick";
import { knownAs } from "../src/world/kinds";

const W = "mine";
function setUp() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const area = newThingKind(items, W, "Political area", { otherNames: ["Country", "Barony"] });
  items = [...items, area];
  items = quickAdd(items, W, "@Drakenhof :Barony").items;
  items = quickAdd(items, W, "@Sylvania :Political area").items;
  return { items, area };
}
const thing = (items: Item[], name: string) => thingsIn(items, W).find((t) => t.name === name) as Thing;

describe("known as", () => {
  it("the other template name an item was given; none when it goes by the template's own", () => {
    const { items } = setUp();
    expect(knownAs(items, thing(items, "Drakenhof"))).toEqual(["Barony"]);
    expect(knownAs(items, thing(items, "Sylvania"))).toEqual([]);
  });
});
