// World: a journey on a set route, worked out from a model (owner, 9 Dec). The worked map of
// spec/research/propagation-first-principles.md §4: Averheim → Kleindorf 10 mi → Hof 5 mi →
// Streissen 25 mi (40 in all), setting off at day 0; the arrival table of §5; the input order of §7;
// sections worked out in route order, carrying time forward (§6).
import { describe, expect, it } from "vitest";
import { ModelInput, type Item, type Journey, type Model, type Thing } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { addReadyMadeModels, modelProblems, modelsIn, positionAt, workOutJourney, newModel, dayWords } from "../src/world/journeys";
import { readBack, readFormula, workOut } from "../src/world/formula";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;

function world(lengths: (number | undefined)[] = [10, 5, 25]) {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const thing = (name: string): Thing => ({ key: key(name), kind: "thing", world: W, name: name[0].toUpperCase() + name.slice(1), kinds: [place], fields: [] });
  let items: Item[] = [...start, ...["averheim", "kleindorf", "hof", "streissen", "bob", "bessie"].map(thing)];
  const road = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const stops = ["averheim", "kleindorf", "hof", "streissen"];
  const links: string[] = [];
  for (let i = 0; i < 3; i++) {
    const made = join(items, W, key(stops[i]), road, key(stops[i + 1]));
    items = made.items;
    if (lengths[i] !== undefined) items = setLinkValue(items, made.link!, "length", `${lengths[i]} miles`);
    links.push(made.link!);
  }
  items = addReadyMadeModels(items, W);
  const model = (name: string) => modelsIn(items, W).find((m) => m.name === name)!.key;
  const journey = (modelName: string, extra: Partial<Journey> = {}): Journey => ({ what: key("bob"), places: stops.map(key), links, model: model(modelName), ...extra });
  return { get items() { return items; }, set items(v) { items = v; }, links, road, model, journey };
}

const arrivals = (items: Item[], j: Journey) => workOutJourney(items, j).arrivals.slice(1).map((a) => (a.time === undefined ? undefined : Math.round(a.time * 100) / 100));

describe("the formula", () => {
  it("reads, works out and reads back", () => {
    const f = readFormula("max(lowest, start - drop * floor(t))").formula!;
    expect(workOut(f, { lowest: 6, start: 12, drop: 2, t: 1.5 })).toBe(10);
    expect(readBack("speed × mud", { speed: 30, mud: 0.8 })).toBe("speed 30 × mud 0.8");
  });

  it("says what's wrong", () => {
    expect(readFormula("speed *").problem).toMatch(/ends too soon/);
    expect(readFormula("wobble(2)").problem).toMatch(/no function called wobble/);
    expect(readFormula("2 ? 3").problem).toMatch(/can't read "\?"/);
  });
});

describe("the simple models (§5's table)", () => {
  it("1. two places a day", () => {
    const w = world();
    expect(arrivals(w.items, w.journey("Places per day"))).toEqual([0.5, 1, 1.5]);
  });

  it("2. ten miles a day, read at whole days", () => {
    const w = world();
    const result = workOutJourney(w.items, w.journey("Distance per day"));
    expect(result.arrivals.slice(1).map((a) => dayWords(result, a.time!))).toEqual(["day 1", "in day 2", "day 4"]);
  });

  it("3. a speed of ten a day", () => {
    const w = world();
    expect(arrivals(w.items, w.journey("Speed"))).toEqual([1, 1.5, 4]);
  });

  it("4. 12 down to 6 a day, losing 2 a day: stepped and continuous", () => {
    const w = world();
    expect(arrivals(w.items, w.journey("Weariness, stepped"))).toEqual([0.83, 1.3, 4.67]);
    expect(arrivals(w.items, w.journey("Weariness, continuous"))).toEqual([0.9, 1.42, 5.17]);
  });
});

describe("where he is", () => {
  it("is worked out at any time, along the stretch", () => {
    const w = world();
    const result = workOutJourney(w.items, w.journey("Speed"));
    expect(positionAt(w.items, result, 0).text).toBe("At Averheim, setting off.");
    expect(positionAt(w.items, result, 2).text).toBe("5 from Hof towards Streissen.");
    expect(positionAt(w.items, result, 9).text).toBe("At Streissen: arrived day 4.");
  });

  it("with whole days, where he was at the end of the day", () => {
    const w = world();
    const result = workOutJourney(w.items, w.journey("Distance per day"));
    expect(positionAt(w.items, result, 2.9).text).toBe("5 from Hof towards Streissen.");
  });

  it("waits at a place before going on (a change of horses)", () => {
    const w = world();
    const j = w.journey("Speed", { stops: [{ place: key("kleindorf"), wait: "0.25" }] });
    expect(arrivals(w.items, j)).toEqual([1, 1.75, 4.25]);
    expect(positionAt(w.items, workOutJourney(w.items, j), 1.1).text).toBe("At Kleindorf, waiting.");
  });
});

describe("where each value comes from (§7)", () => {
  it("the first found wins: stretch, network type, trip, transport, moved, connector, default", () => {
    const w = world();
    let items = w.items;
    const speedOf = (j: Journey) => workOutJourney(items, j).legs[0].inputs.find((v) => v.input === "speed");
    expect(speedOf(w.journey("Speed"))).toMatchObject({ value: 10, from: "default" });
    items = setLinkValue(items, w.links[0], "speed", "8");
    expect(speedOf(w.journey("Speed"))).toMatchObject({ value: 8, from: "connector" });
    items = items.map((i) => (i.key === key("bob") ? { ...(i as Thing), fields: [{ field: "speed", value: "9" }] } : i));
    expect(speedOf(w.journey("Speed"))).toMatchObject({ value: 9, from: "moved" });
    items = items.map((i) => (i.key === key("bessie") ? { ...(i as Thing), fields: [{ field: "speed", value: "30" }] } : i));
    // Hans may be older, but it doesn't matter if he's on horseback.
    expect(speedOf(w.journey("Speed", { transport: key("bessie") }))).toMatchObject({ value: 30, from: "transport" });
    expect(speedOf(w.journey("Speed", { transport: key("bessie"), values: [{ input: "speed", value: "20" }] }))).toMatchObject({ value: 20, from: "trip" });
    expect(speedOf(w.journey("Speed", { values: [{ input: "speed", value: "20" }], networks: [{ networkType: w.road, values: [{ input: "speed", value: "15" }] }] }))).toMatchObject({ value: 15, from: "network" });
    expect(speedOf(w.journey("Speed", { networks: [{ networkType: w.road, values: [{ input: "speed", value: "15" }] }], stretches: [{ link: w.links[0], values: [{ input: "speed", value: "5" }] }] }))).toMatchObject({ value: 5, from: "stretch" });
  });

  it("an input can read a field of another name", () => {
    const w = world();
    const own = newModel(w.items, W, "Horse", { rate: "pace", inputs: [{ name: "pace", reads: ["travel speed"] }] });
    w.items = [...w.items.map((i) => (i.key === key("bessie") ? { ...(i as Thing), fields: [{ field: "travel speed", value: "30 miles a day" }] } : i)), own];
    expect(arrivals(w.items, { ...w.journey("Speed"), model: own.key, transport: key("bessie") })).toEqual([0.33, 0.5, 1.33]);
  });

  it("an input can read several fields, the first found (moving pace, then walking pace)", () => {
    const w = world();
    const own = newModel(w.items, W, "Pace", { rate: "pace", inputs: [{ name: "pace", reads: ["moving pace", "walking pace"] }] });
    w.items = [...w.items.map((i) => (i.key === key("bob") ? { ...(i as Thing), fields: [{ field: "Walking pace", value: "10" }] } : i)), own];
    expect(arrivals(w.items, { ...w.journey("Speed"), model: own.key })).toEqual([1, 1.5, 4]);
    expect(workOutJourney(w.items, { ...w.journey("Speed"), model: own.key }).legs[0].inputs.find((v) => v.input === "pace")).toMatchObject({ from: "moved", field: "walking pace" });
    w.items = w.items.map((i) => (i.key === key("bob") ? { ...(i as Thing), fields: [{ field: "Walking pace", value: "10" }, { field: "moving pace", value: "5" }] } : i));
    expect(arrivals(w.items, { ...w.journey("Speed"), model: own.key })).toEqual([2, 3, 8]);
    // As first written, one name: through the schema, and as saved before (not upgraded on loading).
    expect(ModelInput.parse({ name: "pace", reads: "travel speed" }).reads).toEqual(["travel speed"]);
    const saved = { ...own, inputs: [{ name: "pace", reads: "walking pace" as unknown as string[] }] };
    w.items = [...w.items.filter((i) => i.key !== own.key), saved];
    expect(arrivals(w.items, { ...w.journey("Speed"), model: own.key })).toEqual([1, 1.5, 4]);
  });

  it("a stretch can have its own model (horse from Kleindorf), carrying time forward", () => {
    const w = world();
    const j = w.journey("Speed", { stretches: [w.links[1], w.links[2]].map((link) => ({ link, values: [{ input: "speed", value: "30" }] })) });
    expect(arrivals(w.items, j)).toEqual([1, 1.17, 2]);
  });

  it("a length given on the journey wins over the connector's (facts can be overridden trip by trip)", () => {
    const w = world();
    const j = w.journey("Speed", { stretches: [{ link: w.links[0], values: [{ input: "length", value: "20" }] }] });
    expect(arrivals(w.items, j)).toEqual([2, 2.5, 5]);
  });
});

describe("flags", () => {
  it("a missing length stops him there; places per day goes on without one", () => {
    const w = world([10, undefined, 25]);
    expect(arrivals(w.items, w.journey("Speed"))).toEqual([1, undefined, undefined]);
    expect(workOutJourney(w.items, w.journey("Speed")).flags.some((f) => f.level === "break" && /no length/.test(f.why))).toBe(true);
    expect(arrivals(w.items, w.journey("Places per day"))).toEqual([0.5, 1, 1.5]);
  });

  it("a gap in the route is flagged and he stops", () => {
    const w = world();
    const j = { ...w.journey("Speed"), links: [w.links[0], "", w.links[2]] };
    const result = workOutJourney(w.items, j);
    expect(result.end).toBeUndefined();
    expect(result.flags.some((f) => /a gap/.test(f.why))).toBe(true);
    expect(positionAt(w.items, result, 3).text).toBe("Not known after Kleindorf.");
  });

  it("a value from the model's default is flagged as information", () => {
    const w = world();
    expect(workOutJourney(w.items, w.journey("Speed")).flags.filter((f) => f.level === "info" && /assumed/.test(f.why))).toHaveLength(3);
  });

  it("a rate of 0 never arrives", () => {
    const w = world();
    expect(arrivals(w.items, w.journey("Speed", { values: [{ input: "speed", value: "0" }] }))).toEqual([undefined, undefined, undefined]);
  });
});

describe("a model of the owner's own", () => {
  it("its problems: a name that isn't an input, a formula that can't be read", () => {
    const m = (rate: string): Model => newModel([], W, "Mine", { rate, inputs: [{ name: "speed" }] });
    expect(modelProblems(m("speed * mud"))).toEqual(["The formula reads mud, which isn't an input: add it below."]);
    expect(modelProblems(m("speed * t / length"))).toEqual([]);
    expect(modelProblems(m("speed *"))[0]).toMatch(/ends too soon/);
  });

  it("the ready-made ones are added once each", () => {
    const w = world();
    expect(addReadyMadeModels(w.items, W).length).toBe(w.items.length);
  });
});

describe("building a route (nodes plus edges)", () => {
  it("from places tapped in order: the connector between each two, a gap where there's none", async () => {
    const { routeFromPlaces } = await import("../src/world/journeys");
    const w = world();
    expect(routeFromPlaces(w.items, W, [key("averheim"), key("kleindorf"), key("hof")])).toEqual({ places: [key("averheim"), key("kleindorf"), key("hof")], links: [w.links[0], w.links[1]] });
    expect(routeFromPlaces(w.items, W, [key("averheim"), key("hof")]).links).toEqual([""]);
  });

  it("from connectors tapped in order, either way round; reversed", async () => {
    const { routeFromLinks, reversedRoute } = await import("../src/world/journeys");
    const w = world();
    const there = routeFromLinks(w.items, w.links);
    expect(there.places).toEqual(["averheim", "kleindorf", "hof", "streissen"].map(key));
    const back = routeFromLinks(w.items, [...w.links].reverse());
    expect(back).toEqual(reversedRoute(there));
    expect(routeFromLinks(w.items, [w.links[0], w.links[2]]).links).toEqual([w.links[0], "", w.links[2]]);
  });
});

describe("a connector's characteristics, fed by its features (owner, 9 Dec)", () => {
  // A rest house on the first stretch: a feature with a field `speed` (numeric: added) and `inn` (new).
  async function withRestHouse() {
    const { newFeature } = await import("../src/world/world");
    const { activateFeature, setFeatureValue } = await import("../src/world/features");
    const w = world();
    const rest = newFeature(w.items, W, "Rest house", "feature", { on: ["connectors"], fields: [{ name: "speed" }, { name: "inn" }] });
    let items = activateFeature([...w.items, rest], w.links[0], rest.key).items;
    items = setFeatureValue(items, w.links[0], rest.key, "speed", "2");
    items = setFeatureValue(items, w.links[0], rest.key, "inn", "The Bell");
    w.items = items;
    return { w, rest };
  }

  it("a feature's numeric field adds to the connector's, and creates one it doesn't have", async () => {
    const { characteristicsOf } = await import("../src/world/journeys");
    const { w } = await withRestHouse();
    w.items = setLinkValue(w.items, w.links[0], "speed", "8");
    const link = w.items.find((i) => i.key === w.links[0]) as import("../src/items/items").Link;
    const chars = characteristicsOf(w.items, link, "from to");
    expect(chars.find((c) => c.name === "speed")).toMatchObject({ number: 10, parts: [{ from: "the connector", value: "8" }, { from: "Rest house", value: "2" }] });
    expect(chars.find((c) => c.name === "inn")?.value).toBe("The Bell");
  });

  it("the model reads the characteristic; switched off for the journey, the feature's part goes", async () => {
    const { w } = await withRestHouse();
    const speed = (j: Journey) => workOutJourney(w.items, j).legs[0].inputs.find((v) => v.input === "speed");
    expect(speed(w.journey("Speed"))).toMatchObject({ value: 2, from: "connector" }); // created by the rest house alone
    const id = `${w.links[0]}|${w.items.find((i) => i.kind === "feature")!.key}`;
    expect(speed(w.journey("Speed", { stretches: [{ link: w.links[0], featuresOff: [id] }] }))).toMatchObject({ value: 10, from: "default" });
  });

  it("length is found whatever its case, and on the connector's item", async () => {
    const w = world([undefined, 5, 25]);
    w.items = setLinkValue(w.items, w.links[0], "Length", "10");
    expect(arrivals(w.items, w.journey("Speed"))).toEqual([1, 1.5, 4]);
  });

  it("no length says what the connector has", () => {
    const w = world([undefined, 5, 25]);
    w.items = setLinkValue(w.items, w.links[0], "width", "3");
    expect(workOutJourney(w.items, w.journey("Speed")).flags[0].why).toMatch(/The connector has: width\./);
  });

  it("each stretch or network type can have its own transport", () => {
    const w = world();
    w.items = w.items.map((i) => (i.key === key("bessie") ? { ...(i as Thing), fields: [{ field: "speed", value: "30" }] } : i));
    const j = w.journey("Speed", { stretches: [w.links[1], w.links[2]].map((link) => ({ link, transport: key("bessie") })) });
    expect(arrivals(w.items, j)).toEqual([1, 1.17, 2]);
    expect(workOutJourney(w.items, j).legs[1].inputs.find((v) => v.input === "speed")).toMatchObject({ from: "transport", holder: key("bessie") });
    expect(arrivals(w.items, w.journey("Speed", { networks: [{ networkType: w.road, transport: key("bessie") }] }))).toEqual([0.33, 0.5, 1.33]);
  });
});
