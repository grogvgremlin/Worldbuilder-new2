// World: copying (owner, 2 Dec; build log "2 Dec 2026: World — design session", step 2a): an item, a
// connector, and a tree or a branch of it into a new tree, the same items reused.
import { describe, expect, it } from "vitest";
import type { Item, Link, LinkKind, Thing } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { copyOfThing, linksIn, newLink, newLinkKind, newThing, newWorld, thingsIn } from "../src/world/world";
import { cloneLinkKind } from "../src/world/kinds";
import { childrenOf, descendantsOf, firstTree, parentOf, topPlaces } from "../src/world/places";
import { copyLink } from "../src/world/links";

const W = "averland-borders";
const sample = () => newWorld([], "Averland borders", "sample");
const thing = (items: Item[], name: string) => items.find((i): i is Thing => i.kind === "thing" && i.name === name)!;

// The sample's first tree, and an item in it that holds something that holds something.
function branchTop(items: Item[]) {
  const tree = firstTree(items, W)!;
  const top = thingsIn(items, W).find((t) => childrenOf(items, W, t.key, tree).some((c) => childrenOf(items, W, c.key, tree).length > 0))!;
  return { tree, top };
}

describe("copying a tree", () => {
  it("a whole tree: the same items, in the same places, under a new name", () => {
    const items = sample();
    const tree = firstTree(items, W)!;
    const copy = cloneLinkKind(items, W, tree, "holding", "all");
    expect(copy.problem).toBeUndefined();
    const after = copy.items;
    expect(thingsIn(after, W)).toHaveLength(thingsIn(items, W).length); // no item duplicated
    for (const t of thingsIn(items, W)) expect(parentOf(after, W, t.key, copy.key)).toBe(parentOf(items, W, t.key, tree));
    expect(topPlaces(after, W, copy.key).map((t) => t.key)).toEqual(topPlaces(items, W, tree).map((t) => t.key));
    for (const item of after) expect(ItemSchema.safeParse(item).success).toBe(true);
  });

  it("half way down a branch: that item at the new tree's top, everything under it below", () => {
    const items = sample();
    const { tree, top } = branchTop(items);
    const copy = cloneLinkKind(items, W, tree, "holding", { branch: top.key });
    const after = copy.items;
    expect(topPlaces(after, W, copy.key).map((t) => t.key)).toEqual([top.key]);
    expect(descendantsOf(after, W, top.key, copy.key).map((t) => t.key).sort()).toEqual(descendantsOf(items, W, top.key, tree).map((t) => t.key).sort());
    expect(parentOf(after, W, top.key, copy.key)).toBeNull();
  });

  it("the copy is independent: a move in one tree leaves the other", () => {
    const items = sample();
    const { tree, top } = branchTop(items);
    const copy = cloneLinkKind(items, W, tree, "holding", "all");
    const child = childrenOf(copy.items, W, top.key, tree)[0];
    const moved = copy.items.filter((i) => !(i.kind === "link" && i.linkKind === copy.key && i.from === child.key));
    expect(parentOf(moved, W, child.key, tree)).toBe(top.key);
    expect(parentOf(moved, W, child.key, copy.key)).toBeNull();
  });

  it("settings only, as before, unless the links are asked for", () => {
    const items = sample();
    const tree = firstTree(items, W)!;
    const copy = cloneLinkKind(items, W, tree, "holding");
    expect(linksIn(copy.items, W).filter((l) => l.linkKind === copy.key)).toHaveLength(0);
    expect(cloneLinkKind(items, W, tree, "IN", "all").problem).toMatch(/already/);
  });
});

describe("copying an item and a connector", () => {
  it("an item: a draft with its kinds and content, no name and no key", () => {
    const items = sample();
    const source = { ...thing(items, thingsIn(items, W)[0].name), summary: "A town", tags: ["walled"] };
    const draft = copyOfThing(items.map((i) => (i.key === source.key ? source : i)), source.key)!;
    expect(draft).toMatchObject({ key: "", name: "", kinds: source.kinds, summary: "A town", tags: ["walled"], world: W });
    draft.tags!.push("changed");
    expect(source.tags).toEqual(["walled"]); // a copy, not shared
  });

  it("a connector: the same ends, kind and fields; a tree link refuses", () => {
    let items: Item[] = newWorld([], "Averland borders", "blank");
    const road = newLinkKind(items, W, "road", "none");
    items = [...items, road];
    const a = newThing(items, W, "Averheim", []); items = [...items, a];
    const b = newThing(items, W, "Kleindorf", []); items = [...items, b];
    const link: Link = { ...newLink(items, W, a.key, road.key, b.key), fields: [{ field: "length", value: "20 miles" }] };
    items = [...items, link];
    const copy = copyLink(items, link.key);
    const made = copy.items.find((i) => i.key === copy.key) as Link;
    expect(made).toMatchObject({ from: a.key, to: b.key, linkKind: road.key, fields: [{ field: "length", value: "20 miles" }] });
    expect(made.key).not.toBe(link.key);
    const tree: LinkKind = newLinkKind(items, W, "in", "one parent");
    const inLink = newLink([...items, tree], W, b.key, tree.key, a.key);
    expect(copyLink([...items, tree, inLink], inLink.key).problem).toMatch(/only a connector/);
  });
});
