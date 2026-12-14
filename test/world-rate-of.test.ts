// What a travel model's output is a rate of (owner, 13 Dec: "the model has to know that speed is defined as
// len/time … where as a different model may track pathogens instead of length"). src/world/journeys.ts.
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25 (40 in all).
import { describe, expect, it } from "vitest";
import type { Item, Journey, Model, Thing } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelProblems, modelsIn, newModel } from "../src/world/models";
import { namesToHand } from "../src/world/model-lines";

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
    items = setLinkValue(items, made.link!, "infection_load", String([4, 2, 6][i]));
    links.push(made.link!);
  });
  items = addReadyMadeModels(items, W);
  const model = (name: string) => modelsIn(items, W).find((m) => m.name === name)!.key;
  const journey = (modelName: string, extra: Partial<Journey> = {}): Journey => ({ what: key("bob"), places: stops.map(key), links, model: model(modelName), ...extra });
  return { get items() { return items; }, set items(v) { items = v; }, model, journey };
}

const spread = (w: ReturnType<typeof world>, extra: Partial<Model> = {}) => {
  const m: Model = { ...newModel(w.items, W, "Spread"), measure: "length", of: "infection_load", rate: "pace", inputs: [{ name: "pace", default: "2" }], ...extra };
  w.items = [...w.items, m];
  return m;
};

describe("a travel model is a rate of a field", () => {
  it("a leg is done when the connector's amount of it is covered: 4 + 2 + 6 at 2 a unit = 6", () => {
    const w = world();
    const m = spread(w);
    const result = workOutJourney(w.items, w.journey("Spread"));
    expect(result.flags.filter((f) => f.level !== "info")).toEqual([]);
    expect(result.legs.map((l) => l.length)).toEqual([4, 2, 6]);
    expect(result.end).toBeCloseTo(6, 6);
    expect(m.of).toBe("infection_load");
  });

  it("blank is length, as every model before", () => {
    const w = world();
    spread(w, { of: undefined });
    expect(workOutJourney(w.items, w.journey("Spread")).end).toBeCloseTo(20, 6); // 40 at 2
  });

  it("missing on a connector: flagged, naming the field", () => {
    const w = world();
    spread(w, { of: "rumour" });
    const result = workOutJourney(w.items, w.journey("Spread"));
    expect(result.end).toBeUndefined();
    expect(result.flags.find((f) => f.level === "break")?.why).toMatch(/no rumour\. Spread is a rate of rumour: fill in the connector's rumour/);
  });

  it("given on the journey for a leg, by the field's name", () => {
    const w = world();
    spread(w);
    const j = w.journey("Spread");
    const result = workOutJourney(w.items, { ...j, stretches: [{ link: j.links[2], values: [{ input: "infection_load", value: "10" }] }] });
    expect(result.end).toBeCloseTo(8, 6); // 4 + 2 + 10 at 2
  });

  it("a place passed through is crossed by its amount of the field", () => {
    const w = world();
    spread(w);
    w.items = w.items.map((i) => (i.key === key("kleindorf") ? { ...(i as Thing), fields: [{ field: "infection_load", value: "2" }] } : i));
    const result = workOutJourney(w.items, w.journey("Spread"));
    expect(result.legs.some((l) => l.crossing === key("kleindorf"))).toBe(true);
    expect(result.end).toBeCloseTo(7, 6); // 4 + 2 (across) + 2 + 6
  });
});

// Owner, 14 Dec, on `length` reading the amount: "how would one know this?" `length` means length; the
// amount is read by the field's own name.
describe("length means length; the amount by its own name", () => {
  it("the amount is read by the field's name, without an input: 4/2 + 2/2 + 6/2 = 6", () => {
    const w = world();
    spread(w, { rate: "infection_load / 2", inputs: [] });
    const result = workOutJourney(w.items, w.journey("Spread"));
    expect(result.flags.filter((f) => f.level !== "info")).toEqual([]);
    expect(result.end).toBeCloseTo(6, 6);
  });

  it("length is still the connector's length: 4/10 + 2/5 + 6/25", () => {
    const w = world();
    spread(w, { rate: "length", inputs: [] });
    expect(workOutJourney(w.items, w.journey("Spread")).end).toBeCloseTo(0.4 + 0.4 + 0.24, 6);
  });

  it("read where the connector has no length: flagged", () => {
    const w = world();
    spread(w, { rate: "length", inputs: [] });
    const j = w.journey("Spread");
    w.items = w.items.map((i) => (i.key === j.links[1] && i.kind === "link" ? { ...i, fields: (i.fields ?? []).filter((f) => f.field !== "length") } : i));
    const result = workOutJourney(w.items, j);
    expect(result.end).toBeUndefined();
    expect(result.flags.find((f) => f.level === "break")?.why).toMatch(/reads length, which this connector hasn't got \(it's a rate of infection_load: read that as infection_load\)/);
  });

  it("the model card knows the name, and lists it among the names to hand", () => {
    const w = world();
    const m = spread(w, { rate: "infection_load / 2", inputs: [] });
    expect(modelProblems(m)).toEqual([]);
    expect(namesToHand(w.items, W, m).find((n) => n.name === "infection_load")?.note).toMatch(/the amount this leg covers/);
    expect(namesToHand(w.items, W, m).find((n) => n.name === "length")?.note).toBe("this leg's length");
  });
});

// Owner, 14 Dec: "Also by places == by nodes?" Yes: each node reached counts once; a node's size is ignored.
describe("by nodes", () => {
  it("a node with a size passed through still counts once (3 legs, 1.5 at 2 a unit)", () => {
    const w = world();
    const before = workOutJourney(w.items, w.journey("Nodes per unit time"));
    w.items = w.items.map((i) => (i.key === key("kleindorf") ? { ...(i as Thing), fields: [{ field: "length", value: "2" }] } : i));
    const after = workOutJourney(w.items, w.journey("Nodes per unit time"));
    expect(after.legs.length).toBe(3);
    expect(after.end).toBeCloseTo(before.end!, 6);
    expect(after.end).toBeCloseTo(1.5, 6);
  });
});

// Owner, 14 Dec: "make nodes the blank default then there aren't any preconceived notions about what things
// are labelled"; "'nodes' would pick up … from the stated inputs on the connectors". Blank (stored as by
// nodes): each leg one. "nodes" typed: a field like any other.
describe("nodes, typed, is a field like any other", () => {
  it("read from the connectors; flagged where one hasn't got it", () => {
    const w = world();
    spread(w, { of: "nodes" });
    const j = w.journey("Spread");
    expect(workOutJourney(w.items, j).flags.find((f) => f.level === "break")?.why).toMatch(/no nodes\. Spread is a rate of nodes/);
    w.items = w.items.map((i) => (i.kind === "link" && j.links.includes(i.key) ? { ...i, fields: [...(i.fields ?? []), { field: "nodes", value: "3" }] } : i));
    expect(workOutJourney(w.items, j).end).toBeCloseTo(4.5, 6); // 3 + 3 + 3 at 2
  });

  it("blank: each leg counts one, whatever the connectors say", () => {
    const w = world();
    spread(w, { measure: "places", of: undefined });
    expect(workOutJourney(w.items, w.journey("Spread")).end).toBeCloseTo(1.5, 6);
  });
});
