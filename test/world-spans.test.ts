// Spans (owner, 13 Dec): something along a connector can run to a point, not just sit at one: "it can
// measure to a sat on or a distance point"; "adding something at 35% on a 33% paved road shouldn't assume
// the past value is wrong". Its features act on the part it covers. Build log "13 Dec: modifiers at every
// level, variables on features, persistence, spans".
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25; Speed's default 10.
import { describe, expect, it } from "vitest";
import type { AlongEntry, Feature, Item, Journey, Link, LinkKind, Thing } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn } from "../src/world/models";
import { addAlong, changeAlong, removeAlong } from "../src/world/along";
import { linkOf } from "../src/world/lookups";
import { measuresAlong, positionFlags, rangesToDraw, spanOnStretch } from "../src/world/positions";
import { characteristicsOf, featuresOnStretch } from "../src/world/journey-inputs";
import { keepPlaceChoices, keepSpansAt } from "../src/world/spans";
import { promoteAlong } from "../src/world/along-promote";
import { sitsOn } from "../src/world/positions";
import { alongOf } from "../src/world/along";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;
const stops = ["averheim", "kleindorf", "hof", "streissen"];

function world() {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const thing = (name: string): Thing => ({ key: key(name), kind: "thing", world: W, name, kinds: [place], fields: [] });
  let items: Item[] = [...start, ...stops.map(thing)];
  const road = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const links: string[] = [];
  [10, 5, 25].forEach((length, i) => {
    const made = join(items, W, key(stops[i]), road, key(stops[i + 1]));
    items = setLinkValue(made.items, made.link!, "length", String(length));
    links.push(made.link!);
  });
  items = addReadyMadeModels(items, W);
  const mud: Feature = { key: `${W}.feature.mud`, kind: "feature", world: W, form: "feature", name: "Mud", sitsOn: true, sitsAs: "range", fields: [{ name: "speed" }] };
  const inn: Feature = { key: `${W}.feature.inn`, kind: "feature", world: W, form: "feature", name: "Inn", sitsOn: true, fields: [{ name: "rest" }] };
  items = [...items, mud, inn];
  const speed = modelsIn(items, W).find((m) => m.name === "Speed")!;
  return {
    get items() { return items; },
    set items(next: Item[]) { items = next; },
    links,
    // Something along the first connector, measured from Averheim.
    along(entry: { feature?: string; text?: string; at?: string; to?: string; toAt?: string; speed?: string }) {
      const made = addAlong(items, links[0], {
        ...(entry.feature ? { feature: entry.feature } : { text: entry.text ?? "Bell" }),
        measuredFrom: key("averheim"),
        ...(entry.at ? { fields: [{ field: "length", value: entry.at }] } : {}),
        // to: an anchor it runs to; toAt: a distance from Averheim (where its start is measured from).
        ...(entry.to ? { end: { from: entry.to } } : {}),
        ...(entry.toAt ? { end: { from: key("averheim"), fields: [{ field: "length", value: entry.toAt }] } } : {}),
        ...(entry.speed ? { values: [{ field: "speed", value: entry.speed }] } : {}),
      });
      items = made.items;
      return made.key;
    },
    mud: mud.key,
    inn: inn.key,
    journey: (extra: Partial<Journey> = {}): Journey => ({ places: stops.map(key), links, model: speed.key, ...extra }),
    back: (): Journey => ({ places: [key("kleindorf"), key("averheim")], links: [links[0]], model: speed.key }),
  };
}

const took = (r: ReturnType<typeof workOutJourney>, n: number) => r.legs[n].end! - r.legs[n].start!;
// Where an entry is along a whole, by length.
const placedAt = (items: Item[], whole: string, k: string) => measuresAlong(items, W, whole).find((m) => m.field === "length")?.sitting.find((s) => s.link.key === k)?.at;
const first = (w: ReturnType<typeof world>) => linkOf(w.items, w.links[0])!;

describe("a span along a connector", () => {
  it("mud from 2 to 6: half speed there only", () => {
    const w = world();
    const k = w.along({ feature: w.mud, at: "2", toAt: "6", speed: "*0.5" });
    expect(spanOnStretch(w.items, W, first(w), k)).toEqual({ from: 0.2, to: 0.6 });
    const r = workOutJourney(w.items, w.journey());
    expect(took(r, 0)).toBeCloseTo(0.2 + 0.8 + 0.4, 2);
    expect(took(r, 1)).toBeCloseTo(0.5, 6); // not on the next stretch
    for (const i of w.items.filter((i) => i.kind === "link")) expect(ItemSchema.safeParse(i).success).toBe(true);
  });

  it("the same travelled the other way", () => {
    const w = world();
    w.along({ feature: w.mud, at: "2", toAt: "6", speed: "*0.5" });
    expect(took(workOutJourney(w.items, w.back()), 0)).toBeCloseTo(1.4, 2);
  });

  it("acts on part of it, not on the connector's value as a whole", () => {
    const w = world();
    w.along({ feature: w.mud, at: "2", toAt: "6", speed: "*0.5" });
    expect(featuresOnStretch(w.items, first(w)).map((f) => f.where)).toEqual(["along part of it (20% to 60%)"]);
    expect(characteristicsOf(w.items, first(w), "from to").find((c) => c.name === "speed")).toBeUndefined();
  });

  it("one covering it all is as anything along it", () => {
    const w = world();
    w.along({ feature: w.mud, at: "0", toAt: "10", speed: "*0.5" });
    expect(featuresOnStretch(w.items, first(w))[0].span).toBeUndefined();
    expect(took(workOutJourney(w.items, w.journey()), 0)).toBeCloseTo(2, 6);
  });
});

describe("where a span ends", () => {
  it("to something on the road: it follows it", () => {
    const w = world();
    const bell = w.along({ text: "The Bell", at: "6" });
    const k = w.along({ feature: w.mud, at: "2", to: bell, speed: "*0.5" });
    expect(spanOnStretch(w.items, W, first(w), k)).toEqual({ from: 0.2, to: 0.6 });
    w.items = changeAlong(w.items, bell, {});
    const moved = w.items.map((i) => (i.kind === "link" && i.key === w.links[0] ? { ...i, along: i.along!.map((e) => (e.text === "The Bell" ? { ...e, fields: [{ field: "length", value: "8" }] } : e)) } : i));
    expect(spanOnStretch(moved, W, linkOf(moved, w.links[0])!, k)).toEqual({ from: 0.2, to: 0.8 });
    expect(took(workOutJourney(moved, w.journey()), 0)).toBeCloseTo(0.2 + 1.2 + 0.2, 2);
  });

  it("to an end of the connector", () => {
    const w = world();
    const k = w.along({ feature: w.mud, at: "5", to: key("kleindorf"), speed: "*0.5" });
    expect(spanOnStretch(w.items, W, first(w), k)).toEqual({ from: 0.5, to: 1 });
  });

  // Owner, 15 Dec: "the top options [are] the other things that the now loose item was indirectly anchored
  // to so it doesn't change position".
  it("its end taken away: re-anchored to what that was measured from, where it is, unflagged", () => {
    const w = world();
    const bell = w.along({ text: "The Bell", at: "6" });
    const k = w.along({ feature: w.mud, at: "2", to: bell, speed: "*0.5" });
    w.items = removeAlong(keepSpansAt(w.items, bell), bell);
    expect(alongOf(w.items, w.links[0]).find((e) => e.feature)?.end).toEqual({ from: key("averheim"), towards: key("kleindorf"), fields: [{ field: "length", value: "6" }] });
    expect(spanOnStretch(w.items, W, first(w), k)).toEqual({ from: 0.2, to: 0.6 });
    expect(positionFlags(w.items, W).filter((f) => f.level !== "info")).toEqual([]);
  });

  it("taken away after it moved: where it was last, not where it was first chosen", () => {
    const w = world();
    const bell = w.along({ text: "The Bell", at: "6" });
    const k = w.along({ feature: w.mud, at: "2", to: bell, speed: "*0.5" });
    const moved = w.items.map((i) => (i.kind === "link" && i.key === w.links[0] ? { ...i, along: i.along!.map((e) => (e.text === "The Bell" ? { ...e, fields: [{ field: "length", value: "8" }] } : e)) } : i));
    const gone = removeAlong(keepSpansAt(moved, bell), bell);
    expect(alongOf(gone, w.links[0]).find((e) => e.feature)?.end?.fields).toEqual([{ field: "length", value: "8" }]);
    expect(spanOnStretch(gone, W, linkOf(gone, w.links[0])!, k)).toEqual({ from: 0.2, to: 0.8 });
  });

  it("a distance end never moves: something added at 35% leaves a 33% end where it is", () => {
    const w = world();
    const k = w.along({ feature: w.mud, at: "0", toAt: "33%", speed: "*0.5" });
    const before = spanOnStretch(w.items, W, first(w), k);
    w.along({ feature: w.inn, at: "35%" });
    expect(spanOnStretch(w.items, W, first(w), k)).toEqual(before);
    expect(before!.to).toBeCloseTo(0.33, 9);
  });
});

describe("a span along a road", () => {
  it("runs over two of its stretches: each takes its part", () => {
    const w = world();
    const road: Thing = { key: key("old road"), kind: "thing", world: W, name: "Old road", kinds: [], fields: [] };
    w.items = [...w.items.map((i) => (i.kind === "link" && w.links.slice(0, 2).includes(i.key) ? { ...i, partOf: [road.key] } : i)), road];
    const made = addAlong(w.items, road.key, { feature: w.mud, measuredFrom: key("averheim"), fields: [{ field: "length", value: "8" }], end: { fields: [{ field: "length", value: "4" }] }, values: [{ field: "speed", value: "*0.5" }] });
    w.items = made.items;
    expect(spanOnStretch(w.items, W, first(w), made.key)).toEqual({ from: 0.8, to: 1 });
    const second = spanOnStretch(w.items, W, linkOf(w.items, w.links[1])!, made.key)!;
    expect(second.from).toBe(0);
    expect(second.to).toBeCloseTo(0.4, 9);
    expect(spanOnStretch(w.items, W, linkOf(w.items, w.links[2])!, made.key)).toBeNull();
    const r = workOutJourney(w.items, w.journey());
    const route = (n: number) => r.legs.filter((l) => l.route === n).reduce((t, l) => t + l.end! - l.start!, 0);
    expect(route(0)).toBeCloseTo(0.8 + 0.4, 2);
    expect(route(1)).toBeCloseTo(0.4 + 0.3, 2);
  });
});

describe("spans on the journey", () => {
  it("split at a point part way: each leg takes its part of the range, which never splits", () => {
    const w = world();
    w.along({ text: "The Bell", at: "4" });
    w.along({ feature: w.mud, at: "2", toAt: "6", speed: "*0.5" });
    const r = workOutJourney(w.items, w.journey({ splitAll: true }));
    const first = r.legs.filter((l) => l.route === 0);
    expect(first.map((l) => l.share)).toEqual([[0, 0.4], [0.4, 1]]); // at the Bell; a range never splits (owner, 13 Dec)
    expect(first.reduce((n, l) => n + l.end! - l.start!, 0)).toBeCloseTo(1.4, 2);
  });

  it("a change to speed is only in it, persists or not (owner, 15 Dec)", () => {
    const w = world();
    w.along({ feature: w.mud, at: "5", toAt: "10", speed: "+5 persists" });
    const r = workOutJourney(w.items, w.journey());
    expect(took(r, 0)).toBeCloseTo(0.5 + 5 / 15, 2);
    expect(took(r, 1)).toBeCloseTo(0.5, 2); // not carried on
  });

  it("a change per time counts from entering it", () => {
    const w = world();
    w.along({ feature: w.mud, at: "5", toAt: "10", speed: "+1 per time" });
    const r = workOutJourney(w.items, w.journey());
    expect(took(r, 0)).toBeCloseTo(0.5 + (-10 + Math.sqrt(110)), 2); // 10t + t²/2 = 5 from there
  });
});

// The owner's marshes (13 Dec), on a road: Averheim 0 – Kleindorf 10 – Hof 15 – Streissen 40, a toll house
// at 3 and a bridge at 6.
describe("where a range ends: the owner's marshes", () => {
  function road() {
    const w = world();
    const road: Thing = { key: key("old road"), kind: "thing", world: W, name: "Old road", kinds: [], fields: [] };
    w.items = [...w.items.map((i) => (i.kind === "link" && w.links.includes(i.key) ? { ...i, partOf: [road.key] } : i)), road];
    const put = (entry: Parameters<typeof addAlong>[2]) => {
      const made = addAlong(w.items, road.key, entry);
      w.items = made.items;
      return made.key;
    };
    const len = (v: string) => [{ field: "length", value: v }];
    const toll = put({ text: "Toll house", measuredFrom: key("averheim"), fields: len("3") });
    const bridge = put({ text: "Bridge", measuredFrom: key("averheim"), fields: len("6") });
    // A marsh: from its start, to its end; where it runs on each of the three stretches.
    const marsh = (start: { from: string; at: string }, end: AlongEntry["end"]) => {
      const k = put({ feature: w.mud, measuredFrom: start.from, fields: len(start.at), end, values: [{ field: "speed", value: "*0.5" }] });
      return w.links.map((l) => spanOnStretch(w.items, W, linkOf(w.items, l)!, k));
    };
    return { w, road, toll, bridge, marsh, len, put };
  }
  const near = (got: unknown, want: ({ from: number; to: number } | null)[]) => {
    (got as ({ from: number; to: number } | null)[]).forEach((g, i) => {
      if (want[i] === null) expect(g).toBeNull();
      else {
        expect(g!.from).toBeCloseTo(want[i]!.from, 9);
        expect(g!.to).toBeCloseTo(want[i]!.to, 9);
      }
    });
  };

  it("runs from the toll house to the bridge", () => {
    const r = road();
    near(r.marsh({ from: r.toll, at: "0" }, { from: r.bridge }), [{ from: 0.3, to: 0.6 }, null, null]);
  });

  it("starts 10 miles out and runs for 10 miles", () => {
    const r = road();
    near(r.marsh({ from: key("averheim"), at: "10" }, { fields: r.len("10") }), [null, { from: 0, to: 1 }, { from: 0, to: 0.2 }]);
  });

  it("runs from the bridge for 10 miles", () => {
    const r = road();
    near(r.marsh({ from: r.bridge, at: "0" }, { fields: r.len("10") }), [{ from: 0.6, to: 1 }, { from: 0, to: 1 }, { from: 0, to: 1 / 25 }]);
  });

  it("runs for the same distance from the bridge as from the node to the bridge", () => {
    const r = road();
    near(r.marsh({ from: r.bridge, at: "0" }, { towards: key("averheim"), away: true, fields: r.len("100%") }), [{ from: 0.6, to: 1 }, { from: 0, to: 0.4 }, null]);
  });

  it("runs from the bridge to halfway between here (Streissen) and Kleindorf", () => {
    const r = road();
    near(r.marsh({ from: r.bridge, at: "0" }, { from: key("streissen"), towards: key("kleindorf"), fields: r.len("50%") }), [{ from: 0.6, to: 1 }, { from: 0, to: 1 }, { from: 0, to: 10 / 25 }]);
  });

  it("runs from the bridge to halfway between the bridge and Kleindorf; or to the next point along", () => {
    const r = road();
    near(r.marsh({ from: r.bridge, at: "0" }, { towards: key("kleindorf"), fields: r.len("50%") }), [{ from: 0.6, to: 0.8 }, null, null]);
    near(r.marsh({ from: r.bridge, at: "0" }, { towards: "@next", fields: r.len("50%") }), [{ from: 0.6, to: 0.8 }, null, null]);
  });

  it("follows its anchors: the bridge moved, both ends go with it", () => {
    const r = road();
    const k = r.put({ feature: r.w.mud, measuredFrom: r.bridge, fields: r.len("0"), end: { towards: key("kleindorf"), fields: r.len("50%") } });
    const moved = r.w.items.map((i) => (i.key === r.road.key && i.kind === "thing" ? { ...i, along: i.along!.map((e) => (e.text === "Bridge" ? { ...e, fields: r.len("8") } : e)) } : i));
    near([spanOnStretch(moved, W, linkOf(moved, r.w.links[0])!, k)], [{ from: 0.8, to: 0.9 }]);
  });

  it("its anchors taken away: both ends re-anchored to what they were measured from, where they are", () => {
    const r = road();
    const k = r.put({ feature: r.w.mud, measuredFrom: r.toll, fields: r.len("0"), end: { from: r.bridge } });
    const gone = removeAlong(keepSpansAt(removeAlong(keepSpansAt(r.w.items, r.toll), r.toll), r.bridge), r.bridge);
    near([spanOnStretch(gone, W, linkOf(gone, r.w.links[0])!, k)], [{ from: 0.3, to: 0.6 }]);
    const e = alongOf(gone, r.road.key).find((x) => x.feature)!;
    expect([e.measuredFrom, e.fields, e.end?.from, e.end?.fields]).toEqual([key("averheim"), r.len("3"), key("averheim"), r.len("6")]);
    expect(positionFlags(gone, W).filter((f) => f.level !== "info")).toEqual([]);
  });

  it("through a chain: the ford from the Bell, the Bell from the toll house; the Bell goes, the ford is from the toll house, the distances added", () => {
    const r = road();
    const bell = r.put({ text: "The Bell", measuredFrom: r.toll, fields: r.len("2") }); // at 5
    const ford = r.put({ text: "Ford", measuredFrom: bell, fields: r.len("4") }); // at 9
    expect(keepPlaceChoices(r.w.items, W, r.road.key, ford).map((c) => c.from)).toEqual([r.toll, key("averheim")]); // the rest of the chain, keeping it in place
    const gone = removeAlong(keepSpansAt(r.w.items, bell), bell);
    const e = alongOf(gone, r.road.key).find((x) => x.text === "Ford")!;
    expect([e.measuredFrom, e.fields]).toEqual([r.toll, r.len("6")]);
    expect(placedAt(gone, r.road.key, ford)).toBeCloseTo(9, 9);
  });

  it("nothing left in the chain: from the nearer end, a share as a share (15% from x … 35/65 from one end)", () => {
    const r = road();
    const ford = r.put({ text: "Ford", measuredFrom: key("kleindorf"), fields: r.len("15%"), towards: key("streissen") }); // 10 + 0.15 × 30 = 14.5 of 40
    const ferry = r.put({ text: "Ferry", measuredFrom: key("hof"), fields: r.len("10"), towards: key("streissen") }); // 25 of 40
    let items = keepSpansAt(r.w.items, key("kleindorf"));
    items = keepSpansAt(items, key("hof"));
    const e = alongOf(items, r.road.key);
    const f = e.find((x) => x.text === "Ford")!;
    expect([f.measuredFrom, f.towards, f.fields]).toEqual([key("averheim"), key("streissen"), r.len("36.25%")]);
    const g = e.find((x) => x.text === "Ferry")!;
    expect([g.measuredFrom, g.towards, g.fields]).toEqual([key("streissen"), key("averheim"), r.len("15")]);
    expect(placedAt(items, r.road.key, ford)).toBeCloseTo(14.5, 9);
    expect(placedAt(items, r.road.key, ferry)).toBeCloseTo(25, 9);
  });

  it("neither (no lengths): measured past where it was, flagged yellow until an anchor is chosen", () => {
    const r = road();
    const bell = r.put({ text: "The Bell", measuredFrom: key("kleindorf"), fields: r.len("2") });
    const ford = r.put({ text: "Ford", measuredFrom: bell, fields: r.len("3") });
    const bare = r.w.items.map((i) => (i.kind === "link" && r.w.links.includes(i.key) ? { ...i, fields: [] } : i));
    const gone = removeAlong(keepSpansAt(bare, bell), bell);
    const e = alongOf(gone, r.road.key).find((x) => x.text === "Ford")!;
    expect(e.lost).toBe("length 3 past where The Bell was");
    const flags = positionFlags(gone, W).filter((f) => f.why.includes("past where"));
    expect(flags.map((f) => f.level)).toEqual(["warn"]);
    expect(alongOf(changeAlong(gone, ford, { measuredFrom: key("kleindorf") }), r.road.key).find((x) => x.text === "Ford")!.lost).toBeUndefined();
  });
});

describe("point or range", () => {
  it("is set on the feature: a point feature's entry has no range, whatever end it has", () => {
    const w = world();
    const k = w.along({ feature: w.inn, at: "2", toAt: "6" });
    expect(spanOnStretch(w.items, W, first(w), k)).toBeNull();
  });

  it("a description says for itself; a description range is a note: placed, but nothing on the journey", () => {
    const w = world();
    const made = addAlong(w.items, w.links[0], { text: "the boggy bit", range: true, measuredFrom: key("averheim"), fields: [{ field: "length", value: "2" }], end: { fields: [{ field: "length", value: "4" }] } });
    expect(spanOnStretch(made.items, W, linkOf(made.items, w.links[0])!, made.key)).toEqual({ from: 0.2, to: 0.6 });
    expect(featuresOnStretch(made.items, linkOf(made.items, w.links[0])!)).toEqual([]);
  });

  it("as first built (#280): an end in `to` or `toFields` still reads", () => {
    const w = world();
    const made = addAlong(w.items, w.links[0], { feature: w.mud, measuredFrom: key("averheim"), fields: [{ field: "length", value: "2" }], toFields: [{ field: "length", value: "6" }] });
    expect(spanOnStretch(made.items, W, linkOf(made.items, w.links[0])!, made.key)).toEqual({ from: 0.2, to: 0.6 });
  });
});

// Owner, 13 Dec: "If it's over the whole connection then don't draw it" … "The related case is the same -
// don't draw." One with an end somewhere is drawn on every connection it's on.
describe("which ranges are drawn", () => {
  const onRoad = (end: string) => {
    const w = world();
    const road: Thing = { key: key("old road"), kind: "thing", world: W, name: "Old road", kinds: [], fields: [] };
    w.items = [...w.items.map((i) => (i.kind === "link" && w.links.includes(i.key) ? { ...i, partOf: [road.key] } : i)), road];
    const made = addAlong(w.items, road.key, { feature: w.mud, measuredFrom: key("averheim"), fields: [{ field: "length", value: "0" }], end: { fields: [{ field: "length", value: end }] } });
    w.items = made.items;
    return { w, k: made.key, drawn: rangesToDraw(w.items, W, w.links.map((l) => linkOf(w.items, l)!)) };
  };
  it("one over part of the road: on each connection it touches, whole middles too", () => {
    const { w, k, drawn } = onRoad("20");
    expect(drawn.get(w.links[0])?.get(k)).toEqual({ from: 0, to: 1 });
    expect(drawn.get(w.links[1])?.get(k)).toEqual({ from: 0, to: 1 });
    const last = drawn.get(w.links[2])?.get(k)!;
    expect(last.from).toBe(0);
    expect(last.to).toBeCloseTo(0.2, 9);
  });
  it("one over the whole of every connection it's on: not drawn", () => {
    const { w, k, drawn } = onRoad("40");
    expect(w.links.map((l) => spanOnStretch(w.items, W, linkOf(w.items, l)!, k))).toEqual([{ from: 0, to: 1 }, { from: 0, to: 1 }, { from: 0, to: 1 }]);
    expect([...drawn.values()].every((m) => m.size === 0)).toBe(true);
  });
  it("one whose end isn't known: not drawn", () => {
    const w = world();
    const k = w.along({ feature: w.mud });
    expect(rangesToDraw(w.items, W, [first(w)]).size).toBe(0);
    expect(spanOnStretch(w.items, W, first(w), k)).not.toBeNull();
  });
});

// Owner, 13 Dec: "size on an item... fine, let's roll with your suggestion when it comes to the marsh": an
// item sitting along can be a range; promoting a range entry keeps it one.
describe("the marsh as an item", () => {
  const marsh = () => {
    const w = world();
    const road: Thing = { key: key("old road"), kind: "thing", world: W, name: "Old road", kinds: [], fields: [] };
    const sits: LinkKind = { key: `${W}.link-kind.sits`, kind: "link-kind", world: W, name: "sits on", direction: "one-way", hierarchy: "none", strictness: "warn" };
    w.items = [...w.items.map((i) => (i.kind === "link" && w.links.includes(i.key) ? { ...i, partOf: [road.key] } : i)), road, sits];
    const bridge = addAlong(w.items, road.key, { text: "Bridge", measuredFrom: key("averheim"), fields: [{ field: "length", value: "6" }] });
    const made = addAlong(bridge.items, road.key, { feature: w.mud, text: "Black Fen", measuredFrom: key("averheim"), fields: [{ field: "length", value: "2" }], end: { from: bridge.key }, values: [{ field: "speed", value: "*0.5" }] });
    w.items = made.items;
    return { w, road: road.key, sits: sits.key, bridge: bridge.key, entry: made.key };
  };
  const fen = (items: Item[]) => items.find((i): i is Thing => i.kind === "thing" && i.name === "Black Fen")!;

  it("promoted, it's still a range: the same part of the road, the same journey, no split", () => {
    const m = marsh();
    const before = workOutJourney(m.w.items, m.w.journey({ splitAll: true }));
    const done = promoteAlong(m.w.items, W, m.entry, m.sits);
    expect(done.problem).toBeUndefined();
    const sat = sitsOn(done.items, W, fen(done.items).key)[0] as Link;
    expect([sat.range, sat.rangeEnd]).toEqual([true, { from: m.bridge }]);
    expect(spanOnStretch(done.items, W, linkOf(done.items, m.w.links[0])!, sat.key)).toEqual({ from: 0.2, to: 0.6 });
    expect(sat.beside).toBeUndefined();
    const besideDone = promoteAlong(changeAlong(m.w.items, m.entry, { beside: true }), W, m.entry, m.sits);
    expect((sitsOn(besideDone.items, W, fen(besideDone.items).key)[0] as Link).beside).toBe(true); // stays beside
    const after = workOutJourney(done.items, m.w.journey({ splitAll: true }));
    expect(after.legs.map((l) => l.share)).toEqual(before.legs.map((l) => l.share)); // split at the bridge only
    expect(after.legs.map((l) => l.end! - l.start!).reduce((a, b) => a + b)).toBeCloseTo(before.legs.map((l) => l.end! - l.start!).reduce((a, b) => a + b), 6);
    expect(featuresOnStretch(done.items, linkOf(done.items, m.w.links[0])!).find((f) => f.name === "Black Fen")?.span).toEqual({ from: 0.2, to: 0.6 });
    for (const i of done.items) expect(ItemSchema.safeParse(i).success).toBe(true);
  });

  it("its anchor taken away: it ends where it was, re-anchored to what the bridge was measured from", () => {
    const m = marsh();
    const done = promoteAlong(m.w.items, W, m.entry, m.sits).items;
    const gone = removeAlong(keepSpansAt(done, m.bridge), m.bridge);
    const sat = sitsOn(gone, W, fen(gone).key)[0] as Link;
    expect(sat.rangeEnd).toEqual({ from: key("averheim"), towards: key("streissen"), fields: [{ field: "length", value: "6" }] });
    expect(spanOnStretch(gone, W, linkOf(gone, m.w.links[0])!, sat.key)).toEqual({ from: 0.2, to: 0.6 });
    expect(positionFlags(gone, W).filter((f) => f.level !== "info")).toEqual([]);
  });
});

// Owner, 13 Dec: "a tick which is 'sits off' or 'sits alongside' … The marshes may be a point of interest that
// run for 4 miles along the road, but the main route goes along a causeway."
describe("beside it, not on it", () => {
  it("a range beside: placed as ever, but its features don't act on the way", () => {
    const w = world();
    const plain = workOutJourney(w.items, w.journey());
    const k = w.along({ feature: w.mud, at: "2", toAt: "6", speed: "*0.5" });
    const muddy = workOutJourney(w.items, w.journey());
    w.items = changeAlong(w.items, k, { beside: true });
    const beside = workOutJourney(w.items, w.journey());
    expect(took(muddy, 0)).toBeGreaterThan(took(plain, 0));
    expect(took(beside, 0)).toBeCloseTo(took(plain, 0), 9);
    expect(spanOnStretch(w.items, W, first(w), k)).toEqual({ from: 0.2, to: 0.6 });
    expect(featuresOnStretch(w.items, first(w)).map((f) => f.name)).not.toContain("Mud");
  });

  it("a point beside: never a stop, its features not read", () => {
    const w = world();
    const k = w.along({ feature: w.inn, text: "The Bell", at: "4" });
    expect(workOutJourney(w.items, w.journey({ splitAll: true })).legs.filter((l) => l.route === 0)).toHaveLength(2);
    w.items = changeAlong(w.items, k, { beside: true });
    expect(workOutJourney(w.items, w.journey({ splitAll: true })).legs.filter((l) => l.route === 0)).toHaveLength(1);
    expect(featuresOnStretch(w.items, first(w)).map((f) => f.name)).not.toContain("The Bell");
  });

  it("an item beside (the marsh as an item, by the causeway): the same", () => {
    const w = world();
    const road: Thing = { key: key("old road"), kind: "thing", world: W, name: "Old road", kinds: [], fields: [] };
    const sits: LinkKind = { key: `${W}.link-kind.sits`, kind: "link-kind", world: W, name: "sits on", direction: "one-way", hierarchy: "none", strictness: "warn" };
    w.items = [...w.items.map((i) => (i.kind === "link" && w.links.includes(i.key) ? { ...i, partOf: [road.key] } : i)), road, sits];
    const plain = workOutJourney(w.items, w.journey());
    const made = addAlong(w.items, road.key, { feature: w.mud, text: "Black Fen", measuredFrom: key("averheim"), fields: [{ field: "length", value: "2" }], end: { fields: [{ field: "length", value: "4" }] }, values: [{ field: "speed", value: "*0.5" }] });
    let items = promoteAlong(made.items, W, made.key, sits.key).items;
    const fen = items.find((i): i is Thing => i.kind === "thing" && i.name === "Black Fen")!;
    const sat = sitsOn(items, W, fen.key)[0] as Link;
    expect(took(workOutJourney(items, w.journey()), 0)).toBeGreaterThan(took(plain, 0));
    items = items.map((i) => (i.key === sat.key ? { ...i, beside: true } : i)) as Item[];
    expect(took(workOutJourney(items, w.journey()), 0)).toBeCloseTo(took(plain, 0), 9);
    for (const i of items) expect(ItemSchema.safeParse(i).success).toBe(true);
  });
});

// Owner, 15 Dec: "Agreed, yellow flag, whole connection": a range that can't be placed acts over the whole
// connection it starts on, and says so in yellow; a point that can't be placed stays information.
describe("a range that can't be placed", () => {
  it("is flagged yellow, saying it acts over the whole connection", () => {
    const w = world();
    const road: Thing = { key: key("old road"), kind: "thing", world: W, name: "Old road", kinds: [], fields: [] };
    w.items = [...w.items.map((i) => (i.kind === "link" && w.links.includes(i.key) ? { ...i, partOf: [road.key], fields: [] } : i)), road];
    w.items = addAlong(w.items, road.key, { feature: w.mud, measuredFrom: key("kleindorf"), towards: key("streissen"), fields: [{ field: "length", value: "35%" }], end: { fields: [{ field: "length", value: "50%" }] } }).items;
    const flags = positionFlags(w.items, W).filter((f) => f.why.includes("can't be placed"));
    expect(flags.length).toBeGreaterThan(0);
    expect(flags[0].level).toBe("warn");
    expect(flags[0].why).toContain("acts over the whole connection");
  });
});

// Owner, 15 Dec: "If there's no anchor then arrange around the middle of the connection".
describe("a range with no anchor at its start", () => {
  const unanchored = (end: { field: string; value: string }[], fraction?: boolean) => {
    const w = world();
    const made = addAlong(w.items, w.links[0], { feature: w.mud, end: { fields: end, ...(fraction ? { fraction: true } : {}) }, values: [{ field: "speed", value: "*0.5" }] });
    w.items = made.items;
    return { w, k: made.key };
  };
  it("4 miles long on a 10-mile connection: centred, 3 to 7", () => {
    const { w, k } = unanchored([{ field: "length", value: "4" }]);
    const span = spanOnStretch(w.items, W, first(w), k)!;
    expect(span.from).toBeCloseTo(0.3, 9);
    expect(span.to).toBeCloseTo(0.7, 9);
    expect(took(workOutJourney(w.items, w.journey()), 0)).toBeCloseTo(0.6 + 4 / 5, 2);
    expect(positionFlags(w.items, W).filter((f) => f.level !== "info")).toEqual([]);
  });
  it("a share likewise: 40% of it, 30% to 70%", () => {
    const { w, k } = unanchored([{ field: "length", value: "40%" }]);
    const span = spanOnStretch(w.items, W, first(w), k)!;
    expect(span.from).toBeCloseTo(0.3, 9);
    expect(span.to).toBeCloseTo(0.7, 9);
  });
});

// Owner, 15 Dec: "include the beside fix": a range drawn beside keeps one side for its whole length, from
// where it starts; the Diagram is told where a range runs against the connection it's on.
describe("which way a range runs on a connection", () => {
  it("from mile 5 back to mile 2: against the connection", () => {
    const w = world();
    const k = w.along({ feature: w.mud, at: "5", toAt: "2" });
    expect(spanOnStretch(w.items, W, first(w), k)).toEqual({ from: 0.2, to: 0.5, back: true });
    const ahead = world();
    const j = ahead.along({ feature: ahead.mud, at: "2", toAt: "5" });
    expect(spanOnStretch(ahead.items, W, first(ahead), j)).toEqual({ from: 0.2, to: 0.5 });
  });
});
