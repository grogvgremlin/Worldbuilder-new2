// Ranges on the traveller's values (owner, 20 Dec; build log "20 Dec: ranges on the traveller's values"):
// any of the traveller's own values written "5-10" is read at a pace chosen leg by leg: as fast as it can
// (the default), or no faster than it needs; the all-fastest and all-slowest ends shown for comparison.
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25 (40 in all); Speed reads speed.
import { describe, expect, it } from "vitest";
import type { Feature, Item, Journey, Thing } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { inputValue } from "../src/world/journey-inputs";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn } from "../src/world/models";
import { atPace, rangeIn, travellerRanges, withPace } from "../src/world/ranges";
import { linkOf } from "../src/world/lookups";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;
const stops = ["averheim", "kleindorf", "hof", "streissen"];

function world(speed = "5-10") {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const thing = (name: string, fields: Thing["fields"] = []): Thing => ({ key: key(name), kind: "thing", world: W, name, kinds: [place], fields });
  let items: Item[] = [...start, ...stops.map((n) => thing(n)), thing("bob", [{ field: "speed", value: speed }])];
  const road = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const links: string[] = [];
  [10, 5, 25].forEach((length, i) => {
    const made = join(items, W, key(stops[i]), road, key(stops[i + 1]));
    items = setLinkValue(made.items, made.link!, "length", String(length));
    links.push(made.link!);
  });
  items = addReadyMadeModels(items, W);
  const model = modelsIn(items, W).find((m) => m.name === "Speed")!;
  const gate: Feature = { key: `${W}.feature.toll`, kind: "feature", world: W, form: "feature", name: "Toll gate", on: ["items", "connectors"], fields: [], openWhen: "t >= 3" };
  items = [...items, gate];
  return {
    get items() { return items; },
    links, model,
    gateAt(name: string) {
      items = items.map((i) => (i.key === key(name) ? ({ ...(i as Thing), features: [gate.key] }) : i));
    },
    journey: (extra: Partial<Journey> = {}): Journey => ({ places: stops.map(key), links, what: key("bob"), model: model.key, ...extra }),
  };
}

describe("ranges on the traveller's values", () => {
  it("reads a range, low end first, in several spellings", () => {
    expect(rangeIn("3-5")).toEqual([3, 5]);
    expect(rangeIn("3 – 5")).toEqual([3, 5]);
    expect(rangeIn("3 to 5")).toEqual([3, 5]);
    expect(rangeIn("3..5")).toEqual([3, 5]);
    expect(rangeIn("5-3")).toEqual([3, 5]);
    expect(rangeIn("0.5-1.5 miles")).toEqual([0.5, 1.5]);
    expect(rangeIn("4")).toBeUndefined();
    expect(rangeIn("-3")).toBeUndefined();
    expect(rangeIn("2020-12-20")).toBeUndefined();
    expect(atPace([3, 5], 0.5)).toBe(4);
  });

  it("any of the traveller's fields, not only speed", () => {
    const w = world();
    expect(travellerRanges(w.items, key("bob"))).toEqual([{ field: "speed", range: [5, 10] }]);
  });

  it("an input reads the range at the journey's pace, the high end with none set, and says so", () => {
    const w = world();
    const link = linkOf(w.items, w.links[0])!;
    const input = { name: "speed" };
    const top = inputValue(w.items, w.journey(), link, "from to", input)!;
    expect(top.value).toBe(10);
    expect(top.range).toEqual([5, 10]);
    expect(inputValue(w.items, withPace(w.journey(), 0), link, "from to", input)!.value).toBe(5);
    expect(inputValue(w.items, withPace(w.journey(), 0.2), link, "from to", input)!.value).toBe(6);
  });

  it("as fast as it can (the default), with the all-fastest and all-slowest ends to compare", () => {
    const w = world();
    const r = workOutJourney(w.items, w.journey());
    expect(r.end).toBeCloseTo(4);
    expect(r.ranges?.compare.fastest).toBeCloseTo(4);
    expect(r.ranges?.compare.slowest).toBeCloseTo(8);
    expect(r.ranges?.paces).toEqual([1, 1, 1]);
  });

  it("the fast end is whichever end makes the leg shorter (a range read as a slowness)", () => {
    const w = world("0.1-0.2");
    // Rate = 10 / slowness: the low end is the fast one.
    const items = w.items.map((i) => (i.key === w.model.key ? { ...i, rate: "10 / base_speed" } : i)) as Item[];
    const r = workOutJourney(items, w.journey());
    expect(r.ranges?.paces).toEqual([0, 0, 0]);
    expect(r.end).toBeCloseTo(0.4);
  });

  it("no faster than it needs: slows before a toll gate it would wait at, and ends no later", () => {
    const w = world();
    w.gateAt("hof");
    const fast = workOutJourney(w.items, w.journey());
    expect(fast.end).toBeCloseTo(5.5); // at Hof at 1.5, waits until 3, then 2.5
    const r = workOutJourney(w.items, w.journey({ rangeRule: "needed" }));
    expect(r.end).toBeCloseTo(5.5, 2);
    // The first leg is taken slowly (speed 5: at Kleindorf at 2), the second just fast enough to reach the
    // gate as it opens (5 in 1: speed 5), the last as fast as it can.
    expect(r.ranges!.paces[0]).toBeCloseTo(0, 2);
    expect(r.ranges!.paces[1]).toBeCloseTo(0, 2);
    expect(r.ranges!.paces[2]).toBe(1);
    expect(r.nodes[2].block?.until.waited ?? 0).toBeCloseTo(0, 2);
    expect(r.ranges?.compare.slowest).toBeCloseTo(8);
  });

  it("no ranges: nothing added to the result", () => {
    const w = world("10");
    const r = workOutJourney(w.items, w.journey({ rangeRule: "needed" }));
    expect(r.end).toBeCloseTo(4);
    expect(r.ranges).toBeUndefined();
  });

  it("a range set on the journey (a leg's, the trip's) is read at the pace too", () => {
    const w = world("10");
    const r = workOutJourney(w.items, w.journey({ values: [{ input: "base_speed", value: "5-10" }] }));
    expect(r.ranges?.compare.slowest).toBeCloseTo(8);
    expect(r.legs[0].inputs.find((v) => v.input === "base_speed")?.range).toEqual([5, 10]);
    const leg = workOutJourney(w.items, w.journey({ stretches: [{ link: w.links[2], values: [{ input: "base_speed", value: "5 to 10" }] }] }));
    expect(leg.ranges?.compare.slowest).toBeCloseTo(6.5); // 1 + 0.5 + 25/5
  });

  it("a range anywhere else is read as its first number, flagged", () => {
    const w = world("10");
    const items = w.items.map((i) => (i.key === w.links[0] ? { ...i, fields: [...((i as { fields?: unknown[] }).fields ?? []), { field: "speed", value: "4-8" }] } : i)) as Item[];
    const bare = { ...w.journey(), what: undefined };
    const r = workOutJourney(items, bare);
    expect(r.ranges).toBeUndefined();
    expect(r.legs[0].inputs.find((v) => v.input === "base_speed")?.value).toBe(4);
    expect(r.flags.some((f) => f.level === "warn" && f.why.includes(`base_speed "4-8" (the connector) is read as 4: only what moves and the values set on the journey can be ranges.`))).toBe(true);
  });
});
