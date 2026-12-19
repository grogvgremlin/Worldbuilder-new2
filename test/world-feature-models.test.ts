// Models on features (owner, 15 Dec: "putting models on features … a feature that reacts differently depending
// on how fast you travel through it"; build log "15 Dec: the traveller's models, and models on features",
// point 5): a feature names a during model for a variable, used whilst the traveller is inside it; the
// traveller's own again on leaving. src/world/feature-models.ts.
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25; Speed's default 10.
import { describe, expect, it } from "vitest";
import type { Feature, Item, Journey, Link, Model, Thing } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn } from "../src/world/models";
import { addAlong } from "../src/world/along";
import { featureDuringModels } from "../src/world/feature-models";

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
  const model = (name: string) => modelsIn(items, W).find((m) => m.name === name)!;
  // Inside the marsh: half the speed the traveller would have there; weariness 5 a unit of time.
  const pace: Model = { key: `${W}.model.marsh-pace`, kind: "model", world: W, name: "Marsh pace", measure: "length", output: "pace", rate: "speed * 0.5", inputs: [] };
  const weary: Model = { ...model("Weariness, carried"), key: `${W}.model.marsh-weariness`, name: "Marsh weariness", rate: "5", waiting: undefined };
  const marsh: Feature = { key: `${W}.feature.marsh`, kind: "feature", world: W, form: "feature", name: "Marsh", on: ["items", "connectors"], sitsOn: true, sitsAs: "range", fields: [], models: { during: [pace.key, weary.key] } };
  items = [...items, pace, weary, marsh];
  return {
    get items() { return items; },
    set items(next: Item[]) { items = next; },
    links, model, marsh: marsh.key, pace, weary,
    onLink(n: number, feature = marsh.key) {
      items = items.map((i) => (i.key === links[n] ? ({ ...(i as Link), features: [feature] }) : i));
    },
    journey: (extra: Partial<Journey> = {}): Journey => ({ places: stops.map(key), links, model: model("Speed").key, ...extra }),
  };
}

const took = (r: ReturnType<typeof workOutJourney>, n: number) => r.legs[n].end! - r.legs[n].start!;

describe("models on features", () => {
  it("a feature names during models (stored as models.during)", () => {
    const w = world();
    expect(featureDuringModels(w.items, w.marsh).map((m) => m.name)).toEqual(["Marsh pace", "Marsh weariness"]);
    expect(ItemSchema.safeParse(w.items.find((i) => i.key === w.marsh)).success).toBe(true);
  });

  it("a travel model on a connector's feature reads the speed the traveller would have there", () => {
    const w = world();
    expect(took(workOutJourney(w.items, w.journey()), 1)).toBeCloseTo(0.5);
    w.onLink(1);
    const r = workOutJourney(w.items, w.journey());
    expect(took(r, 0)).toBeCloseTo(1); // not inside: as before
    expect(took(r, 1)).toBeCloseTo(1); // 5 at half of 10
    expect(took(r, 2)).toBeCloseTo(2.5); // left: the traveller's own again
    expect(r.legs[1].inside).toBe("Marsh");
    expect(r.legs[1].rateText).toMatch(/inside Marsh: Marsh pace/);
  });

  it("switched off on the event, it isn't used", () => {
    const w = world();
    w.onLink(1);
    const r = workOutJourney(w.items, w.journey({ stretches: [{ link: w.links[1], allOff: true }] }));
    expect(took(r, 1)).toBeCloseTo(0.5);
  });

  it("a running total takes the feature's model inside, the traveller's again after, carrying on from where it is", () => {
    const w = world();
    const pkg = w.model("Speed with weariness").key;
    const plain = workOutJourney(w.items, w.journey({ model: undefined, setupFrom: pkg }));
    w.onLink(1);
    // Only the weariness model, so the speed there is the traveller's own (slowed by weariness).
    w.items = w.items.map((i) => (i.key === w.marsh ? { ...(i as Feature), models: { during: [w.weary.key] } } : i));
    const r = workOutJourney(w.items, w.journey({ model: undefined, setupFrom: pkg }));
    const at = (res: typeof r, place: string) => res.carried.at.find((a) => a.place === key(place));
    const weariness = (v: Record<string, number> | undefined) => Object.values(v ?? {})[0];
    const leftK = weariness(at(r, "kleindorf")?.left);
    const atHof = weariness(at(r, "hof")?.arrived);
    expect(atHof - leftK).toBeCloseTo(5 * took(r, 1), 1); // 5 a unit inside
    expect(weariness(at(r, "hof")?.arrived)).toBeGreaterThan(weariness(at(plain, "hof")?.arrived));
    const end = weariness(r.carried.end);
    expect(end - weariness(at(r, "hof")?.left)).toBeCloseTo(1 * took(r, 2), 1); // tiring 1 again after
  });

  it("a range's inside is a section of its own; the rest of the leg is as before", () => {
    const w = world();
    // The marsh on the last connector (25), from 10 to 20 from Hof.
    const made = addAlong(w.items, w.links[2], { feature: w.marsh, measuredFrom: key("hof"), fields: [{ field: "length", value: "10" }], end: { from: key("hof"), fields: [{ field: "length", value: "20" }] } });
    w.items = made.items;
    const r = workOutJourney(w.items, w.journey());
    const last = r.legs.filter((l) => l.route === 2);
    expect(last.map((l) => l.share!.map((x) => +x.toFixed(2)))).toEqual([[0, 0.4], [0.4, 0.8], [0.8, 1]]);
    expect(last.map((l) => +(l.end! - l.start!).toFixed(2))).toEqual([1, 2, 0.5]);
    expect(r.end).toBeCloseTo(1 + 0.5 + 3.5);
  });

  it("a feature at a place naming a wait model is the wait there", () => {
    const w = world();
    const rest: Model = { ...w.model("Rest at stops"), key: `${W}.model.inn-rest`, name: "Inn rest", rate: "2", inputs: [] };
    const inn: Feature = { key: `${W}.feature.inn`, kind: "feature", world: W, form: "feature", name: "Inn", fields: [], models: { during: [rest.key] } };
    w.items = [...w.items, rest, inn].map((i) => (i.key === key("hof") ? { ...(i as Thing), features: [inn.key] } : i));
    const r = workOutJourney(w.items, w.journey());
    expect(r.end).toBeCloseTo(4 + 2);
  });

  it("a preset reads its feature's models; a flavour its parent's after its own", () => {
    const w = world();
    const preset: Feature = { key: `${W}.feature.deep-marsh`, kind: "feature", world: W, form: "preset", name: "Deep marsh", of: w.marsh };
    const bog: Feature = { key: `${W}.feature.bog`, kind: "feature", world: W, form: "feature", name: "Bog", flavourOf: w.marsh, fields: [], models: { during: [w.model("Distance per unit time").key] } };
    w.items = [...w.items, preset, bog];
    expect(featureDuringModels(w.items, preset.key).map((m) => m.name)).toEqual(["Marsh pace", "Marsh weariness"]);
    expect(featureDuringModels(w.items, bog.key).map((m) => m.name)).toEqual(["Distance per unit time", "Marsh weariness"]);
  });
});
