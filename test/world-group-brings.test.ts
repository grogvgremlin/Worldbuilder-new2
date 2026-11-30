// World: what a group membership brings, changed after it's made (owner, 30 Nov: "I dragged Stirland
// into a group … I didn't get the option to bring any of its trees in … be in the item card"); and
// which network a box is selected in, for its selected look (owner, 30 Nov).
import { describe, expect, it } from "vitest";
import type { Item, LinkKind, Thing } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn, newLink } from "../src/world/world";
import { addToGroup, effectiveMembers, setBrings, broughtNow } from "../src/world/groups";
import { firstTree, setParent } from "../src/world/places";
import { networkOfThing } from "../src/world/network";

const W = "mine";
function world() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const place = thingKindsIn(items, W)[0].key;
  const thing = (key: string, name: string): Thing => ({ key: `${W}.${key}`, kind: "thing", world: W, name, kinds: [place] } as Thing);
  const [stirland, town, valley] = [thing("stirland", "Stirland"), thing("wurtbad", "Wurtbad"), thing("valley", "Valley")];
  items = [...items, stirland, town, valley];
  const tree = firstTree(items, W)!;
  items = setParent(items, W, town.key, stirland.key, tree).items;
  const group = linkKindsIn(items, W).find((k) => k.hierarchy === "several parents")!;
  return { items, tree, group: group.key, stirland: stirland.key, town: town.key, valley: valley.key };
}

describe("what a membership brings, changed later", () => {
  it("alone at first; then with its contents in a tree; then alone again", () => {
    const w = world();
    let items = addToGroup(w.items, W, w.stirland, w.group, w.valley).items;
    expect(effectiveMembers(items, W, w.valley).map((m) => m.thing.key)).toEqual([w.stirland]);
    expect(broughtNow(items, W, w.stirland, w.group, w.valley)).toBeUndefined();
    items = setBrings(items, W, w.stirland, w.group, w.valley, { brings: "contents", trees: [w.tree] });
    expect(effectiveMembers(items, W, w.valley).map((m) => m.thing.key).sort()).toEqual([w.stirland, w.town].sort());
    expect(broughtNow(items, W, w.stirland, w.group, w.valley)).toEqual({ brings: "contents", trees: [w.tree] });
    items = setBrings(items, W, w.stirland, w.group, w.valley, undefined);
    expect(effectiveMembers(items, W, w.valley).map((m) => m.thing.key)).toEqual([w.stirland]);
  });
});

describe("the network a box is selected in", () => {
  it("the first shown network type it has a connector of, else the first shown", () => {
    const w = world();
    const kind = (key: string): LinkKind => ({ key: `${W}.link-kind.${key}`, kind: "link-kind", world: W, name: key, direction: "both ways", hierarchy: "none" });
    const [roads, rivers] = [kind("roads"), kind("rivers")];
    const items = [...w.items, roads, rivers, newLink([...w.items, roads, rivers], W, w.town, rivers.key, w.valley)];
    expect(networkOfThing(items, W, [roads.key, rivers.key], w.town)).toBe(rivers.key);
    expect(networkOfThing(items, W, [roads.key, rivers.key], w.stirland)).toBe(roads.key);
  });
});
