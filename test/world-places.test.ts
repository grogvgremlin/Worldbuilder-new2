// World: places, containment and pins (design/world-structure.md §3–5).
import { describe, expect, it } from "vitest";
import type { LinkKind, Item, Thing } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { linksIn, newKey, newWorld, removeThing, removeThingKind, thingsIn, worldOf } from "../src/world/world";
import { cloneLinkKind, flagsIn, linkKindsOf } from "../src/world/kinds";
import { outOfScope } from "../src/world/views";
import { bringIntoScope, childrenOf, firstTree, isInScope, looseItems, removeFromScope, upgradeScopes, parentOf, pathOf, setParent, topPlaces } from "../src/world/places";

const sample = () => newWorld([], "Averland borders", "sample");
const key = (items: Item[], name: string) => (items.find((i) => i.kind === "thing" && i.name === name) as Thing).key;

describe("making a world", () => {
  it("a blank world is only the world", () => {
    const made = newWorld([], "Empty", "blank");
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ kind: "sandbox", world: true, name: "Empty" });
  });

  it("the starter brings kinds and the containment link kind, set as the tree", () => {
    const made = newWorld([], "Mine", "starter");
    const world = worldOf(made, "mine")!;
    expect(made.filter((i) => i.kind === "thing-kind").map((i) => i.name)).toEqual(["Place"]); // one generic kind (owner, 25 Nov)
    expect(made.find((i) => i.key === world.tree)).toMatchObject({ kind: "link-kind", name: "in", hierarchy: "one parent" });
  });

  it("every item made reads back through its schema", () => {
    for (const item of sample()) expect(ItemSchema.safeParse(item).success).toBe(true);
  });

  it("two worlds of the same name get different keys", () => {
    const first = newWorld([], "Mine", "blank");
    const second = newWorld(first, "Mine", "blank");
    expect(second[0].key).toBe("mine-2");
  });

  it("keys read world.kind.name and never collide", () => {
    const items = sample();
    expect(key(items, "Averheim")).toBe("averland-borders.thing.averheim");
    expect(newKey(items, "averland-borders", "thing", "Averheim")).toBe("averland-borders.thing.averheim-2");
  });
});

describe("containment", () => {
  it("paths run from the top down", () => {
    const items = sample();
    expect(pathOf(items, "averland-borders", key(items, "Averheim")).map((t) => t.name)).toEqual(["The Empire", "Averland", "Averheim"]);
  });

  it("children and the top of the tree", () => {
    const items = sample();
    expect(childrenOf(items, "averland-borders", key(items, "Averland")).map((t) => t.name)).toEqual(["Averheim", "Grenzstadt", "Heideck", "Kleindorf", "Streissen", "Zweibrücken (east bank)"]);
    // The tree's own top includes the sample's two groups (the screen lists those under Groups).
    expect(topPlaces(items, "averland-borders").map((t) => t.name)).toEqual(["Aver valley", "The Empire", "Zweibrücken"]);
  });

  it("moving a place replaces its parent (one at a time)", () => {
    const items = sample();
    const grenzstadt = key(items, "Grenzstadt");
    const moved = setParent(items, "averland-borders", grenzstadt, key(items, "Stirland"));
    expect(moved.problem).toBeUndefined();
    expect(parentOf(moved.items, "averland-borders", grenzstadt)).toBe(key(items, "Stirland"));
    expect(linksIn(moved.items, "averland-borders").filter((l) => l.from === grenzstadt)).toHaveLength(1);
  });

  it("a loop is refused", () => {
    const items = sample();
    const result = setParent(items, "averland-borders", key(items, "Averland"), key(items, "Averheim"));
    expect(result.problem).toMatch(/inside this one/);
    expect(result.items).toBe(items);
  });

  it("two parents at once, or a loop (from an upload), doesn't fit", () => {
    const items = sample();
    const world = worldOf(items, "averland-borders")!;
    const extra: Item = { key: "x", kind: "link", world: world.key, name: "", from: key(items, "Nuln"), linkKind: world.tree!, to: key(items, "Averland") };
    expect(flagsIn([...items, extra], world.key).map((m) => m.why)).toEqual(["Nuln is in Wissenland already"]);
    const loop: Item = { key: "y", kind: "link", world: world.key, name: "", from: key(items, "The Empire"), linkKind: world.tree!, to: key(items, "Averheim") };
    // Every link in the loop is flagged: taking out any one of them mends it.
    expect(flagsIn([...items, loop], world.key).map((m) => m.why)).toEqual(["Averland ends up inside itself (a loop)", "Averheim ends up inside itself (a loop)", "The Empire ends up inside itself (a loop)"]);
  });

  it("removing a place takes its links and pins, and leaves what it held at the top", () => {
    const items = sample();
    const after = removeThing(items, key(items, "Averland"));
    expect(thingsIn(after, "averland-borders").some((t) => t.name === "Averland")).toBe(false);
    expect(topPlaces(after, "averland-borders").map((t) => t.name)).toContain("Averheim");
  });

  it("removing a kind turns its fields into one-offs", () => {
    const items = sample();
    const place = items.find((i) => i.kind === "thing-kind" && i.name === "Place")!.key;
    const withKindField = items.map((i) => (i.key === key(items, "Averheim") ? { ...(i as Thing), fields: [{ of: place, field: "size", value: "city" }] } : i));
    const after = removeThingKind(withKindField, place);
    const averheim = after.find((i) => i.key === key(items, "Averheim")) as Thing;
    expect(averheim.kinds).toEqual([]);
    expect(averheim.fields).toEqual([{ field: "size", value: "city" }]);
  });

  it("the sample's details are the places' own fields", () => {
    const items = sample();
    expect((items.find((i) => i.key === key(items, "Averheim")) as Thing).fields).toEqual([{ field: "size", value: "city" }]);
  });
});

describe("several trees (owner, 25 Nov: by province, by terrain …)", () => {
  const W = "averland-borders";
  const withTerrain = () => {
    const items = sample();
    const terrain: Item = { key: `${W}.link-kind.in-terrain`, kind: "link-kind", world: W, name: "in terrain", direction: "one-way", hierarchy: "one parent" };
    const hills: Item = { key: `${W}.thing.hill-country`, kind: "thing", world: W, name: "Hill country", kinds: [], fields: [] };
    return { items: [...items, terrain, hills], tree: terrain.key, hills: hills.key };
  };

  it("an item has a parent in each tree, apart", () => {
    const { items, tree, hills } = withTerrain();
    const heideck = key(items, "Heideck");
    const after = setParent(items, W, heideck, hills, tree).items;
    expect(parentOf(after, W, heideck, tree)).toBe(hills);
    expect(parentOf(after, W, heideck)).toBe(key(items, "Averland")); // the main tree is untouched
    expect(pathOf(after, W, heideck, tree).map((t) => t.name)).toEqual(["Hill country", "Heideck"]);
  });

  it("the world's trees: one-parent link kinds, the main one first", () => {
    const { items } = withTerrain();
    expect(linkKindsOf(items, W, "one parent").map((k) => k.name)).toEqual(["in", "in terrain"]);
  });
});

describe("loose items (owner, 30 Nov: not attached to a scope)", () => {
  const W = "averland-borders";
  const drifter: Item = { key: `${W}.thing.drifter`, kind: "thing", world: W, name: "Drifter", kinds: [], fields: [] };
  const roads: LinkKind = { key: `${W}.link-kind.road`, kind: "link-kind", world: W, name: "road", direction: "both ways", hierarchy: "none" };

  it("an item in no tree, no group and no network is loose", () => {
    expect(looseItems([...sample(), drifter], W).map((t) => t.name)).toEqual(["Drifter"]);
  });

  it("brought in at a tree's top, or connected in a network, it isn't", () => {
    const items = [...sample(), drifter, roads];
    const tree = firstTree(items, W)!;
    expect(looseItems(bringIntoScope(items, tree, drifter.key), W)).toEqual([]);
    const road: Item = { key: `${W}.link.r`, kind: "link", world: W, name: "", from: drifter.key, linkKind: roads.key, to: key(items, "Nuln") };
    expect(looseItems([...items, road], W)).toEqual([]);
  });
});

describe("a tree's scope (owner, 28 Nov: loose is now out of scope)", () => {
  const W = "averland-borders";
  function withDrifter() {
    const items = sample();
    const place = items.find((i) => i.kind === "thing-kind")!.key;
    const drifter: Item = { key: `${W}.thing.drifter`, kind: "thing", world: W, name: "Drifter", kinds: [place], fields: [] };
    return { items: [...items, drifter], drifter: drifter.key, tree: linkKindsOf(items, W, "one parent")[0].key };
  }

  it("an item the tree would take, in it by no link and not brought in, is out of scope", () => {
    const { items, drifter, tree } = withDrifter();
    expect(outOfScope(items, W, "tree", [tree]).map((t) => t.key)).toContain(drifter);
    expect(topPlaces(items, W).map((t) => t.key)).not.toContain(drifter);
  });

  it("brought into scope, it sits at the top though it holds nothing; removed, it's out again", () => {
    const { items, drifter, tree } = withDrifter();
    const brought = bringIntoScope(items, tree, drifter);
    expect(topPlaces(brought, W).map((t) => t.key)).toContain(drifter);
    expect(isInScope(removeFromScope(brought, W, drifter, tree), W, drifter, tree)).toBe(false);
  });

  it("taken out of its container it stays in scope at the top; removed from scope, what it held moves up", () => {
    const { items, drifter, tree } = withDrifter();
    const inside = setParent(items, W, drifter, key(items, "Averland"), tree).items;
    expect(isInScope(inside, W, drifter, tree)).toBe(true);
    const top = setParent(inside, W, drifter, null, tree).items;
    expect(topPlaces(top, W).map((t) => t.key)).toContain(drifter);
    const averland = key(items, "Averland");
    const out = removeFromScope(items, W, averland, tree);
    expect(isInScope(out, W, averland, tree)).toBe(false);
    expect(topPlaces(out, W).map((t) => t.name)).toEqual(expect.arrayContaining(["Averheim", "The Empire"]));
  });

  it("removed from the world, an item leaves no trace on any tree's lists (owner, 6 Dec)", () => {
    // Removing Beta, brought in at the top and holding nothing, left its key in the tree's scope: a new
    // item of the same name later got that key and came straight into the tree.
    const { items, drifter, tree } = withDrifter();
    const holding = cloneLinkKind(bringIntoScope(items, tree, drifter), W, tree, "holding", "all", true);
    const marked = removeFromScope(bringIntoScope(holding.items, holding.key!, drifter), W, key(items, "Averland"), holding.key!);
    const after = removeThing(marked, drifter);
    const trees = after.filter((i): i is LinkKind => i.kind === "link-kind" && i.hierarchy === "one parent");
    for (const t of trees) expect(t.inScope ?? []).not.toContain(drifter);
    const averlandGone = removeThing(marked, key(items, "Averland"));
    const held = averlandGone.find((i): i is LinkKind => i.key === holding.key)!;
    expect(held.takenOut ?? []).not.toContain(key(items, "Averland"));
    const again: Item = { key: drifter, kind: "thing", world: W, name: "Drifter", kinds: [items.find((i) => i.kind === "thing-kind")!.key], fields: [] };
    expect(isInScope([...after, again], W, drifter, tree)).toBe(false);
  });

  it("earlier data: what a tree showed loose comes in at the top; what it hid stays out", () => {
    const { items, drifter, tree } = withDrifter();
    const other: Item = { ...(items.find((i) => i.key === drifter) as Item), key: `${W}.thing.other`, name: "Other" } as Item;
    const old = [...items, other].map((i) => (i.key === tree ? { ...(i as LinkKind), inScope: undefined, hiddenHere: [other.key] } : i));
    const up = upgradeScopes(old);
    expect((up.find((i) => i.key === tree) as LinkKind).inScope).toContain(drifter);
    expect((up.find((i) => i.key === tree) as LinkKind).inScope).not.toContain(other.key);
    expect((up.find((i) => i.key === tree) as LinkKind).hiddenHere).toBeUndefined();
  });
});


// Several trees (owner, 6 Dec): "new items should appear in the Out of scope list too, not just in
// white space". Out of scope of them all: an item one of them would take, in none of them.
describe("out of scope, with several trees shown", () => {
  it("lists an item in neither tree, even one kept in the view's loose row; not one in either tree", () => {
    const W = "averland-borders";
    const items0 = sample();
    const place = items0.find((i) => i.kind === "thing-kind")!.key;
    const drifter: Item = { key: `${W}.thing.drifter`, kind: "thing", world: W, name: "Drifter", kinds: [place], fields: [] };
    const tree = firstTree(items0, W)!;
    const copy = cloneLinkKind([...items0, drifter], W, tree, "holding", "all");
    const both = [tree, copy.key!];
    const items = removeFromScope(copy.items, W, key(copy.items, "Averland"), tree);
    const out = outOfScope(items, W, "tree", both).map((t) => t.key);
    expect(out).toContain(drifter.key);
    expect(out).not.toContain(key(items, "Averland")); // still in the second tree
    expect(outOfScope(items, W, "tree", both, [drifter.key]).map((t) => t.key)).toContain(drifter.key);
  });
});
