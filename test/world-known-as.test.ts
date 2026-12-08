// "Known as" (owner, 8 Dec): the template name an item goes by (a Political area known as Barony),
// shown on the Diagram's boxes and in its List view.
import { describe, expect, it } from "vitest";
import type { Item, Thing } from "../src/items/items";
import { newThingKind, newWorld, thingsIn } from "../src/world/world";
import { quickAdd } from "../src/world/quick";
import { knownAs } from "../src/world/kinds";
import { itemsShownAs, setShownAs } from "../src/world/shown-as";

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

// World → Bulk (owner, 8 Dec: "change all shows as Baron to shows as Baroness"; "all could be a selection").
describe("changing what items are shown as, in bulk", () => {
  it("all those shown as one name, or some of them, to another; the template's own name takes it off", () => {
    let { items, area } = setUp();
    items = quickAdd(items, W, "@Mousillon :Barony").items;
    expect(itemsShownAs(items, W, area.key, "Barony").map((t) => t.name)).toEqual(["Drakenhof", "Mousillon"]);
    const some = setShownAs(items, area.key, [thing(items, "Drakenhof").key], "Country");
    expect(knownAs(some, thing(some, "Drakenhof"))).toEqual(["Country"]);
    expect(knownAs(some, thing(some, "Mousillon"))).toEqual(["Barony"]);
    const all = setShownAs(items, area.key, itemsShownAs(items, W, area.key, "Barony").map((t) => t.key), "Political area");
    expect(itemsShownAs(all, W, area.key, "Political area").map((t) => t.name)).toEqual(["Drakenhof", "Mousillon", "Sylvania"]);
    expect(thing(all, "Drakenhof").kindNames).toBeUndefined();
  });
});
