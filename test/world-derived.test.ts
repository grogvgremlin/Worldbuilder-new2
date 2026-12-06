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

// Functional other names (owner, 2 Dec; step 3b): a name, and a kind, shown in one tree only.
import { shownAs } from "../src/world/world";
import { misfit, fitsTree } from "../src/world/kinds";
import { newThingKind } from "../src/world/world";
describe("a functional other name", () => {
  it("is the item's name in that tree only, and its kind there for what the tree takes", () => {
    let { items, tree, holding } = setUp();
    const polity = newThingKind(items, W, "Polity");
    items = [...items, polity];
    // holding takes only Polity at the top end (container); Averland is a Place.
    items = items.map((i) => (i.kind === "link-kind" && i.key === holding ? { ...i, endsDiffer: true, expectsFrom: [], expectsTo: [polity.key], scope: undefined } : i));
    const averland = items.find((i) => i.kind === "thing" && i.name === "Averland") as Thing;
    expect(misfit(items, W, holding, "to", averland.key)).not.toBeNull();
    const named = { ...averland, otherNames: [{ name: "County of Averland", shownIn: holding, asKind: polity.key }] };
    items = items.map((i) => (i.key === averland.key ? named : i));
    expect(shownAs(named, holding)?.name).toBe("County of Averland");
    expect(shownAs(named, tree)).toBeUndefined();
    expect(misfit(items, W, holding, "to", averland.key)).toBeNull();
    expect(misfit(items, W, tree, "to", averland.key)).toBeNull();
    expect(fitsTree(items, W, holding, averland.key)).toBe(true);
    for (const item of items) expect(ItemSchema.safeParse(item).success).toBe(true);
  });
});

describe("moving into an item taken out of a derived tree (owner, 6 Dec)", () => {
  // The owner's steps: Place1 taken out; Place2 (out of scope) put inside it; Place3 moved inside Place2.
  // Place2 came back into the tree though Place1 stayed out. Inside something taken out is out of the
  // tree, whatever order it happened in (moving straight into Place1 already did that).
  it("stays out, with everything put inside it; what it held when taken out still moves up", () => {
    let { items, holding } = setUp();
    const place = thingKindsIn(items, W)[0].key;
    const drifter = newThing(items, W, "Drifter", [place]);
    items = [...items, drifter];
    const [heideck, kleindorf, averland] = [key(items, "Heideck"), key(items, "Kleindorf"), key(items, "Averland")];
    const inTree = (k: string) => isInScope(items, W, k, holding);

    // What Averland held when taken out moves up (unchanged).
    const averlandOut = removeFromScope(items, W, averland, holding);
    expect(parentOf(averlandOut, W, heideck, holding)).toBe(key(items, "The Empire"));

    items = removeFromScope(items, W, heideck, holding);
    expect(inTree(heideck)).toBe(false);
    items = setParent(items, W, drifter.key, heideck, holding).items;
    expect([inTree(heideck), inTree(drifter.key)]).toEqual([false, false]);
    items = setParent(items, W, kleindorf, drifter.key, holding).items;
    expect([inTree(heideck), inTree(drifter.key), inTree(kleindorf)]).toEqual([false, false, false]);
    // Kleindorf is still where it was in the base tree.
    expect(parentOf(items, W, kleindorf, firstTree(items, W)!)).toBe(averland);
  });

  it("an item moved inside one later taken out goes out with it only if moved in after", () => {
    let { items, holding } = setUp();
    const [heideck, kleindorf, averland] = [key(items, "Heideck"), key(items, "Kleindorf"), key(items, "Averland")];
    items = setParent(items, W, kleindorf, heideck, holding).items; // moved first
    items = removeFromScope(items, W, heideck, holding); // then Heideck taken out: Kleindorf moves up
    expect(parentOf(items, W, kleindorf, holding)).toBe(averland);
    expect(isInScope(items, W, kleindorf, holding)).toBe(true);
  });
});

// Kinds lists a derived tree under the tree it follows, as a flavour under its type (owner, 6 Dec:
// "the derived nature should be much more visible … one treatment and style").
import { linkKindTree } from "../src/world/kinds";
describe("a derived tree in the Kinds list", () => {
  it("comes under the tree it follows, one step in", () => {
    const { items } = setUp();
    const listed = linkKindTree(items, W, "one parent").map((t) => [t.kind.name, t.depth]);
    expect(listed).toEqual([["in", 0], ["holding", 1]]);
  });
});
