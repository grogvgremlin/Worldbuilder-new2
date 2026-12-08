// Dragging an item into a second tree can take the rest of its branch (owner, 8 Dec: "when dragging an
// item into a second tree in diagrams can I have the option to take the rest of the branch with").
import { describe, expect, it } from "vitest";
import type { Item, LinkKind, Thing } from "../src/items/items";
import { newWorld, thingKindsIn } from "../src/world/world";
import { boxesThatMove } from "../src/world/diagram";
import { stepsAround, treesViewKey, viewOrder } from "../src/world/views";
import { firstTree, holdersOf, isInScope, parentOf, removeBranchFromScope, setParent, setParentWithBranch } from "../src/world/places";
import { cloneLinkKind } from "../src/world/kinds";

const W = "mine";
function world() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const place = thingKindsIn(items, W)[0].key;
  const thing = (k: string): Thing => ({ key: `${W}.${k}`, kind: "thing", world: W, name: k, kinds: [place], fields: [] });
  const other: LinkKind = { key: `${W}.link-kind.other`, kind: "link-kind", world: W, name: "other", direction: "one-way", hierarchy: "one parent", inScope: [] };
  items = [...items, ...["empire", "averland", "averheim", "heideck", "inn", "kingdom", "elsewhere"].map(thing), other];
  const tree = firstTree(items, W)!;
  const key = (k: string) => `${W}.${k}`;
  for (const [c, p] of [["averland", "empire"], ["averheim", "averland"], ["heideck", "averland"], ["inn", "averheim"]]) items = setParent(items, W, key(c), key(p), tree).items;
  items = setParent(items, W, key("elsewhere"), key("kingdom"), other.key).items;
  return { items, tree, other: other.key, key };
}

describe("into another tree with its branch", () => {
  it("the item goes in, and what it holds in its own tree follows, in the same shape", () => {
    const w = world();
    const out = setParentWithBranch(w.items, W, w.key("averland"), w.key("kingdom"), w.tree, w.other);
    expect(out.problem).toBeUndefined();
    expect(parentOf(out.items, W, w.key("averland"), w.other)).toBe(w.key("kingdom"));
    expect(parentOf(out.items, W, w.key("averheim"), w.other)).toBe(w.key("averland"));
    expect(parentOf(out.items, W, w.key("heideck"), w.other)).toBe(w.key("averland"));
    expect(parentOf(out.items, W, w.key("inn"), w.other)).toBe(w.key("averheim"));
    // The first tree is untouched.
    expect(parentOf(out.items, W, w.key("averland"), w.tree)).toBe(w.key("empire"));
  });

  it("what's in the other tree already stays where it is there, and is named", () => {
    const w = world();
    const items = setParent(w.items, W, w.key("heideck"), w.key("elsewhere"), w.other).items;
    const out = setParentWithBranch(items, W, w.key("averland"), w.key("kingdom"), w.tree, w.other);
    expect(parentOf(out.items, W, w.key("heideck"), w.other)).toBe(w.key("elsewhere"));
    expect(out.left).toEqual([w.key("heideck")]);
    expect(parentOf(out.items, W, w.key("inn"), w.other)).toBe(w.key("averheim"));
  });

  it("refused as setParent refuses: nothing changes", () => {
    const w = world();
    const out = setParentWithBranch(w.items, W, w.key("averland"), w.key("averland"), w.tree, w.other);
    expect(out.problem).toMatch(/inside itself/);
    expect(out.items).toBe(w.items);
  });
});

// A flag's highlight running up the tree (owner, 8 Dec): what holds a flagged item, at every level.
describe("what holds an item, up the tree", () => {
  it("every container above, in that tree only, not the item itself", () => {
    const w = world();
    expect([...holdersOf(w.items, W, [w.key("inn")], w.tree)].sort()).toEqual([w.key("averheim"), w.key("averland"), w.key("empire")]);
    expect([...holdersOf(w.items, W, [w.key("inn")], w.other)]).toEqual([]);
    expect([...holdersOf(w.items, W, [w.key("inn"), w.key("heideck")], w.tree)].sort()).toEqual([w.key("averheim"), w.key("averland"), w.key("empire")]);
  });
});

// Branch follows with several trees shown (owner, 8 Dec: "Branch follows ticked with two branches on
// screen and branches aren't following"): the boxes are "tree::item", and their branch is in that tree.
describe("branch follows, several trees", () => {
  it("a box's branch in its own tree moves with it", () => {
    const w = world();
    const view = treesViewKey([w.tree, w.other]);
    expect(boxesThatMove(w.items, W, view, `${w.tree}::${w.key("averland")}`, true).sort()).toEqual([`${w.tree}::${w.key("averheim")}`, `${w.tree}::${w.key("averland")}`, `${w.tree}::${w.key("heideck")}`, `${w.tree}::${w.key("inn")}`]);
    expect(boxesThatMove(w.items, W, view, `${w.tree}::${w.key("averland")}`, false)).toEqual([`${w.tree}::${w.key("averland")}`]);
  });
});

// Out of scope with the branch (owner, 8 Dec).
describe("out of scope with everything under it", () => {
  it("the item and its branch leave the tree; the rest stays; other trees untouched", () => {
    const w = world();
    let items = setParent(w.items, W, w.key("averland"), w.key("kingdom"), w.other).items;
    items = removeBranchFromScope(items, W, w.key("averland"), w.tree);
    for (const k of ["averland", "averheim", "heideck", "inn"]) expect(isInScope(items, W, w.key(k), w.tree)).toBe(false);
    expect(isInScope(items, W, w.key("empire"), w.tree)).toBe(true);
    expect(parentOf(items, W, w.key("averland"), w.other)).toBe(w.key("kingdom"));
  });
  it("in a derived tree too", () => {
    const w = world();
    const copy = cloneLinkKind(w.items, W, w.tree, "derived", "none", true);
    const items = removeBranchFromScope(copy.items, W, w.key("averland"), copy.key);
    for (const k of ["averland", "averheim", "heideck", "inn"]) expect(isInScope(items, W, w.key(k), copy.key)).toBe(false);
    expect(isInScope(items, W, w.key("empire"), copy.key)).toBe(true);
    expect(isInScope(items, W, w.key("inn"), w.tree)).toBe(true);
  });
});

// Previous / Next on an item's card (owner, 8 Dec: "a 'next item' … which cycles through the view").
describe("stepping through a view", () => {
  it("a tree top down, contents after their container, by name; round the ends", () => {
    const w = world();
    const order = viewOrder(w.items, W, { type: "tree", trees: [w.tree], networks: [], groups: [] });
    expect(order).toEqual(["empire", "averland", "averheim", "inn", "heideck"].map(w.key));
    expect(stepsAround(order, w.key("heideck"))).toEqual({ before: w.key("inn"), after: w.key("empire"), at: 4 });
    expect(stepsAround(order, w.key("kingdom")).after).toBeUndefined();
  });
  it("several trees: each in turn, an item once", () => {
    const w = world();
    const items = setParent(w.items, W, w.key("averland"), w.key("kingdom"), w.other).items;
    const order = viewOrder(items, W, { type: "tree", trees: [w.tree, w.other], networks: [], groups: [] });
    expect(order).toEqual(["empire", "averland", "averheim", "inn", "heideck", "kingdom", "elsewhere"].map(w.key));
  });
});
