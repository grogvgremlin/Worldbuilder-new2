// World: positions along a road or a stretch, and derived values (owner, 1 Dec). A place sits on a
// road (or a stretch's item) by a link with `measuredFrom`; how far is in fields matched by name to
// the stretches'. Lengths and places are derived, never stored. Flags at three levels.
// Design: design/world-structure.md §4 (measured positions; non-specific over distance), §11.
import { describe, expect, it } from "vitest";
import type { Item, Link, LinkKind, Thing } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { addPartOf, changeLink, join, makeLinkAThing, setLinkValue } from "../src/world/links";
import { measuresAlong, moveToStretch, sittersOnStretch, sittersOffStretch } from "../src/world/positions";
import { flagsIn } from "../src/world/kinds";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;

// Aver road: kleindorf –10– heideck –12– averheim –5– wurtbad (lengths given per test).
function world(lengths: (number | undefined)[] = [10, 12, 5]) {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const roadKind = { key: `${W}.kind.road`, kind: "thing-kind" as const, world: W, name: "Road", fields: [] };
  const thing = (name: string, kinds = [place]): Thing => ({ key: key(name), kind: "thing", world: W, name, kinds, fields: [] });
  let items: Item[] = [...start, roadKind, ...["kleindorf", "heideck", "averheim", "wurtbad", "mill", "shrine", "ferry"].map((n) => thing(n)), thing("aver", [roadKind.key])];
  const road = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const route: LinkKind = { key: `${W}.link-kind.route`, kind: "link-kind", world: W, name: "route", reverseName: "part of", direction: "one-way", hierarchy: "links", endsDiffer: true, expectsFrom: [road], expectsTo: [roadKind.key] };
  // "sits on": any link kind will do; a plain connection that takes any kind.
  const sits: LinkKind = { key: `${W}.link-kind.sits`, kind: "link-kind", world: W, name: "sits on", direction: "one-way", hierarchy: "none", strictness: "warn" };
  items = [...items, route, sits];
  const links: string[] = [];
  const stops = ["kleindorf", "heideck", "averheim", "wurtbad"];
  for (let i = 0; i < 3; i++) {
    const made = join(items, W, key(stops[i]), road, key(stops[i + 1]));
    items = addPartOf(made.items, made.link!, key("aver")).items;
    if (lengths[i] !== undefined) items = setLinkValue(items, made.link!, "distance", `${lengths[i]} miles`);
    links.push(made.link!);
  }
  const sit = (place: string, on: string, from: string, distance?: number | string, extra: { towards?: string; fraction?: boolean } = {}) => {
    const made = join(items, W, key(place), sits.key, on);
    items = changeLink(made.items, made.link!, { measuredFrom: key(from), ...(extra.towards ? { towards: key(extra.towards) } : {}), ...(extra.fraction ? { fraction: true } : {}) });
    if (distance !== undefined) items = setLinkValue(items, made.link!, "distance", String(distance));
    return made.link!;
  };
  return { get items() { return items; }, set items(v) { items = v; }, links, sit, place };
}

const distance = (items: Item[], whole: string) => measuresAlong(items, W, whole).find((m) => m.field === "distance")!;

describe("derived along a road", () => {
  it("each point's place and the road's length", () => {
    const w = world();
    const m = distance(w.items, key("aver"));
    expect([...m.points.values()]).toEqual([0, 10, 22, 27]);
    expect(m.length).toBe(27);
  });

  it("no length when a stretch has none; the points past it unknown", () => {
    const w = world([10, undefined, 5]);
    const m = distance(w.items, key("aver"));
    expect([...m.points.values()]).toEqual([0, 10, undefined, undefined]);
    expect(m.length).toBeUndefined();
  });

  it("one missing stretch is triangulated from the road's stated length", () => {
    const w = world([10, undefined, 5]);
    w.items = w.items.map((i) => (i.key === key("aver") ? { ...(i as Thing), fields: [{ field: "distance", value: "27" }] } : i));
    const m = distance(w.items, key("aver"));
    expect(m.lengths.get(w.links[1])).toEqual({ value: 12, derived: true });
    expect([...m.points.values()]).toEqual([0, 10, 22, 27]);
  });

  it("a stated length that disagrees is out of place (yellow)", () => {
    const w = world();
    w.items = w.items.map((i) => (i.key === key("aver") ? { ...(i as Thing), fields: [{ field: "distance", value: "30" }] } : i));
    expect(flagsIn(w.items, W).map((f) => [f.level, f.why])).toEqual([["warn", "aver: distance is 30, but its stretches add up to 27"]]);
  });
});

describe("sitting on a road", () => {
  it("falls on the stretch it's in, with how far in and how far to go", () => {
    const w = world();
    w.sit("shrine", key("aver"), "kleindorf", 11);
    const s = distance(w.items, key("aver")).sitting[0];
    expect(s.at).toBe(11);
    expect(s.stretch?.key).toBe(w.links[1]);
    expect([s.into, s.left]).toEqual([1, 11]);
  });

  it("where two stretches meet: the earlier one, at its end (round down)", () => {
    const w = world();
    w.sit("mill", key("aver"), "kleindorf", 10);
    const s = distance(w.items, key("aver")).sitting[0];
    expect(s.stretch?.key).toBe(w.links[0]);
    expect([s.into, s.left]).toEqual([10, 0]);
  });

  it("from the far end, measured back", () => {
    const w = world();
    w.sit("shrine", key("aver"), "wurtbad", 4);
    const s = distance(w.items, key("aver")).sitting[0];
    expect(s.at).toBe(23);
    expect(s.stretch?.key).toBe(w.links[2]);
  });

  it("from another item on it", () => {
    const w = world();
    w.sit("mill", key("aver"), "kleindorf", 10);
    w.sit("shrine", key("aver"), "mill", 5);
    const shrine = distance(w.items, key("aver")).sitting.find((s) => s.place === key("shrine"))!;
    expect(shrine.at).toBe(15);
  });

  it("with no distance: on the road, not placed, not flagged", () => {
    const w = world();
    w.sit("ferry", key("aver"), "kleindorf");
    expect(sittersOffStretch(w.items, W, key("aver")).map((s) => s.place)).toEqual([key("ferry")]);
    expect(flagsIn(w.items, W)).toEqual([]);
  });

  it("past the end is out of place (yellow); unplaceable for want of lengths is information", () => {
    const w = world();
    w.sit("shrine", key("aver"), "kleindorf", 40);
    expect(flagsIn(w.items, W).map((f) => f.level)).toEqual(["warn"]);
    const v = world([10, undefined, 5]);
    v.sit("shrine", key("aver"), "averheim", 2);
    expect(flagsIn(v.items, W).map((f) => f.level)).toEqual(["info"]);
  });

  it("each field on its own: distance and days", () => {
    const w = world();
    w.links.forEach((l, i) => (w.items = setLinkValue(w.items, l, "days", String([1, 2, 1][i]))));
    const link = w.sit("shrine", key("aver"), "kleindorf", 11);
    w.items = setLinkValue(w.items, link, "days", "1.5");
    const ms = measuresAlong(w.items, W, key("aver"));
    expect(ms.map((m) => m.field)).toEqual(["distance", "days"]);
    expect(ms[1].length).toBe(4);
    expect(ms[1].sitting[0].stretch?.key).toBe(w.links[1]);
  });
});

describe("sitting on a stretch's own item", () => {
  it("placed on the stretch, and along the road too", () => {
    const w = world();
    w.items = makeLinkAThing(w.items, W, w.links[1], [w.place]).items;
    const stretchItem = (w.items.find((i) => i.key === w.links[1]) as { asThing?: string }).asThing!;
    w.sit("shrine", stretchItem, "averheim", 3);
    const local = distance(w.items, stretchItem).sitting[0];
    expect(local.at).toBe(9); // 12 long, 3 back from averheim
    const onRoad = distance(w.items, key("aver")).sitting.find((s) => s.place === key("shrine"))!;
    expect(onRoad.at).toBe(19);
    const marks = sittersOnStretch(w.items, W, w.items.find((i) => i.key === w.links[1]) as never);
    expect(marks.map((m) => [m.place, m.share])).toEqual([[key("shrine"), 0.75]]);
  });
});

describe("flags at three levels", () => {
  it("red first, then yellow, then information", () => {
    const w = world([10, undefined, 5]);
    w.sit("ferry", key("aver"), "averheim", 2); // information: can't be placed
    w.items = w.items.map((i) => (i.key === key("aver") ? { ...(i as Thing), fields: [{ field: "distance", value: "3" }] } : i)); // yellow
    const gone = { key: `${W}.link.gone`, kind: "link" as const, world: W, name: "", from: key("mill"), linkKind: `${W}.link-kind.sits`, to: `${W}.thing.nowhere` }; // red
    expect(flagsIn([...w.items, gone], W).map((f) => f.level)).toEqual(["break", "warn", "info"]);
  });
});

describe("towards, and shares of the way (owner, 1 Dec)", () => {
  it("from a middle point, towards either side", () => {
    const w = world();
    w.sit("shrine", key("aver"), "heideck", 4, { towards: "kleindorf" });
    w.sit("mill", key("aver"), "heideck", 4, { towards: "averheim" });
    const m = distance(w.items, key("aver"));
    expect(m.sitting.map((s) => [s.place, s.at])).toEqual([[key("shrine"), 6], [key("mill"), 14]]);
  });

  it("50% and 1/2 are shares; 0.5 only with the fraction box ticked", () => {
    const w = world();
    w.sit("shrine", key("aver"), "heideck", "50%", { towards: "averheim" });
    w.sit("mill", key("aver"), "kleindorf", "1/2", { towards: "heideck" });
    w.sit("ferry", key("aver"), "averheim", "0.5", { towards: "heideck", fraction: true });
    const at = Object.fromEntries(distance(w.items, key("aver")).sitting.map((s) => [s.place, s.at]));
    expect(at).toEqual({ [key("shrine")]: 16, [key("mill")]: 5, [key("ferry")]: 16 });
    const v = world();
    v.sit("ferry", key("aver"), "averheim", "0.5", { towards: "heideck" });
    expect(distance(v.items, key("aver")).sitting[0].at).toBe(21.5);
  });

  it("a share between a stretch's two ends is drawn there with no lengths known", () => {
    const w = world([undefined, undefined, undefined]);
    w.sit("shrine", key("aver"), "averheim", "1/4", { towards: "heideck" });
    expect(distance(w.items, key("aver")).sitting[0].at).toBeUndefined();
    const marks = sittersOnStretch(w.items, W, w.items.find((i) => i.key === w.links[1]) as never);
    expect(marks.map((m) => m.share)).toEqual([0.75]);
  });
});

describe("on the road, or on the stretch it falls on (owner, 1 Dec)", () => {
  it("moves the position onto the stretch, made a world item, from its earlier end", () => {
    const w = world();
    const link = w.sit("shrine", key("aver"), "kleindorf", 11);
    const moved = moveToStretch(w.items, W, link);
    expect(moved.problem).toBeUndefined();
    const l = moved.items.find((i) => i.key === link) as Link;
    const stretch = moved.items.find((i) => i.key === w.links[1]) as Link;
    expect(l.to).toBe(stretch.asThing);
    expect([l.measuredFrom, l.towards, l.fields]).toEqual([key("heideck"), key("averheim"), [{ field: "distance", value: "1" }]]);
    expect(distance(moved.items, key("aver")).sitting.find((s) => s.place === key("shrine"))!.at).toBe(11);
  });

  it("not offered when it doesn't fall on one stretch", () => {
    const w = world();
    const link = w.sit("ferry", key("aver"), "kleindorf");
    expect(moveToStretch(w.items, W, link).problem).toBeDefined();
  });
});
