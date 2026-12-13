// Changes per time or distance, and what persists (owner, 13 Dec): "The feature values also need to have a
// format of flat or per something else (eg time)"; "Acceleration should be possible"; "Each variable
// probably gets an optional persists flag as a default (weariness gets alleviated) and each instance gets
// the option to change that (the magic marshes give you a boost inside but then you revert)"; "It's on the
// feature"; "fix() may need to be treated as a basis not an abs number if we need memory".
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25; Speed's default 10.
import { describe, expect, it } from "vitest";
import type { Item, Journey, KindField, Model, Thing } from "../src/items/items";
import { linkKindsIn, newFeature, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn, newModel } from "../src/world/models";
import { activateFeature, setFeatureValue } from "../src/world/features";
import { readModifier } from "../src/world/modifiers";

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
  return { get items() { return items; }, links, put, add, journey };
}

const took = (r: ReturnType<typeof workOutJourney>, n: number) => r.legs[n].end! - r.legs[n].start!;

describe("reading how a value applies", () => {
  it("per time or distance, persists or here only", () => {
    expect(readModifier("+1 per hour")).toEqual({ op: "add", n: 1, per: "time" });
    expect(readModifier("*0.9 per mile here only")).toEqual({ op: "multiply", n: 0.9, per: "distance", persists: false });
    expect(readModifier("fix(0) persists")).toEqual({ op: "replace", n: 0, persists: true });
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

describe("what persists", () => {
  it("speed gained that persists goes on to the next stretch", () => {
    const w = world();
    w.put(w.links[0], "Downhill", { speed: "+1 per time persists" });
    const r = workOutJourney(w.items, w.journey());
    const t0 = -10 + Math.sqrt(120);
    expect(took(r, 0)).toBeCloseTo(t0, 3);
    expect(took(r, 1)).toBeCloseTo(5 / (10 + t0), 3);
  });

  it("a fix that persists is the new basis from there on", () => {
    const w = world();
    w.put(w.links[0], "Bad road", { speed: "fix(4) persists" });
    const r = workOutJourney(w.items, w.journey());
    expect(took(r, 0)).toBeCloseTo(2.5, 6);
    expect(took(r, 1)).toBeCloseTo(1.25, 6);
  });

  // Weariness carried: 1 a unit while moving.
  // A speed that reads weariness (at 0 × it, not slowed), so weariness is carried.
  function weary(rate = "10 + 0 * weariness") {
    const w = world();
    const carried = w.add({ ...newModel(w.items, W, "Weariness"), measure: "carried", carries: "weariness", rate: "1", inputs: [] });
    const top = w.add({ ...newModel(w.items, W, "Weary speed"), rate, inputs: [] });
    const journey = () => ({ ...w.journey({ models: [top.key, carried.key] }), model: top.key });
    return { w, journey };
  }
  const wearyAt = (r: ReturnType<typeof workOutJourney>, n: number) => {
    const p = r.carried.plan[0];
    return r.carried.at.find((a) => a.index === n)?.arrived?.[p.key];
  };

  it("a carried value persists by default: a flat change once, a change per time as it goes", () => {
    const { w, journey } = weary();
    w.put(w.links[0], "Climb", { weariness: "+2" });
    w.put(w.links[1], "Steep", { weariness: "+1 per time" });
    const r = workOutJourney(w.items, journey());
    expect(r.carried.plan).toHaveLength(1);
    expect(wearyAt(r, 1)).toBeCloseTo(3, 6); // +2, then 1 unit moving
    expect(wearyAt(r, 2)).toBeCloseTo(4, 6); // 0.5 units at 2 a unit
  });

  it("an inn sets it back on arriving; the marsh's change is only read there", () => {
    const { w, journey } = weary("10 - weariness");
    w.put(key("kleindorf"), "Inn", { weariness: "fix(0)" });
    w.put(w.links[1], "Marsh", { weariness: "-10 here only" });
    const r = workOutJourney(w.items, journey());
    expect(wearyAt(r, 1)).toBeCloseTo(0, 6); // the inn
    // On the marsh he reads weariness 10 lower: faster than 10; what's carried on isn't changed.
    expect(took(r, 1)).toBeLessThan(0.5);
    expect(wearyAt(r, 2)).toBeCloseTo(took(r, 1), 3);
  });
});
