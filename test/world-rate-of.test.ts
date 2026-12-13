// What a travel model's output is a rate of (owner, 13 Dec: "the model has to know that speed is defined as
// len/time … where as a different model may track pathogens instead of length"). src/world/journeys.ts.
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25 (40 in all).
import { describe, expect, it } from "vitest";
import type { Item, Journey, Model, Thing } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn, newModel } from "../src/world/models";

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
