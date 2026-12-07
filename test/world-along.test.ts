// What sits along a connector without being an item (owner, 7 Dec: "we have a connection, we have sits
// on … qualitative, potentially give a distance, until they were nominated as an item"). An entry on a
// connection, a road or a stretch: a description and, if given, a position, placed as an item sitting
// there would be. Build log "7 Dec 2026: World — sits on, along a connector".
import { describe, expect, it } from "vitest";
import type { Item, LinkKind, Thing } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { addPartOf, join, makeLinkAThing, setLinkValue } from "../src/world/links";
import { addAlong, alongName, alongOf, changeAlong, removeAlong, setAlongValue } from "../src/world/along";
import { measuresAlong, sittersOnStretch } from "../src/world/positions";
import { flagsIn } from "../src/world/kinds";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;

function world() {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const roadKind = { key: `${W}.kind.road`, kind: "thing-kind" as const, world: W, name: "Road", fields: [] };
  const thing = (name: string, kinds = [place]): Thing => ({ key: key(name), kind: "thing", world: W, name, kinds, fields: [] });
  let items: Item[] = [...start, roadKind, ...["kleindorf", "heideck", "averheim"].map((n) => thing(n)), thing("aver", [roadKind.key])];
  const adjacent = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const route: LinkKind = { key: `${W}.link-kind.route`, kind: "link-kind", world: W, name: "route", reverseName: "part of", direction: "one-way", hierarchy: "links", endsDiffer: true, expectsFrom: [adjacent], expectsTo: [roadKind.key] };
  items = [...items, route];
  const first = join(items, W, key("kleindorf"), adjacent, key("heideck"));
  items = setLinkValue(first.items, first.link!, "distance", "10 miles");
  const second = join(items, W, key("heideck"), adjacent, key("averheim"));
  items = setLinkValue(second.items, second.link!, "distance", "12 miles");
  return { items, first: first.link!, second: second.link!, adjacent };
}
const distance = (items: Item[], whole: string) => measuresAlong(items, W, whole).find((m) => m.field === "distance")!;

describe("something along a single connection", () => {
  it("a description with no distance: on it, not placed, and not an item", () => {
    const w = world();
    const made = addAlong(w.items, w.first, { text: "Fergie's toll house" });
    expect(alongOf(made.items, w.first).map((e) => e.text)).toEqual(["Fergie's toll house"]);
    expect(alongName(made.items, made.key)).toBe("Fergie's toll house");
    expect(made.items.filter((i) => i.kind === "thing").length).toBe(w.items.filter((i) => i.kind === "thing").length);
    for (const i of made.items.filter((i) => i.kind === "link")) expect(ItemSchema.safeParse(i).success).toBe(true);
    const s = distance(made.items, w.first).sitting.find((x) => x.place === made.key)!;
    expect(s.stretch).toBeUndefined();
    expect(s.flag).toBeUndefined();
  });

  it("with a distance from an end: placed on the connection, and on the Diagram at its share", () => {
    const w = world();
    const made = addAlong(w.items, w.first, { text: "Fergie's toll house", measuredFrom: key("heideck") });
    const items = setAlongValue(made.items, made.key, "distance", "4");
    const s = distance(items, w.first).sitting.find((x) => x.place === made.key)!;
    expect(s.at).toBe(6); // 4 back from Heideck, the far end
    expect(sittersOnStretch(items, W, items.find((i) => i.key === w.first) as never).map((x) => [x.place, x.share])).toEqual([[made.key, 0.6]]);
  });

  it("past the end is flagged, by its description", () => {
    const w = world();
    const made = addAlong(w.items, w.first, { text: "Old mill" });
    const items = setAlongValue(made.items, made.key, "distance", "15");
    expect(flagsIn(items, W).some((f) => f.level === "warn" && f.why.startsWith("Old mill is past the end"))).toBe(true);
  });

  it("changed and removed; what was measured from it goes back to the start", () => {
    const w = world();
    const a = addAlong(w.items, w.first, { text: "Shrine" });
    const b = addAlong(a.items, w.first, { text: "Well", measuredFrom: a.key });
    let items = changeAlong(b.items, a.key, { text: "Shrine of Taal" });
    expect(alongOf(items, w.first).map((e) => e.text)).toEqual(["Shrine of Taal", "Well"]);
    items = removeAlong(items, a.key);
    expect(alongOf(items, w.first)).toEqual([{ id: "2", text: "Well" }]);
    items = removeAlong(items, b.key);
    expect((items.find((i) => i.key === w.first) as { along?: unknown }).along).toBeUndefined();
  });
});

describe("something along a road or a stretch", () => {
  it("on a road: placed along the road, on the stretch it falls on", () => {
    const w = world();
    let items = addPartOf(w.items, w.first, key("aver")).items;
    items = addPartOf(items, w.second, key("aver")).items;
    const made = addAlong(items, key("aver"), { text: "Toll bridge", measuredFrom: key("kleindorf") });
    items = setAlongValue(made.items, made.key, "distance", "15");
    const s = distance(items, key("aver")).sitting.find((x) => x.place === made.key)!;
    // the road reads from Averheim (22 long): 15 from Kleindorf is 7 in, 5 past Heideck
    expect([s.at, s.stretch?.key, s.left]).toEqual([7, w.second, 5]);
  });

  it("on a plain stretch of a road: shown on the road too", () => {
    const w = world();
    let items = addPartOf(w.items, w.first, key("aver")).items;
    items = addPartOf(items, w.second, key("aver")).items;
    const made = addAlong(items, w.second, { text: "Ford", measuredFrom: key("heideck") });
    items = setAlongValue(made.items, made.key, "distance", "3");
    const s = distance(items, key("aver")).sitting.find((x) => x.place === made.key)!;
    expect([s.at, s.stretch?.key]).toEqual([9, w.second]); // 13 from Kleindorf; the road reads from Averheim
  });

  it("a stretch made an item: the link and its item share the same entries", () => {
    const w = world();
    const made = addAlong(w.items, w.first, { text: "Ford" });
    const stood = makeLinkAThing(made.items, W, w.first, []);
    expect(alongOf(stood.items, stood.thing!).map((e) => e.text)).toEqual(["Ford"]);
    const added = addAlong(stood.items, stood.thing!, { text: "Ferry" });
    expect(alongOf(added.items, w.first).map((e) => e.text)).toEqual(["Ford", "Ferry"]);
  });
});
