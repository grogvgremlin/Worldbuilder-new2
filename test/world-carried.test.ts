// Running totals on a journey (owner, 11 Dec): "speed could take weariness at the previous time slice as
// a factor which is in itself calculated based on prior moving time"; ringfenced to what the journey's
// models read. src/world/carried.ts, worked by src/world/journeys.ts.
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25 (40 in all).
import { describe, expect, it } from "vitest";
import type { Item, Journey, Model, Thing } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { carriedAtTime, workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelProblems, modelsIn, newModel } from "../src/world/models";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;

function world() {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const thing = (name: string): Thing => ({ key: key(name), kind: "thing", world: W, name: name[0].toUpperCase() + name.slice(1), kinds: [place], fields: [] });
  let items: Item[] = [...start, ...["averheim", "kleindorf", "hof", "streissen", "bob"].map(thing)];
  const road = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const stops = ["averheim", "kleindorf", "hof", "streissen"];
  const links: string[] = [];
  [10, 5, 25].forEach((length, i) => {
    const made = join(items, W, key(stops[i]), road, key(stops[i + 1]));
    items = setLinkValue(made.items, made.link!, "length", String(length));
    links.push(made.link!);
  });
  items = addReadyMadeModels(items, W);
  const model = (name: string) => modelsIn(items, W).find((m) => m.name === name)!.key;
  const journey = (modelName: string, extra: Partial<Journey> = {}): Journey => ({ what: key("bob"), places: stops.map(key), links, model: model(modelName), ...extra });
  return { get items() { return items; }, set items(v) { items = v; }, model, journey };
}

// Values are kept by the model carrying them.
const WEARY = (w: ReturnType<typeof world>) => w.model("Weariness, carried");

describe("running totals", () => {
  it("weariness grows while moving and the speed reads it: 10t − t²/2 = 40, t = 10 − √20", () => {
    const w = world();
    const result = workOutJourney(w.items, w.journey("Speed, slowed by weariness"));
    expect(result.carried.plan.map((p) => p.name)).toEqual(["weariness"]);
    expect(result.end).toBeCloseTo(10 - Math.sqrt(20), 1);
    expect(result.carried.end![WEARY(w)]).toBeCloseTo(result.end!, 1); // gained 1 per unit time
    // At Kleindorf (10 along: 10t − t²/2 = 10, t = 10 − √80).
    const kleindorf = result.carried.at.find((a) => a.place === key("kleindorf"))!;
    expect(kleindorf.arrived![WEARY(w)]).toBeCloseTo(10 - Math.sqrt(80), 1);
    expect(carriedAtTime(result, 1)![WEARY(w)]).toBeCloseTo(1, 1);
  });

  it("is ringfenced: not carried when no model on the journey reads it", () => {
    const w = world();
    const result = workOutJourney(w.items, w.journey("Speed"));
    expect(result.carried.plan).toEqual([]);
    expect(result.carried.end).toEqual({});
  });

  it("rest at a place takes it away while waiting (−weariness / recovery: e^−2 left after 2 units)", () => {
    const w = world();
    const result = workOutJourney(w.items, w.journey("Speed, slowed by weariness", { stops: [{ place: key("hof"), wait: "2" }] }));
    const hof = result.carried.at.find((a) => a.place === key("hof"))!;
    expect(hof.left![WEARY(w)] / hof.arrived![WEARY(w)]).toBeCloseTo(Math.exp(-2), 2);
  });

  it("a value can be set on arriving at a place, on the journey", () => {
    const w = world();
    const result = workOutJourney(w.items, w.journey("Speed, slowed by weariness", { stops: [{ place: key("hof"), carried: [{ input: "weariness", value: "0" }] }] }));
    expect(result.carried.at.find((a) => a.place === key("hof"))!.arrived![WEARY(w)]).toBe(0);
  });

  it("an arriving formula reads the place: a toll at Kleindorf comes off the purse", () => {
    const w = world();
    const money: Model = { ...newModel(w.items, W, "Purse"), measure: "carried", carries: "money", start: "purse", rate: "0", arriving: "money - toll", inputs: [{ name: "purse", default: "20" }, { name: "toll", default: "0" }] };
    // A speed that reads money (so it's carried): faster with money in hand, a little.
    const brisk: Model = { ...newModel([...w.items, money], W, "Brisk"), measure: "length", rate: "speed + money / 1000", inputs: [{ name: "speed", default: "10" }] };
    w.items = [...w.items, money, brisk].map((i) => (i.key === key("kleindorf") ? { ...(i as Thing), fields: [{ field: "toll", value: "3" }] } : i));
    const result = workOutJourney(w.items, { ...w.journey("Speed"), model: brisk.key });
    expect(result.carried.at.find((a) => a.place === key("kleindorf"))!.arrived![money.key]).toBe(17);
    expect(result.carried.end![money.key]).toBe(17);
  });

  it("a model reading a name nothing carries is flagged and stops there", () => {
    const w = world();
    w.items = w.items.filter((i) => !(i.kind === "model" && i.name === "Weariness, carried"));
    const result = workOutJourney(w.items, w.journey("Speed, slowed by weariness"));
    expect(result.flags.find((f) => f.level === "break")?.why).toMatch(/reads weariness, which isn't an input, and no model on the journey gives it/);
    expect(result.end).toBeUndefined();
  });

  it("a carried model's own checks", () => {
    const w = world();
    const m: Model = { ...newModel(w.items, W, "X"), measure: "carried", rate: "gold" , inputs: [] };
    expect(modelProblems(m)).toEqual(["Give the value a name (weariness, money): other models read it by that name.", "A formula reads gold, which isn't an input, a running total or what a travel model gives: add it below."]);
    expect(modelProblems({ ...m, carries: "money", rate: "-money / 10 + weariness" }, ["weariness"])).toEqual([]);
  });
});

// Owner, 13 Dec: "a running total can read the slice's output - I don't want to limit this to speed".
// Each slice: the speed from weariness at its start, then weariness changed over it reading that speed.
describe("a running total reads what the slice gives", () => {
  const tiringWithSpeed = (w: ReturnType<typeof world>, rate: string, extra: Partial<Model> = {}) => {
    w.items = w.items.map((i) => (i.key === WEARY(w) ? { ...(i as Model), rate, ...extra } : i));
  };

  it("weariness grows with speed, which weariness slows: w = 10(1 − e^−t/10), 100(1 − e^−t/10) = 40", () => {
    const w = world();
    tiringWithSpeed(w, "speed / 10");
    const result = workOutJourney(w.items, w.journey("Speed, slowed by weariness"));
    expect(result.flags.filter((f) => f.level !== "info")).toEqual([]);
    const t = -10 * Math.log(0.6);
    expect(result.end).toBeCloseTo(t, 1);
    expect(result.carried.end![WEARY(w)]).toBeCloseTo(4, 1);
  });

  it("reads the output by its own name, not only speed", () => {
    const w = world();
    const speed = w.model("Speed, slowed by weariness");
    w.items = w.items.map((i) => (i.key === speed ? { ...(i as Model), output: "pace" } : i));
    tiringWithSpeed(w, "pace / 10");
    const result = workOutJourney(w.items, w.journey("Speed, slowed by weariness"));
    expect(result.flags.filter((f) => f.level !== "info")).toEqual([]);
    expect(result.end).toBeCloseTo(-10 * Math.log(0.6), 1);
  });

  it("standing still, the speed reads 0 while waiting", () => {
    const w = world();
    tiringWithSpeed(w, "speed / 10", { waiting: "1 + speed" });
    const result = workOutJourney(w.items, w.journey("Speed, slowed by weariness", { stops: [{ place: key("hof"), wait: "2" }] }));
    const hof = result.carried.at.find((a) => a.place === key("hof"))!;
    expect(hof.left![WEARY(w)] - hof.arrived![WEARY(w)]).toBeCloseTo(2, 2);
  });
});

describe("the model card on a running total reading the slice", () => {
  it("speed is known to a running total when a travel model gives it; not to a travel model", () => {
    const w = world();
    const weary = { ...(w.items.find((i) => i.key === WEARY(w)) as Model), rate: "speed / 10" };
    expect(modelProblems(weary, [], ["speed"])).toEqual([]);
    expect(modelProblems(weary, [], []).join()).toMatch(/reads speed, which isn't an input, a running total or what a travel model gives/);
  });
});
