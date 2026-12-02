// World: derived trees (owner, 2 Dec; build log "2 Dec 2026: World — design session", step 3a): a tree
// that follows another, storing only where it differs.
import { describe, expect, it } from "vitest";
import type { Item, Thing } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { newThing, newWorld, thingKindsIn, thingsIn } from "../src/world/world";
import { cloneLinkKind } from "../src/world/kinds";
import { childrenOf, differencesOf, firstTree, isInScope, parentOf, removeFromScope, revertDifference, setParent, topPlaces } from "../src/world/places";

const W = "averland-borders";
const key = (items: Item[], name: string) => (items.find((i) => i.kind === "thing" && i.name === name) as Thing).key;

function setUp() {
  const items = newWorld([], "Averland borders", "sample");
  const tree = firstTree(items, W)!;
  const made = cloneLinkKind(items, W, tree, "holding", "all", true);
  return { items: made.items, tree, holding: made.key! };
}

describe("a derived tree", () => {
  it("follows its base with nothing stored", () => {
    const { items, tree, holding } = setUp();
    for (const t of thingsIn(items, W)) expect(parentOf(items, W, t.key, holding)).toBe(parentOf(items, W, t.key, tree));
    expect(topPlaces(items, W, holding).map((t) => t.key)).toEqual(topPlaces(items, W, tree).map((t) => t.key));
    expect(items.filter((i) => i.kind === "link" && i.linkKind === holding)).toHaveLength(0);
    expect(differencesOf(items, W, holding)).toEqual([]);
    for (const item of items) expect(ItemSchema.safeParse(item).success).toBe(true);
  });

  it("a new item added to the base shows up in it", () => {
    let { items, tree, holding } = setUp();
    const village = newThing(items, W, "Neudorf", [thingKindsIn(items, W)[0].key]);
    items = setParent([...items, village], W, village.key, key(items, "Averland"), tree).items;
    expect(parentOf(items, W, village.key, holding)).toBe(key(items, "Averland"));
  });

  it("a move here changes this tree only, and moving back clears the difference", () => {
    let { items, tree, holding } = setUp();
    const [kleindorf, averland, stirland] = [key(items, "Kleindorf"), key(items, "Averland"), key(items, "Stirland")];
    items = setParent(items, W, kleindorf, stirland, holding).items;
    expect(parentOf(items, W, kleindorf, holding)).toBe(stirland);
    expect(parentOf(items, W, kleindorf, tree)).toBe(averland);
    expect(differencesOf(items, W, holding)).toEqual([{ thing: kleindorf, what: "moved", to: stirland, base: averland }]);
    items = setParent(items, W, kleindorf, averland, holding).items;
    expect(differencesOf(items, W, holding)).toEqual([]);
  });

  it("taken out here only; what it held moves up to its container here", () => {
    let { items, tree, holding } = setUp();
    const [averland, empire] = [key(items, "Averland"), key(items, "The Empire")];
    const held = childrenOf(items, W, averland, tree).map((t) => t.key);
    items = removeFromScope(items, W, averland, holding);
    expect(isInScope(items, W, averland, holding)).toBe(false);
    expect(isInScope(items, W, averland, tree)).toBe(true);
    for (const k of held) expect(parentOf(items, W, k, holding)).toBe(empire);
    expect(differencesOf(items, W, holding)).toEqual([{ thing: averland, what: "out", base: empire }]);
    items = revertDifference(items, W, holding, averland);
    expect(parentOf(items, W, held[0], holding)).toBe(averland);
  });

  it("moved to the top here, and reverted", () => {
    let { items, holding } = setUp();
    const kleindorf = key(items, "Kleindorf");
    items = setParent(items, W, kleindorf, null, holding).items;
    expect(parentOf(items, W, kleindorf, holding)).toBeNull();
    expect(topPlaces(items, W, holding).map((t) => t.key)).toContain(kleindorf);
    expect(differencesOf(items, W, holding)[0]).toMatchObject({ thing: kleindorf, what: "top" });
    items = revertDifference(items, W, holding, kleindorf);
    expect(parentOf(items, W, kleindorf, holding)).toBe(key(items, "Averland"));
  });

  it("derived from a branch: that item at the top, only what's under it", () => {
    const items0 = newWorld([], "Averland borders", "sample");
    const tree = firstTree(items0, W)!;
    const averland = key(items0, "Averland");
    const made = cloneLinkKind(items0, W, tree, "holding", { branch: averland }, true);
    expect(topPlaces(made.items, W, made.key).map((t) => t.key)).toEqual([averland]);
    expect(isInScope(made.items, W, key(made.items, "Nuln"), made.key)).toBe(false);
    expect(parentOf(made.items, W, key(made.items, "Kleindorf"), made.key)).toBe(averland);
  });
});
