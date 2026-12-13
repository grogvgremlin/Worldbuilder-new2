// A journey's models by variable (owner, 11 Dec): "it should just be 'add another model' (so you can add
// as many as you want)"; "the number of required models/asked for models should be keyed to the input
// variables"; packages "so I don't need to load a bunch individually"; "a model which is an input to a
// top model may also require model inputs"; "the top model takes one weariness model and some other
// factor takes a different one … obviously they may also be the same".
// src/world/journey-models.ts, worked by src/world/journeys.ts.
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25 (40 in all).
import { describe, expect, it } from "vitest";
import type { Item, Journey, Model, Thing } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, missingReadyMade, modelsIn, newModel } from "../src/world/models";
import { addJourneyModel, bindJourneyModel, groupOrder, modelGroups, journeyModelKeys, journeyPool, journeyWiring, neededWires, openModels, removeJourneyModel } from "../src/world/journey-models";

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
  const model = (name: string) => modelsIn(items, W).find((m) => m.name === name)!.key;
  const journey = (names: string[], extra: Partial<Journey> = {}): Journey => ({ places: stops.map(key), links, models: names.map(model), ...extra });
  const add = (m: Model) => { items = [...items, m]; return m; };
  return { get items() { return items; }, model, journey, add };
}

// A second weariness, tiring three times as fast.
function heavy(w: ReturnType<typeof world>): Model {
  const base = w.items.find((i): i is Model => i.kind === "model" && i.name === "Weariness, carried")!;
  return w.add({ ...structuredClone(base), key: `${W}.model.heavy`, name: "Weariness, heavy", inputs: [{ name: "tiring", default: "3" }, { name: "recovery", default: "1" }] });
}

// A wait at each stop as long as the weariness read (another reader of weariness).
function restWhenWeary(w: ReturnType<typeof world>): Model {
  return w.add({ ...newModel(w.items, W, "Rest when weary"), measure: "wait", rate: "weariness / 10", inputs: [] });
}

describe("a journey's models", () => {
  it("are added to a list, as many as wanted, and the journey reads only what it needs", () => {
    const w = world();
    const j = w.journey(["Speed", "Weariness, carried"]);
    // Speed reads no weariness: it's on the list but not carried.
    expect(workOutJourney(w.items, j).carried.plan).toEqual([]);
    expect(workOutJourney(w.items, j).end).toBeCloseTo(4, 6);
    // No wait model on the list: no wait asked for.
    expect(journeyWiring(w.items, W, j).map((x) => x.variable)).toEqual(["how fast"]);
  });

  it("a speed reading weariness takes it from the weariness model on the list", () => {
    const w = world();
    const result = workOutJourney(w.items, w.journey(["Speed, slowed by weariness", "Weariness, carried"]));
    expect(result.carried.plan.map((p) => p.key)).toEqual([w.model("Weariness, carried")]);
    expect(result.end).toBeCloseTo(10 - Math.sqrt(20), 1);
  });

  it("asks for what's needed, with the models that could give it, and stops there", () => {
    const w = world();
    const j = w.journey(["Speed, slowed by weariness"]);
    const needed = neededWires(journeyWiring(w.items, W, j));
    expect(needed.map((x) => [x.readerName, x.variable])).toEqual([["Speed, slowed by weariness", "weariness"]]);
    expect(needed[0].potential.map((m) => m.name)).toEqual(["Weariness, carried"]);
    expect(workOutJourney(w.items, j).end).toBeUndefined();
    // Nothing for how fast either: asked for, with every travel model as potential.
    const none = neededWires(journeyWiring(w.items, W, w.journey([])));
    expect(none[0].variable).toBe("how fast");
    expect(none[0].potential.map((m) => m.name)).toContain("Speed");
  });

  it("a package brings its models: Speed with weariness works as the two do", () => {
    const w = world();
    const viaPackage = workOutJourney(w.items, w.journey(["Speed with weariness"]));
    const byHand = workOutJourney(w.items, w.journey(["Speed, slowed by weariness", "Weariness, carried"]));
    expect(viaPackage.end).toBe(byHand.end);
    expect(openModels(w.items, [w.model("Speed (vanilla)")]).map((m) => m.name)).toEqual(["Speed"]);
  });

  it("a package in a package opens all the way, each model once, and a loop stops", () => {
    const w = world();
    const loop = `${W}.model.loop`;
    const outer = w.add({ ...newModel(w.items, W, "Outer"), measure: "package", rate: "", inputs: [], box: { models: [w.model("Speed with weariness"), w.model("Speed"), loop] } });
    w.add({ ...newModel(w.items, W, "Loop"), key: loop, measure: "package", rate: "", inputs: [], box: { models: [outer.key, w.model("Speed")] } });
    const items = w.items;
    expect(openModels(items, [outer.key]).map((m) => m.name)).toEqual(["Speed, slowed by weariness", "Weariness, carried", "Speed"]);
  });

  it("each reader takes each value from one model: the speed one weariness, the wait another", () => {
    const w = world();
    const h = heavy(w);
    const rest = restWhenWeary(w);
    let j = w.journey(["Speed, slowed by weariness", "Weariness, carried"]);
    j = { ...j, ...addJourneyModel(w.items, j, h.key) };
    j = { ...j, ...addJourneyModel(w.items, j, rest.key) };
    // The first on the list for both, by default: one weariness carried.
    expect(workOutJourney(w.items, j).carried.plan.map((p) => p.name)).toEqual(["weariness"]);
    // The wait takes the heavy one: both carried, each its own value.
    const split = { ...j, ...bindJourneyModel(j, rest.key, "weariness", h.key) };
    const result = workOutJourney(w.items, split);
    expect(result.carried.plan.map((p) => p.key).sort()).toEqual([w.model("Weariness, carried"), h.key].sort());
    const kleindorf = result.carried.at.find((a) => a.place === key("kleindorf"))!;
    expect(kleindorf.arrived![h.key]).toBeCloseTo(3 * kleindorf.arrived![w.model("Weariness, carried")], 1);
    // The wait at Kleindorf reads the heavy weariness.
    const wait = result.nodes.find((n) => n.place === key("kleindorf"))!.wait;
    expect(wait).toBeCloseTo(kleindorf.arrived![h.key] / 10, 2);
    // Or the same for both again.
    const same = { ...split, ...bindJourneyModel(split, rest.key, "weariness", undefined) };
    expect(workOutJourney(w.items, same).carried.plan).toHaveLength(1);
  });

  it("needs go down: a weariness reading hunger asks for a hunger model, and finds it", () => {
    const w = world();
    const hungry = w.add({ ...newModel(w.items, W, "Weariness, hungry"), measure: "carried", carries: "weariness", start: "0", rate: "1 + hunger", inputs: [] });
    const hunger = w.add({ ...newModel(w.items, W, "Hunger"), measure: "carried", carries: "hunger", start: "0", rate: "1", inputs: [] });
    const j = { ...w.journey(["Speed, slowed by weariness"]), models: [w.model("Speed, slowed by weariness"), hungry.key] };
    const wires = journeyWiring(w.items, W, j);
    expect(neededWires(wires).map((x) => [x.readerName, x.variable, x.depth])).toEqual([["Weariness, hungry", "hunger", 2]]);
    expect(neededWires(wires)[0].potential.map((m) => m.key)).toEqual([hunger.key]);
    const fed = { ...j, models: [...j.models!, hunger.key] };
    const result = workOutJourney(w.items, fed);
    expect(result.carried.plan.map((p) => p.name).sort()).toEqual(["hunger", "weariness"]);
    // Hunger grows at 1, weariness at 1 + hunger: at time 1, weariness about 1.5.
    expect(result.end).toBeDefined();
  });

  it("taking a model off drops what was chosen for it", () => {
    const w = world();
    const h = heavy(w);
    let j = w.journey(["Speed, slowed by weariness", "Weariness, carried"]);
    j = { ...j, ...addJourneyModel(w.items, j, h.key) };
    j = { ...j, ...bindJourneyModel(j, w.model("Speed, slowed by weariness"), "weariness", h.key) };
    j = { ...j, ...removeJourneyModel(w.items, j, h.key) };
    expect(j.bindings).toBeUndefined();
    expect(journeyModelKeys(j)).toEqual([w.model("Speed, slowed by weariness"), w.model("Weariness, carried")]);
  });

  it("a journey saved before the list: its model and wait model, and the carried values it read", () => {
    const w = world();
    const earlier: Journey = { places: w.journey([]).places, links: w.journey([]).links, model: w.model("Speed, slowed by weariness") };
    expect(journeyPool(w.items, earlier).map((m) => m.name)).toEqual(["Speed, slowed by weariness", "Weariness, carried"]);
    expect(workOutJourney(w.items, earlier).end).toBeCloseTo(10 - Math.sqrt(20), 1);
    // Adding a model moves them onto the list.
    const moved = { ...earlier, ...addJourneyModel(w.items, earlier, w.model("Rest at stops")) };
    expect(moved.model).toBeUndefined();
    expect(moved.models).toEqual([w.model("Speed, slowed by weariness"), w.model("Weariness, carried"), w.model("Rest at stops")]);
  });
});

// The add-a-model list by group (owner, 11 Dec: "model groups as a dropdown … collect packages under
// their main purpose as well, although maybe they could fall into multiple groups").
describe("A journey's models: groups to add from", () => {
  it("puts a model under what it gives, and a package under each thing its models give and Packages", () => {
    const items = addReadyMadeModels(world().items, W);
    const named = (n: string) => modelsIn(items, W).find((m) => m.name === n)!;
    expect(modelGroups(items, named("Speed with weariness"))).toEqual(["Travel", "weariness", "Packages"]);
    expect(modelGroups(items, named("Speed (vanilla)"))).toEqual(["Travel", "Packages"]);
    const groups = [...new Set(modelsIn(items, W).flatMap((m) => modelGroups(items, m)))].sort(groupOrder);
    expect(groups[0]).toBe("Travel");
    expect(groups[groups.length - 1]).toBe("Packages");
  });
});

// The "+ Add the ready-made" buttons go once they're all there (owner, 11 Dec: it stayed after adding
// them). Earlier names ("Places per day") no longer count: the owner rebuilds (clean-up, 12 Dec).
describe("Ready-made models: what's missing", () => {
  it("is nothing once added; one renamed is missing again", () => {
    const fresh = world().items.filter((i) => i.kind !== "model"); // the test world comes with them
    expect(missingReadyMade(fresh, W).length).toBeGreaterThan(0);
    expect(missingReadyMade(addReadyMadeModels(fresh, W), W)).toEqual([]);
    const earlier = addReadyMadeModels(fresh, W).map((i) => (i.kind === "model" && i.name === "Places per unit time" ? { ...i, name: "Places per day" } : i));
    expect(missingReadyMade(earlier, W).map((m) => m.name)).toEqual(["Places per unit time"]);
  });
});

describe("a stretch broken down by unit of time (owner, 12 Dec)", () => {
  it("gives a row on setting off, at each whole unit, and on arriving, adding up to the stretch", async () => {
    const { legBreakdown } = await import("../src/world/journeys");
    const w = world();
    const result = workOutJourney(w.items, w.journey(["Speed"]));
    const leg = result.legs[0]; // 10 at 10: one unit
    const rows = legBreakdown(leg);
    expect(rows.map((r) => r.t)).toEqual([0, 1]);
    expect(rows[1].along).toBeCloseTo(10, 6);
    expect(rows[1].gone).toBeCloseTo(10, 6);
    expect(rows[0].speed).toBeCloseTo(10, 6);
    const long = legBreakdown(result.legs[2]); // 25 at 10, from 1.5 to 4
    expect(long.map((r) => Math.round(r.t * 1000) / 1000)).toEqual([1.5, 2, 3, 4]);
    expect(long.reduce((s, r) => s + (r.gone ?? 0), 0)).toBeCloseTo(25, 6);
  });
});
