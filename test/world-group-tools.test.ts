// World: groups on the Diagram (owner, 30 Nov): several items connected to one at once; which group
// kind when more than one fits; taking out what a group in a group brought makes a new group (or uses
// one that holds the same).
import { describe, expect, it } from "vitest";
import type { Item, LinkKind, Thing } from "../src/items/items";
import { linksIn, linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { joinPairs, offersFor } from "../src/world/links";
import { addToGroup, broughtByGroupIn, collapseNestedGroup, effectiveMembers, groupKindsFor, groupWithScope, membersOf, scopeWithout, splitNestedGroup, swapNestedGroup } from "../src/world/groups";

const W = "mine";
function world() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const place = thingKindsIn(items, W)[0].key;
  const thing = (key: string, name: string): Thing => ({ key: `${W}.${key}`, kind: "thing", world: W, name, kinds: [place], fields: [] });
  const [a, b, c, town, east, west, valley] = [thing("a", "Kleindorf"), thing("b", "Heideck"), thing("c", "Averheim"), thing("town", "Zweibrücken"), thing("east", "East bank"), thing("west", "West bank"), thing("valley", "Aver valley")];
  const road: LinkKind = { key: `${W}.link-kind.road`, kind: "link-kind", world: W, name: "road to", direction: "both ways", hierarchy: "none" };
  items = [...items, a, b, c, town, east, west, valley, road];
  const group = linkKindsIn(items, W).find((k) => k.hierarchy === "several parents")!.key;
  items = addToGroup(items, W, east.key, group, town.key).items;
  items = addToGroup(items, W, west.key, group, town.key).items;
  items = addToGroup(items, W, town.key, group, valley.key, { brings: "members" }).items;
  return { items, a: a.key, b: b.key, c: c.key, town: town.key, east: east.key, west: west.key, valley: valley.key, road: road.key, group, place };
}

describe("connecting several to one", () => {
  it("offers a kind that fits every pair, and connects them all", () => {
    const w = world();
    const pairs: [string, string][] = [[w.a, w.c], [w.b, w.c]];
    const offer = offersFor(w.items, W, pairs, true).find((o) => o.kind.key === w.road)!;
    expect(offer.canPick).toBe(true);
    const result = joinPairs(w.items, W, pairs, w.road);
    expect(result.problems).toEqual([]);
    expect(linksIn(result.items, W).filter((l) => l.linkKind === w.road).map((l) => l.from).sort()).toEqual([w.a, w.b].sort());
  });
});

describe("group kinds", () => {
  it("offers each group kind that fits; one that won't take the member is left out", () => {
    const w = world();
    const alliance: LinkKind = { key: `${W}.link-kind.alliance`, kind: "link-kind", world: W, name: "in alliance", direction: "one-way", hierarchy: "several parents" };
    const picky: LinkKind = { ...alliance, key: `${W}.link-kind.picky`, name: "picky", scope: ["nothing-here"] };
    const items = [...w.items, alliance, picky];
    expect(groupKindsFor(items, W, [w.a]).map((k) => k.name).sort()).toContain("in alliance");
    expect(groupKindsFor(items, W, [w.a]).map((k) => k.key)).not.toContain(picky.key);
    expect(addToGroup(items, W, w.a, alliance.key, w.b).problem).toBeUndefined();
  });

  it("a member may come in by any group kind that takes it; not flagged (owner, 1 Dec)", async () => {
    const { misfitLinks } = await import("../src/world/kinds");
    const w = world();
    const alliance: LinkKind = { key: `${W}.link-kind.alliance`, kind: "link-kind", world: W, name: "in alliance", direction: "one-way", hierarchy: "several parents" };
    const items = [...w.items, alliance];
    expect(groupKindsFor(items, W, [w.a], w.valley).map((k) => k.key).sort()).toEqual([w.group, alliance.key].sort());
    const added = addToGroup(items, W, w.a, alliance.key, w.valley);
    expect(added.problem).toBeUndefined();
    expect(misfitLinks(added.items, W)).toEqual([]);
  });
});

describe("taking out what a group in a group brought", () => {
  it("makes a new group of the rest, which the outer group brings instead; the nested group is unchanged", () => {
    const w = world();
    const nested = broughtByGroupIn(w.items, W, w.valley, w.west)!;
    expect(nested.thing.key).toBe(w.town);
    expect(scopeWithout(w.items, W, w.town, [w.west])).toEqual([w.east]);
    const { items, group } = splitNestedGroup(w.items, W, w.valley, nested, [w.west], "Zweibrücken east");
    expect(effectiveMembers(items, W, w.valley).map((m) => m.thing.name).sort()).toEqual(["East bank", "Zweibrücken east"]);
    expect(membersOf(items, W, w.town).map((m) => m.thing.key).sort()).toEqual([w.east, w.west].sort());
    expect(membersOf(items, W, group).map((m) => m.thing.key)).toEqual([w.east]);
  });

  it("finds a group that holds the same already, to merge with", () => {
    const w = world();
    const same: Thing = { key: `${W}.eastside`, kind: "thing", world: W, name: "Eastside", kinds: [w.place], fields: [] };
    let items = addToGroup([...w.items, same], W, w.east, w.group, same.key).items;
    const found = groupWithScope(items, W, scopeWithout(items, W, w.town, [w.west]), [w.town, w.valley]);
    expect(found?.key).toBe(same.key);
    items = swapNestedGroup(items, W, w.valley, broughtByGroupIn(items, W, w.valley, w.west)!, same.key);
    expect(effectiveMembers(items, W, w.valley).map((m) => m.thing.name).sort()).toEqual(["East bank", "Eastside"]);
  });

  it("one item left: the outer group takes it alone, no new group; two or more left: a new group is needed", () => {
    const w = world();
    const nested = broughtByGroupIn(w.items, W, w.valley, w.west)!;
    const items = collapseNestedGroup(w.items, W, w.valley, nested, [w.west])!;
    expect(membersOf(items, W, w.valley).map((m) => [m.thing.key, m.link.brings])).toEqual([[w.east, undefined]]);
    expect(items.filter((i) => i.kind === "thing").length).toBe(w.items.filter((i) => i.kind === "thing").length);
    const third: Thing = { key: `${W}.mid`, kind: "thing", world: W, name: "Mid", kinds: [w.place], fields: [] };
    const more = addToGroup([...w.items, third], W, third.key, w.group, w.town).items;
    expect(collapseNestedGroup(more, W, w.valley, broughtByGroupIn(more, W, w.valley, w.west)!, [w.west])).toBeNull();
  });
});

describe("putting back what was left out (owner, 1 Dec: \"won't be moved back in\")", () => {
  it("adding an item a group had left out puts it back in", async () => {
    const { effectiveMembers, excludeFromGroup } = await import("../src/world/groups");
    const w = world();
    const left = excludeFromGroup(w.items, w.valley, w.east, true); // brought in by Zweibrücken, then left out
    expect(effectiveMembers(left, W, w.valley).map((m) => m.thing.key)).not.toContain(w.east);
    const back = addToGroup(left, W, w.east, w.group, w.valley);
    expect(back.problem).toBeUndefined();
    expect(effectiveMembers(back.items, W, w.valley).map((m) => m.thing.key)).toContain(w.east);
  });
});

describe("what one member brings, even if another brings it too (owner, 1 Dec)", () => {
  it("lists all of Zweibrücken's members though one also came in another way", async () => {
    const { effectiveMembers } = await import("../src/world/groups");
    const w = world();
    const both = addToGroup(w.items, W, w.east, w.group, w.valley).items; // the east bank in directly too
    expect(effectiveMembers(both, W, w.valley, w.town).map((m) => m.thing.key).sort()).toEqual([w.east, w.west].sort());
  });
});
