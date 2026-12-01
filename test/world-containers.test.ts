// An item's container (owner, 30 Nov): one of none, tree, group or link container; a tree container in
// several trees; a group by one kind; changed on its card, taking out what no longer fits.
import { describe, expect, it } from "vitest";
import type { Item, LinkKind, Thing } from "../src/items/items";
import { newWorld, thingKindsIn, linkKindsIn } from "../src/world/world";
import { containerOf, heldUnder, holdsAs, setContainer } from "../src/world/containers";
import { addToGroup } from "../src/world/groups";
import { firstTree, isInScope, parentOf, setParent } from "../src/world/places";
import { misfitLinks } from "../src/world/kinds";

const W = "mine";
function world() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const place = thingKindsIn(items, W)[0].key;
  const thing = (k: string): Thing => ({ key: `${W}.${k}`, kind: "thing", world: W, name: k, kinds: [place], fields: [] });
  const terrain: LinkKind = { key: `${W}.link-kind.terrain`, kind: "link-kind", world: W, name: "in terrain", direction: "one-way", hierarchy: "one parent", inScope: [] };
  items = [...items, thing("averland"), thing("nuln"), thing("hills"), thing("valley"), terrain];
  const tree = firstTree(items, W)!;
  const group = linkKindsIn(items, W).find((k) => k.hierarchy === "several parents")!.key;
  return { items, tree, terrain: terrain.key, group, key: (k: string) => `${W}.${k}` };
}

describe("an item's container", () => {
  it("is none until something goes in it; then it's that sort, and stays so when emptied", () => {
    const w = world();
    expect(containerOf(w.items, W, w.key("averland"))).toEqual({ type: "none", kinds: [] });
    const inside = setParent(w.items, W, w.key("nuln"), w.key("averland"), w.tree).items;
    expect(containerOf(inside, W, w.key("averland"))).toEqual({ type: "tree", kinds: [w.tree] });
    const out = setParent(inside, W, w.key("nuln"), null, w.tree).items;
    expect(containerOf(out, W, w.key("averland"))).toEqual({ type: "tree", kinds: [w.tree] }); // kept
  });

  it("a tree container holds in several trees; it can't also be a group", () => {
    const w = world();
    let items = setParent(w.items, W, w.key("nuln"), w.key("averland"), w.tree).items;
    items = setParent(items, W, w.key("hills"), w.key("averland"), w.terrain).items;
    expect(containerOf(items, W, w.key("averland")).kinds).toEqual([w.tree, w.terrain]);
    expect(addToGroup(items, W, w.key("valley"), w.group, w.key("averland")).problem).toMatch(/averland is a tree container, not a group one/);
  });

  it("an item already holding by two sorts (from before) is flagged, nothing removed", () => {
    const w = world();
    const items = setParent(w.items, W, w.key("nuln"), w.key("averland"), w.tree).items;
    const sneaked: Item = { key: `${W}.link.x`, kind: "link", world: W, name: "", from: w.key("valley"), linkKind: w.group, to: w.key("averland") };
    expect(misfitLinks([...items, sneaked], W).map((m) => m.why)).toEqual(["averland is a tree container, not a group one"]);
  });

  it("changed on its card: what no longer fits comes out (children to the top of their tree)", () => {
    const w = world();
    const items = setParent(w.items, W, w.key("nuln"), w.key("averland"), w.tree).items;
    expect(heldUnder(items, W, w.key("averland")).map((h) => h.links.length)).toEqual([1]);
    const changed = setContainer(items, W, w.key("averland"), { type: "group", kinds: [w.group] });
    expect(parentOf(changed, W, w.key("nuln"), w.tree)).toBeNull();
    expect(isInScope(changed, W, w.key("nuln"), w.tree)).toBe(true);
    expect(containerOf(changed, W, w.key("averland"))).toEqual({ type: "group", kinds: [w.group] });
    expect(addToGroup(changed, W, w.key("nuln"), w.group, w.key("averland")).problem).toBeUndefined();
  });

  it("an empty group made on its card is a group of its kind", () => {
    const w = world();
    const made = setContainer(w.items, W, w.key("valley"), { type: "group", kinds: [w.group] });
    expect(containerOf(made, W, w.key("valley"))).toEqual({ type: "group", kinds: [w.group] });
    expect(holdsAs(made, W, w.key("valley"), w.tree).problem).toMatch(/is a group container/);
  });
});

describe("a group saved onto a new template (owner, 1 Dec)", () => {
  it("its members move to the new group kind; it holds by that kind", async () => {
    const { regroup, membersOf } = await import("../src/world/groups");
    const { cloneLinkKind } = await import("../src/world/kinds");
    const w = world();
    const grouped = addToGroup(w.items, W, w.key("nuln"), w.group, w.key("valley")).items;
    const copy = cloneLinkKind(grouped, W, w.group, "in area (valley)");
    const moved = regroup(copy.items, W, w.key("valley"), copy.key!);
    expect(membersOf(moved, W, w.key("valley")).map((m) => [m.thing.name, m.linkKind.key])).toEqual([["nuln", copy.key]]);
    expect(containerOf(moved, W, w.key("valley"))).toEqual({ type: "group", kinds: [copy.key] });
  });
});
