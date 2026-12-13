// World: kinds and their flavours (owner, 26 Nov: City and Fortress as flavours of Place inherit its
// fields; whatever expects Place accepts them, even added later).
import { describe, expect, it } from "vitest";
import type { Item, LinkKind, ThingKind } from "../src/items/items";
import { newWorld, thingKindsIn, worldOf } from "../src/world/world";
import { cloneLinkKind, fieldsOffered, fitsTree, flavoursOf, hasKind, inOrder, kindLine, kindTree, misfit, flagsIn, moveInOrder, removeLinkKind, setFlavourOf } from "../src/world/kinds";
import { setParent, topPlaces } from "../src/world/places";
import { outOfScope } from "../src/world/views";
import { addToGroup } from "../src/world/groups";

const W = "mine";
function withFlavours() {
  const items: Item[] = newWorld([], "Mine", "starter");
  const place = thingKindsIn(items, W)[0];
  const withField = items.map((i) => (i.key === place.key ? { ...(i as ThingKind), fields: [{ name: "population" }] } : i));
  const city: ThingKind = { key: `${W}.kind.city`, kind: "thing-kind", world: W, name: "City", flavourOf: place.key, fields: [{ name: "walls" }] };
  const free: ThingKind = { key: `${W}.kind.free-city`, kind: "thing-kind", world: W, name: "Free city", flavourOf: city.key, fields: [] };
  const person: ThingKind = { key: `${W}.kind.person`, kind: "thing-kind", world: W, name: "Person", fields: [] };
  return { items: [...withField, city, free, person], place: place.key, city: city.key, free: free.key, person: person.key };
}

describe("flavours of kind", () => {
  it("a flavour's line runs up to its root kind", () => {
    const { items, free } = withFlavours();
    expect(kindLine(items, W, free).map((k) => k.name)).toEqual(["Free city", "City", "Place"]);
  });

  it("a flavour offers its parents' fields too, named under the parent", () => {
    const { items, free, place, city } = withFlavours();
    expect(fieldsOffered(items, W, free).map((f) => [f.of, f.field.name, f.inherited])).toEqual([
      [place, "population", true],
      [city, "walls", true],
    ]);
  });

  it("whatever expects Place accepts its flavours, even ones added later", () => {
    const { items, place, free, person } = withFlavours();
    expect(hasKind(items, W, [free], place)).toBe(true);
    const fort: ThingKind = { key: `${W}.kind.fortress`, kind: "thing-kind", world: W, name: "Fortress", flavourOf: place, fields: [] };
    expect(hasKind([...items, fort], W, [fort.key], place)).toBe(true);
    expect(hasKind(items, W, [person], place)).toBe(false);
  });

  it("a loop is refused", () => {
    const { items, place, free } = withFlavours();
    expect(setFlavourOf(items, W, place, free).problem).toMatch(/already a flavour/);
    expect(setFlavourOf(items, W, place, place).problem).toMatch(/itself/);
  });

  it("kinds listed as a tree; flavours found at any depth", () => {
    const { items, place } = withFlavours();
    expect(kindTree(items, W).map((k) => `${"-".repeat(k.depth)}${k.kind.name}`)).toEqual(["Person", "Place", "-City", "--Free city"]);
    expect(flavoursOf(items, W, place).map((k) => k.name).sort()).toEqual(["City", "Free city"]);
  });
});

describe("what a tree or group takes (owner, 26 Nov: places can't hold people)", () => {
  const setUp = () => {
    const made = withFlavours();
    const tree = made.items.find((i) => i.kind === "link-kind" && i.name === "in")!.key;
    const town: Item = { key: `${W}.thing.town`, kind: "thing", world: W, name: "Town", kinds: [made.city], fields: [] };
    const hills: Item = { key: `${W}.thing.hills`, kind: "thing", world: W, name: "Hills", kinds: [made.place], fields: [] };
    const bob: Item = { key: `${W}.thing.bob`, kind: "thing", world: W, name: "Bob", kinds: [made.person], fields: [] };
    return { ...made, tree, items: [...made.items, town, hills, bob] };
  };

  it("the starter's in takes places, the same at both ends", () => {
    const { items, tree, place } = setUp();
    expect(items.find((i) => i.key === tree)).toMatchObject({ scope: [place] });
  });

  it("a person can't go in a place, nor a place in a person; a city (a flavour of Place) can", () => {
    const { items } = setUp();
    expect(setParent(items, W, `${W}.thing.bob`, `${W}.thing.hills`).problem).toMatch(/takes Place inside; Bob doesn't fit/);
    expect(setParent(items, W, `${W}.thing.hills`, `${W}.thing.bob`).problem).toMatch(/as the container; Bob doesn't fit/);
    expect(setParent(items, W, `${W}.thing.town`, `${W}.thing.hills`).problem).toBeUndefined();
  });

  it("a tree leaves out what doesn't belong in it", () => {
    const { items, tree } = setUp();
    expect(fitsTree(items, W, tree, `${W}.thing.bob`)).toBe(false);
    // Added after the world was made: out of scope until brought in (owner, 28 Nov); Bob isn't even that.
    expect(outOfScope(items, W, "tree", [tree]).map((t) => t.name)).toEqual(["Hills", "Town"]);
    expect(topPlaces(items, W)).toEqual([]);
  });

  it("groups follow their link kind's Expects too", () => {
    const { items } = setUp();
    const group = items.find((i) => i.kind === "link-kind" && i.name === "in area")!.key;
    expect(addToGroup(items, W, `${W}.thing.bob`, group, `${W}.thing.hills`).problem).toMatch(/Bob doesn't fit/);
    expect(misfit(items, W, group, "from", `${W}.thing.town`)).toBeNull();
  });
});

describe("what a link kind takes: scope, exclude, warn (owner, 26 Nov)", () => {
  const setUp = (rule: Partial<LinkKind>) => {
    const made = withFlavours();
    const road: LinkKind = { key: `${W}.link-kind.road`, kind: "link-kind", world: W, name: "road", direction: "both ways", hierarchy: "one parent", ...rule };
    const fort: ThingKind = { key: `${W}.kind.fortress`, kind: "thing-kind", world: W, name: "Fortress", flavourOf: made.place, fields: [] };
    const thing = (name: string, kind: string): Item => ({ key: `${W}.thing.${name}`, kind: "thing", world: W, name, kinds: [kind], fields: [] });
    const items = [...made.items, road, fort, thing("town", made.city), thing("keep", fort.key), thing("bob", made.person), thing("hills", made.place)];
    return { ...made, items, road: road.key, fort: fort.key };
  };
  const place = `${W}.kind.place`, city = `${W}.kind.city`, fort = `${W}.kind.fortress`;
  const fits = (items: Item[], road: string, name: string) => misfit(items, W, road, "from", `${W}.thing.${name}`) === null;

  it("a scope covers both ends", () => {
    const { items, road } = setUp({ scope: [place] });
    expect(fits(items, road, "town")).toBe(true);
    expect(fits(items, road, "bob")).toBe(false);
    expect(misfit(items, W, road, "to", `${W}.thing.bob`)).not.toBeNull();
  });

  it("take Place but exclude Fortress: every place but fortresses", () => {
    const { items, road } = setUp({ scope: [place], exclude: [fort] });
    expect(fits(items, road, "hills")).toBe(true);
    expect(fits(items, road, "keep")).toBe(false);
  });

  it("exclude Place takes its flavours out too, unless one is put back", () => {
    const { items, road } = setUp({ exclude: [place] });
    expect(fits(items, road, "town")).toBe(false);
    expect(fits(items, road, "bob")).toBe(true); // nothing listed to take: all but the excluded
    const back = setUp({ exclude: [place], scope: [city] });
    expect(fits(back.items, back.road, "town")).toBe(true);
    expect(fits(back.items, back.road, "hills")).toBe(false);
  });

  it("warn only: a misfit is allowed and flagged", () => {
    const { items, road } = setUp({ scope: [place], strictness: "warn" });
    const moved = setParent(items, W, `${W}.thing.bob`, `${W}.thing.hills`, road);
    expect(moved.problem).toBeUndefined();
    expect(flagsIn(moved.items, W).map((m) => m.why)).toEqual([`"road" takes Place inside; bob doesn't fit`]);
    expect(fitsTree(items, W, road, `${W}.thing.bob`)).toBe(true); // a warn-only tree shows everything
  });

  it("strict: refused", () => {
    const { items, road } = setUp({ scope: [place] });
    expect(setParent(items, W, `${W}.thing.bob`, `${W}.thing.hills`, road).problem).toMatch(/doesn't fit/);
  });
});

describe("link kinds: order, copy, remove (owner, 26 Nov)", () => {
  it("kinds listed in the world's order, moved with arrows", () => {
    const { items } = withFlavours();
    const kinds = thingKindsIn(items, W);
    const person = kinds.find((k) => k.name === "Person")!.key;
    const before = inOrder(items, W, kinds).map((k) => k.name);
    expect(before[0]).toBe("City");
    const moved = moveInOrder(items, W, kinds, person, -1);
    const after = inOrder(moved, W, kinds).map((k) => k.name);
    expect(after.indexOf("Person")).toBe(before.indexOf("Person") - 1);
  });

  it("a kind dragged to a place in its list lands there, the others keeping their order", () => {
    const { items } = withFlavours();
    const kinds = thingKindsIn(items, W);
    const before = inOrder(items, W, kinds).map((k) => k.name);
    const last = before[before.length - 1];
    const lastKey = kinds.find((k) => k.name === last)!.key;
    const top = moveInOrder(items, W, kinds, lastKey, { to: 0 });
    expect(inOrder(top, W, kinds).map((k) => k.name)).toEqual([last, ...before.slice(0, -1)]);
    const firstKey = kinds.find((k) => k.name === before[0])!.key;
    const bottom = moveInOrder(items, W, kinds, firstKey, { to: before.length - 1 });
    expect(inOrder(bottom, W, kinds).map((k) => k.name)).toEqual([...before.slice(1), before[0]]);
    expect(moveInOrder(items, W, kinds, firstKey, { to: 0 })).toBe(items); // where it is: nothing changes
    expect(moveInOrder(items, W, kinds, firstKey, { to: 99 })).toBe(items);
  });

  it("a copy takes the settings under a new name, not the links", () => {
    const { items } = withFlavours();
    const tree = items.find((i) => i.kind === "link-kind" && i.name === "in")!;
    const copy = cloneLinkKind(items, W, tree.key, "in (terrain)");
    expect(copy.problem).toBeUndefined();
    expect(copy.items.find((i) => i.key === copy.key)).toMatchObject({ name: "in (terrain)", hierarchy: "one parent" });
    expect(cloneLinkKind(items, W, tree.key, "IN").problem).toMatch(/already/);
  });

  it("removing a link kind takes its links; the main tree goes with it", () => {
    const { items, place } = withFlavours();
    const tree = worldOf(items, W)!.tree!;
    const a: Item = { key: `${W}.thing.a`, kind: "thing", world: W, name: "A", kinds: [place], fields: [] };
    const b: Item = { key: `${W}.thing.b`, kind: "thing", world: W, name: "B", kinds: [place], fields: [] };
    const linked = setParent([...items, a, b], W, a.key, b.key).items;
    const after = removeLinkKind(linked, W, tree);
    expect(after.some((i) => i.kind === "link")).toBe(false);
    expect(worldOf(after, W)!.tree).toBeUndefined();
  });
});

describe("one list for both ends, or a list per end (owner, 26 Nov)", () => {
  it("switching carries the kinds across, and only one applies", async () => {
    const { setEndsDiffer, endRule } = await import("../src/world/kinds");
    const base: LinkKind = { key: "k", kind: "link-kind", world: W, name: "rules", direction: "one-way", hierarchy: "none", scope: ["a"] };
    const differ = setEndsDiffer(base, true);
    expect(differ).toMatchObject({ endsDiffer: true, expectsFrom: ["a"], expectsTo: ["a"] });
    expect(differ.scope).toBeUndefined();
    const changed = { ...differ, expectsTo: ["b"] };
    expect(endRule(changed, "to").take).toEqual(["b"]);
    const same = setEndsDiffer(changed, false);
    expect(same).toMatchObject({ scope: ["a"] });
    expect(endRule(same, "to").take).toEqual(["a"]);
  });
});

describe("links that stop fitting after a rule changes (owner, 26 Nov)", () => {
  it("are flagged, strict or warn, and never removed", async () => {
    const { flagsIn, itemsWithMisfits } = await import("../src/world/kinds");
    const made = withFlavours();
    const tree = made.items.find((i) => i.kind === "link-kind" && i.name === "in")!.key;
    const a: Item = { key: `${W}.thing.a`, kind: "thing", world: W, name: "A", kinds: [made.place], fields: [] };
    const b: Item = { key: `${W}.thing.b`, kind: "thing", world: W, name: "B", kinds: [made.place], fields: [] };
    const linked = setParent([...made.items, a, b], W, a.key, b.key).items;
    expect(flagsIn(linked, W)).toEqual([]);
    const tightened = linked.map((i) => (i.key === tree ? { ...(i as LinkKind), scope: [made.city] } : i));
    expect(flagsIn(tightened, W).map((m) => m.why)).toEqual([`"in" takes City inside; A doesn't fit`]);
    expect([...itemsWithMisfits(tightened, W)].sort()).toEqual([a.key, b.key]);
    expect(tightened.filter((i) => i.kind === "link")).toHaveLength(1); // kept
  });
});

describe("a matching kind of item (owner, 1 Dec)", () => {
  it("a network type's: named the same, with its fields, set as its matching kind", async () => {
    const { newWorld, newLinkKind, thingKindsIn } = await import("../src/world/world");
    const { makeMatchingKind } = await import("../src/world/kinds");
    let items = newWorld([], "Mine", "starter");
    const air = newLinkKind(items, "mine", "airway", "none", { fields: [{ name: "distance" }, { name: "speed", byDirection: true, choices: ["slow", "fast"] }] });
    items = [...items, air];
    const made = makeMatchingKind(items, "mine", air.key);
    const kind = thingKindsIn(made.items, "mine").find((k) => k.key === made.kind)!;
    expect(kind.name).toBe("Airway");
    expect(kind.fields).toEqual([{ name: "distance" }, { name: "speed", choices: ["slow", "fast"] }]);
    expect((made.items.find((i) => i.key === air.key) as { itemKind?: string }).itemKind).toBe(kind.key);
  });

  it("a link container kind's: what holds it; an existing kind of that name is used", async () => {
    const { newWorld, newLinkKind, newThingKind, thingKindsIn } = await import("../src/world/world");
    const { makeMatchingKind } = await import("../src/world/kinds");
    let items = newWorld([], "Mine", "starter");
    const existing = newThingKind(items, "mine", "Traderoute");
    items = [...items, existing];
    const trade = newLinkKind(items, "mine", "traderoute", "links");
    items = [...items, trade];
    const made = makeMatchingKind(items, "mine", trade.key);
    expect(made.kind).toBe(existing.key);
    expect(thingKindsIn(made.items, "mine").filter((k) => k.name === "Traderoute")).toHaveLength(1);
    expect((made.items.find((i) => i.key === trade.key) as { expectsTo?: string[] }).expectsTo).toEqual([existing.key]);
  });
});

describe("flavours of network types (owner, 1 Dec)", () => {
  async function setUp() {
    const { newWorld, newLinkKind, newThingKind, thingKindsIn } = await import("../src/world/world");
    let items = newWorld([], "Mine", "starter");
    const place = thingKindsIn(items, "mine")[0].key;
    const town = newThingKind(items, "mine", "Town", { flavourOf: place });
    items = [...items, town];
    const road = newLinkKind(items, "mine", "road", "none", { fields: [{ name: "distance" }], colour: "#112233", scope: [place] });
    items = [...items, road];
    const paved = newLinkKind(items, "mine", "paved road", "none", { flavourOf: road.key, fields: [{ name: "surface" }] });
    items = [...items, paved];
    const highway = newLinkKind(items, "mine", "imperial highway", "none", { flavourOf: paved.key, fields: [{ name: "toll" }], scope: [town.key] });
    items = [...items, highway];
    return { items, road: road.key, paved: paved.key, highway: highway.key, place, town: town.key };
  }

  it("a flavour has its parents' fields, then its own, at any depth", async () => {
    const { linkKindAsRead } = await import("../src/world/kinds");
    const w = await setUp();
    expect(linkKindAsRead(w.items, w.highway)!.fields!.map((f) => f.name)).toEqual(["distance", "surface", "toll"]);
  });

  it("draws and takes as its parent unless set", async () => {
    const { linkKindAsRead } = await import("../src/world/kinds");
    const { linkKindStyle } = await import("../src/world/links");
    const w = await setUp();
    const paved = linkKindAsRead(w.items, w.paved)!;
    expect(paved.scope).toEqual([w.place]);
    expect(linkKindStyle(w.items, "mine", paved).colour).toBe("#112233");
    expect(linkKindAsRead(w.items, w.highway)!.scope).toEqual([w.town]); // its own
  });

  // Owner, 6 Dec: "a flavour of a flavour doesn't inherit What it takes". The card says which kind
  // decides it; a flavour with takes of its own (pre-filled when made from Connect) can go back.
  it("which kind decides what a flavour takes, at any depth; dropping its own takes its parent's", async () => {
    const { takesSetBy, withoutOwnTakes, linkKindAsRead } = await import("../src/world/kinds");
    const w = await setUp();
    expect(takesSetBy(w.items, w.paved)!.key).toBe(w.road);
    expect(takesSetBy(w.items, w.highway)!.key).toBe(w.highway); // its own
    const { newLinkKind } = await import("../src/world/world");
    const cobbled = newLinkKind(w.items, "mine", "cobbled", "none", { flavourOf: w.paved });
    const items = [...w.items, cobbled];
    expect(takesSetBy(items, cobbled.key)!.key).toBe(w.road); // a flavour of a flavour
    expect(linkKindAsRead(items, cobbled.key)!.scope).toEqual([w.place]);
    const back = withoutOwnTakes(items, w.highway);
    expect(takesSetBy(back, w.highway)!.key).toBe(w.road);
    expect(linkKindAsRead(back, w.highway)!.scope).toEqual([w.place]);
  });

  // Owner, 6 Dec, the network filter box: "ticking a parent turns on its children; unticking one child
  // turns off the parent (but leaves the other children on); actively unticking the parent turns off
  // all the children."
  it("ticking a network type ticks its flavours; unticking one unticks it, its flavours and its parents", async () => {
    const { tickWithFlavours } = await import("../src/world/kinds");
    const { newLinkKind } = await import("../src/world/world");
    const w = await setUp();
    const cobbled = newLinkKind(w.items, "mine", "cobbled", "none", { flavourOf: w.paved });
    const items = [...w.items, cobbled];
    const all = [w.road, w.paved, w.highway, cobbled.key].sort();
    expect(tickWithFlavours(items, "mine", [], w.road).sort()).toEqual(all);
    expect(tickWithFlavours(items, "mine", all, w.highway).sort()).toEqual([cobbled.key]); // its parents off, the other children stay
    expect(tickWithFlavours(items, "mine", all, w.road)).toEqual([]);
    expect(tickWithFlavours(items, "mine", [cobbled.key], w.highway).sort()).toEqual([w.highway, cobbled.key].sort()); // a child alone
    const other = newLinkKind(items, "mine", "river", "none");
    expect(tickWithFlavours([...items, other], "mine", [other.key, ...all], w.paved).sort()).toEqual([other.key]);
  });

  it("a network view or a link container of the parent takes its flavours", async () => {
    const { withLinkFlavours, linkKindIs, setLinkFlavourOf } = await import("../src/world/kinds");
    const w = await setUp();
    expect(withLinkFlavours(w.items, "mine", [w.road]).sort()).toEqual([w.road, w.paved, w.highway].sort());
    expect(linkKindIs(w.items, w.highway, w.road)).toBe(true);
    expect(setLinkFlavourOf(w.items, w.road, w.highway).problem).toMatch(/already a flavour/);
  });
});
