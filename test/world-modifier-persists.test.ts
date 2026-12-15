// Changes per time or distance, and what persists (owner, 13 Dec): "The feature values also need to have a
// format of flat or per something else (eg time)"; "Acceleration should be possible"; "Each variable
// probably gets an optional persists flag as a default (weariness gets alleviated) and each instance gets
// the option to change that (the magic marshes give you a boost inside but then you revert)"; "It's on the
// feature"; "fix() may need to be treated as a basis not an abs number if we need memory".
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25; Speed's default 10.
import { describe, expect, it } from "vitest";
import type { Item, Journey, KindField, Link, Model, Thing } from "../src/items/items";
import { linkKindsIn, newFeature, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn, newModel } from "../src/world/models";
import { activateFeature, setFeatureValue } from "../src/world/features";
import { addAlong } from "../src/world/along";
import { lastingWord, readModifier } from "../src/world/modifiers";
import { flagsIn } from "../src/world/kinds";
import { linkOf } from "../src/world/lookups";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;

function world() {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const thing = (name: string): Thing => ({ key: key(name), kind: "thing", world: W, name, kinds: [place], fields: [] });
  let items: Item[] = [...start, ...["averheim", "kleindorf", "hof", "streissen"].map(thing)];
  const road = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const stops = ["averheim", "kleindorf", "hof", "streissen"];
  const links: string[] = [];
  [10, 5, 25].forEach((length, i) => {
    const made = join(items, W, key(stops[i]), road, key(stops[i + 1]));
    items = setLinkValue(made.items, made.link!, "length", String(length));
    links.push(made.link!);
  });
  items = addReadyMadeModels(items, W);
  // A feature on a connector (or a place), with values.
  const put = (on: string, name: string, values: Record<string, string>, fields?: KindField[]) => {
    const f = newFeature(items, W, name, "feature", { on: ["connectors", "items"], fields: fields ?? Object.keys(values).map((n) => ({ name: n })) });
    items = activateFeature([...items, f], on, f.key).items;
    for (const [field, value] of Object.entries(values)) items = setFeatureValue(items, on, f.key, field, value);
  };
  const add = (m: Model) => ((items = [...items, m]), m);
  const speed = () => modelsIn(items, W).find((m) => m.name === "Speed")!;
  const journey = (extra: Partial<Journey> = {}): Journey => ({ places: stops.map(key), links, model: speed().key, ...extra });
  const swap = (f: (i: Item) => Item) => (items = items.map(f));
  const set = (next: Item[]) => (items = next);
  return { get items() { return items; }, links, put, add, swap, set, journey };
}

const took = (r: ReturnType<typeof workOutJourney>, n: number) => r.legs[n].end! - r.legs[n].start!;

describe("reading how a value applies", () => {
  it("per time or distance; persists and here only are no longer read (owner, 15 Dec), only found to be flagged", () => {
    expect(readModifier("+1 per hour")).toEqual({ op: "add", n: 1, per: "time" });
    expect(readModifier("*0.9 per mile here only")).toEqual({ op: "multiply", n: 0.9, per: "distance" });
    expect(readModifier("fix(0) persists")).toEqual({ op: "replace", n: 0 });
    expect(lastingWord("fix(0) persists")).toBe("persists");
    expect(lastingWord("*0.9 per mile here only")).toBe("here only");
    expect(lastingWord("+2")).toBeUndefined();
  });
});

describe("per time and per distance", () => {
  it("acceleration on a stretch: speed + 1 per unit of time, gone on leaving", () => {
    const w = world();
    w.put(w.links[0], "Downhill", { speed: "+1 per time" });
    const r = workOutJourney(w.items, w.journey());
    expect(took(r, 0)).toBeCloseTo(-10 + Math.sqrt(120), 3); // 10t + t²/2 = 10
    expect(took(r, 1)).toBeCloseTo(0.5, 6); // back to 10
  });

  it("per distance: speed + 1 per mile gone", () => {
    const w = world();
    w.put(w.links[0], "Downhill", { speed: "+1 per mile" });
    expect(took(workOutJourney(w.items, w.journey()), 0)).toBeCloseTo(Math.log(2), 2); // dx/dt = 10 + x
  });

  it("the field's own setting, unless the value says otherwise", () => {
    const w = world();
    w.put(w.links[0], "Downhill", { speed: "+1" }, [{ name: "speed", per: "time" }]);
    expect(took(workOutJourney(w.items, w.journey()), 0)).toBeCloseTo(-10 + Math.sqrt(120), 3);
  });
});

// Owner, 15 Dec: "either it can be read from the input or it's a base value"; whether a change lasts follows
// the value: a change to a running total changes the total, anything else is only where it's read.
describe("what lasts", () => {
  it("speed gained per time is only where it's read, persists or not: gone on the next stretch, and flagged", () => {
    const w = world();
    w.put(w.links[0], "Downhill", { speed: "+1 per time persists" });
    const r = workOutJourney(w.items, w.journey());
    expect(took(r, 0)).toBeCloseTo(-10 + Math.sqrt(120), 3);
    expect(took(r, 1)).toBeCloseTo(0.5, 6);
    expect(flagsIn(w.items, W).filter((f) => f.why.includes("no longer read"))).toHaveLength(1);
  });

  it("a feature's field still set to persists or here only, from before, is flagged", () => {
    const w = world();
    w.put(w.links[0], "Old marsh", { speed: "+1" }, [{ name: "speed", persists: false }]);
    const flags = flagsIn(w.items, W).filter((f) => f.why.includes("no longer read"));
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ level: "info" });
    expect(flags[0].why).toContain("here only");
  });

  it("a fix is only where it's read", () => {
    const w = world();
    w.put(w.links[0], "Bad road", { speed: "fix(4)" });
    const r = workOutJourney(w.items, w.journey());
    expect(took(r, 0)).toBeCloseTo(2.5, 6);
    expect(took(r, 1)).toBeCloseTo(0.5, 6);
  });

  // Weariness a running total: 1 a unit while moving (or as given).
  // A speed that reads weariness (at 0 × it, not slowed), so weariness is carried.
  function weary(rate = "10 + 0 * weariness", tiring = "1", extra: Partial<Model> = {}) {
    const w = world();
    const carried = w.add({ ...newModel(w.items, W, "Weariness"), measure: "carried", carries: "weariness", rate: tiring, inputs: [], ...extra });
    const top = w.add({ ...newModel(w.items, W, "Weary speed"), rate, inputs: [] });
    const journey = (more: Partial<Journey> = {}) => ({ ...w.journey({ models: [top.key, carried.key] }), model: top.key, ...more });
    return { w, journey };
  }
  const at = (r: ReturnType<typeof workOutJourney>, n: number) => r.carried.at.find((a) => a.index === n);
  const wearyAt = (r: ReturnType<typeof workOutJourney>, n: number) => at(r, n)?.arrived?.[r.carried.plan[0].key];

  it("a change to a running total changes the total: a flat change once, a change per time as it goes", () => {
    const { w, journey } = weary();
    w.put(w.links[0], "Climb", { weariness: "+2" });
    w.put(w.links[1], "Steep", { weariness: "+1 per time" });
    const r = workOutJourney(w.items, journey());
    expect(r.carried.plan).toHaveLength(1);
    expect(wearyAt(r, 1)).toBeCloseTo(3, 6); // +2, then 1 unit moving
    expect(wearyAt(r, 2)).toBeCloseTo(4, 6); // 0.5 units at 2 a unit
  });

  it("an inn sets it back on arriving", () => {
    const { w, journey } = weary("10 - weariness");
    w.put(key("kleindorf"), "Inn", { weariness: "fix(0)" });
    expect(wearyAt(workOutJourney(w.items, journey()), 1)).toBeCloseTo(0, 6);
  });

  // Owner, 15 Dec: "The magic marsh can be a whilst here thing though - boost of three whilst in, drop the
  // boost after exiting"; "whether the reversal is based on the residual amount of the bump or not … I think
  // it's a model flag". Weariness here wears off by itself (−weariness a unit), so the two ways differ.
  const marsh = (unwind?: "left" | "given") => [{ name: "weariness", whilstHere: true, ...(unwind ? { unwind } : {}) }];
  const fading = () => weary("10 + 0 * weariness", "-weariness");

  it("whilst here, by what's left of it (the default): on leaving, as if it never happened", () => {
    const { w, journey } = fading();
    w.put(w.links[1], "Marsh", { weariness: "+10" }, marsh());
    const r = workOutJourney(w.items, journey());
    expect(took(r, 1)).toBeCloseTo(0.5, 6);
    const inside = r.legs[1].track!.at(-1)!.carried[r.carried.plan[0].key];
    expect(inside).toBeCloseTo(10 * Math.exp(-0.5), 1); // on it: the boost, wearing off
    expect(wearyAt(r, 2)).toBeCloseTo(0, 6); // the shadow: 0 all along
  });

  it("whilst here, by the amount given: the 10 taken off again", () => {
    const { w, journey } = fading();
    w.put(w.links[1], "Marsh", { weariness: "+10" }, marsh("given"));
    expect(wearyAt(workOutJourney(w.items, journey()), 2)).toBeCloseTo(10 * Math.exp(-0.5) - 10, 1);
  });

  it("how it's undone: the model, then the event, then the network type, then the leg, then the feature's field; nearest wins", () => {
    const given = 10 * Math.exp(-0.5) - 10;
    const onModel = fading();
    onModel.w.swap((i) => (i.kind === "model" && i.name === "Weariness" ? { ...i, unwind: "given" as const } : i));
    onModel.w.put(onModel.w.links[1], "Marsh", { weariness: "+10" }, marsh());
    const { w, journey } = onModel;
    expect(wearyAt(workOutJourney(w.items, journey()), 2)).toBeCloseTo(given, 1);
    expect(wearyAt(workOutJourney(w.items, journey({ unwind: "left" })), 2)).toBeCloseTo(0, 6);
    const road = (linkOf(w.items, w.links[1]) as Link).linkKind;
    expect(wearyAt(workOutJourney(w.items, journey({ unwind: "left", networks: [{ networkType: road, unwind: "given" }] })), 2)).toBeCloseTo(given, 1);
    expect(wearyAt(workOutJourney(w.items, journey({ networks: [{ networkType: road, unwind: "given" }], stretches: [{ link: w.links[1], unwind: "left" }] })), 2)).toBeCloseTo(0, 6);
    const own = fading();
    own.w.put(own.w.links[1], "Marsh", { weariness: "+10" }, marsh("given"));
    expect(wearyAt(workOutJourney(own.w.items, own.journey({ stretches: [{ link: own.w.links[1], unwind: "left" }] })), 2)).toBeCloseTo(given, 1);
  });

  it("whilst here in a span: undone where the span ends, part way along", () => {
    const { w, journey } = weary();
    const bog = newFeature(w.items, W, "Bog", "feature", { on: ["connectors"], sitsOn: true, sitsAs: "range", fields: [{ name: "weariness", whilstHere: true, unwind: "given" }] });
    w.set([...w.items, bog]);
    w.set(addAlong(w.items, w.links[1], { feature: bog.key, measuredFrom: key("kleindorf"), towards: key("hof"), fields: [{ field: "length", value: "1" }], end: { from: key("kleindorf"), fields: [{ field: "length", value: "3" }] }, values: [{ field: "weariness", value: "+10" }] }).items);
    const r = workOutJourney(w.items, journey());
    const k = r.carried.plan[0].key;
    const near = (d: number) => r.legs[1].track!.reduce((a, b) => (Math.abs(b.done - d) < Math.abs(a.done - d) ? b : a));
    expect(near(0.4).carried[k]).toBeCloseTo(11.2, 1); // in the bog: 1.2 moving, + 10
    expect(near(0.8).carried[k]).toBeCloseTo(1.4, 1); // out again: the 10 taken off
    expect(wearyAt(r, 2)).toBeCloseTo(1.5, 6);
  });

  it("whilst here at a place: in force while there, undone on leaving", () => {
    const { w, journey } = weary();
    w.put(key("kleindorf"), "Shrine", { weariness: "-5" }, [{ name: "weariness", whilstHere: true }]);
    const r = workOutJourney(w.items, journey());
    const k = r.carried.plan[0].key;
    expect(at(r, 1)?.arrived?.[k]).toBeCloseTo(-4, 6); // 1 unit moving, then −5
    expect(at(r, 1)?.left?.[k]).toBeCloseTo(1, 6);
    expect(Object.keys(at(r, 1)!.left!).some((x) => x.startsWith("whilst@"))).toBe(false);
  });
});
