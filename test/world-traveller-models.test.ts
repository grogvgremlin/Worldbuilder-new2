// The traveller's models (owner, 15 Dec; build log "15 Dec: the traveller's models, and models on features",
// points 1–2): what moves, or one of its templates (its race), names a model for a variable. It sits over the
// package and template, under the event's own choice; World → Settings can put it over the event's.
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25 (40 in all). src/world/traveller-models.ts.
import { describe, expect, it } from "vitest";
import type { Item, Journey, Model, Thing, ThingKind } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn } from "../src/world/models";
import { setSlotInput, journeyLiveSetup } from "../src/world/model-setup";
import { eventChooses, travellerModels, travellerUse, withNamedModels } from "../src/world/traveller-models";
import { setWorldSettings } from "../src/world/world-settings";
import { Item as ItemSchema } from "../src/items/items";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;
const RACE = `${W}.thing-kind.dwarf`;
const PERSON = `${W}.thing-kind.person`;

function world() {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const thing = (name: string, kinds = [place]): Thing => ({ key: key(name), kind: "thing", world: W, name, kinds, fields: [] });
  const person: ThingKind = { key: PERSON, kind: "thing-kind", world: W, name: "Person", fields: [] };
  const dwarf: ThingKind = { key: RACE, kind: "thing-kind", world: W, name: "Dwarf", flavourOf: PERSON, fields: [] };
  let items: Item[] = [...start, person, dwarf, ...["averheim", "kleindorf", "hof", "streissen"].map((n) => thing(n)), thing("bob", [RACE])];
  const road = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const stops = ["averheim", "kleindorf", "hof", "streissen"];
  const links: string[] = [];
  [10, 5, 25].forEach((length, i) => {
    const made = join(items, W, key(stops[i]), road, key(stops[i + 1]));
    items = setLinkValue(made.items, made.link!, "length", String(length));
    links.push(made.link!);
  });
  items = addReadyMadeModels(items, W);
  const model = (name: string) => modelsIn(items, W).find((m) => m.name === name)!;
  // A dwarf tires faster: weariness 3 a unit of time, not tiring's default.
  const dwarfWeariness: Model = { ...model("Weariness, carried"), key: `${W}.model.dwarf-weariness`, name: "Dwarf weariness", rate: "3", waiting: undefined };
  items = [...items, dwarfWeariness];
  const journey = (extra: Partial<Journey> = {}): Journey => ({ places: stops.map(key), links, what: key("bob"), setupFrom: model("Speed with weariness").key, ...extra });
  const set = (next: Item[]) => (items = next);
  const change = <T extends Item>(k: string, f: (i: T) => T) => (items = items.map((i) => (i.key === k ? f(i as T) : i)));
  return { get items() { return items; }, set, change, model, journey, dwarfWeariness };
}

const end = (items: Item[], j: Journey) => workOutJourney(items, j).end!;

describe("the traveller's models", () => {
  it("a template (his race) names a during model; the event takes it over its package's", () => {
    const w = world();
    const before = end(w.items, w.journey());
    w.change<ThingKind>(RACE, (k) => withNamedModels(k, "during", [w.dwarfWeariness.key]));
    expect(travellerModels(w.items, key("bob"))).toMatchObject([{ variable: "weariness", from: "Dwarf" }]);
    const after = end(w.items, w.journey());
    expect(after).toBeGreaterThan(before); // wearier, so slower
    const result = workOutJourney(w.items, w.journey());
    expect(result.carried.plan.map((p) => p.model.name)).toEqual(["Dwarf weariness"]);
  });

  it("the item's own wins over its templates'; a template over those it's a flavour of", () => {
    const w = world();
    const other: Model = { ...w.dwarfWeariness, key: `${W}.model.bobs-weariness`, name: "Bob's weariness" };
    const third: Model = { ...w.dwarfWeariness, key: `${W}.model.peoples-weariness`, name: "People's weariness" };
    w.set([...w.items, other, third]);
    w.change<ThingKind>(PERSON, (k) => withNamedModels(k, "during", [third.key]));
    expect(travellerModels(w.items, key("bob"))[0].model.name).toBe("People's weariness");
    w.change<ThingKind>(RACE, (k) => withNamedModels(k, "during", [w.dwarfWeariness.key]));
    expect(travellerModels(w.items, key("bob"))[0].model.name).toBe("Dwarf weariness");
    w.change<Thing>(key("bob"), (t) => withNamedModels(t, "during", [other.key]));
    expect(travellerModels(w.items, key("bob"))[0]).toMatchObject({ from: "bob", model: { name: "Bob's weariness" } });
  });

  it("a travel model named by the traveller takes the top of the set-up", () => {
    const w = world();
    w.change<Thing>(key("bob"), (t) => withNamedModels(t, "during", [w.model("Distance per unit time").key]));
    const result = workOutJourney(w.items, w.journey());
    expect(result.legs[0].model?.name).toBe("Distance per unit time");
    expect(result.end).toBeCloseTo(4); // 40 at 10 a unit
  });

  it("the event's own choice wins: a feeder it changes itself (◆)", () => {
    const w = world();
    w.change<ThingKind>(RACE, (k) => withNamedModels(k, "during", [w.dwarfWeariness.key]));
    const live = journeyLiveSetup(w.items, w.journey())!;
    const weary = live.inputs!.find((i) => i.name === "weariness")!.model!;
    const own = w.journey({ setupDiffs: [{ slot: live.id, name: "weariness", input: { name: "weariness", model: { id: weary.id, model: w.model("Weariness, carried").key } } }] });
    expect(eventChooses(w.items, own).has("weariness")).toBe(true);
    expect(travellerUse(w.items, own, key("bob"), "below-event")).toMatchObject([{ variable: "weariness", used: false }]);
    expect(workOutJourney(w.items, own).carried.plan.map((p) => p.model.name)).toEqual(["Weariness, carried"]);
  });

  it("moved over the event in World → Settings, the traveller's wins even then", () => {
    const w = world();
    w.change<ThingKind>(RACE, (k) => withNamedModels(k, "during", [w.dwarfWeariness.key]));
    w.set(setWorldSettings(w.items, W, { travellerOrder: "above-event" }));
    const own = w.journey({ models: [w.model("Weariness, carried").key] });
    expect(workOutJourney(w.items, own).carried.plan.map((p) => p.model.name)).toEqual(["Dwarf weariness"]);
  });

  it("a wait model named by the traveller is the wait at places", () => {
    const w = world();
    const slow: Model = { ...w.model("Rest at stops"), key: `${W}.model.long-rest`, name: "Long rest", rate: "2", inputs: [] };
    w.set([...w.items, slow]);
    w.change<Thing>(key("bob"), (t) => withNamedModels(t, "during", [slow.key]));
    const result = workOutJourney(w.items, w.journey({ setupFrom: w.model("Distance per unit time").key }));
    expect(result.end).toBeCloseTo(4 + 2 * 2); // a rest of 2 at Kleindorf and Hof
  });

  it("an event naming its travel model the earlier way (model, no list) keeps it when the traveller adds one", () => {
    const w = world();
    w.change<ThingKind>(RACE, (k) => withNamedModels(k, "during", [w.dwarfWeariness.key]));
    const result = workOutJourney(w.items, { places: w.journey().places, links: w.journey().links, what: key("bob"), model: w.model("Speed").key });
    expect(result.legs.map((l) => l.model?.name)).toEqual(["Speed", "Speed", "Speed"]);
    expect(result.end).toBeCloseTo(4);
  });

  it("afterwards models are kept, not used yet", () => {
    const w = world();
    w.change<ThingKind>(RACE, (k) => withNamedModels(k, "afterwards", [w.dwarfWeariness.key]));
    expect(travellerModels(w.items, key("bob"), "afterwards")).toHaveLength(1);
    expect(travellerModels(w.items, key("bob"))).toHaveLength(0);
    const dwarf = w.items.find((i) => i.key === RACE)!;
    expect(ItemSchema.parse(dwarf)).toMatchObject({ models: { afterwards: [w.dwarfWeariness.key] } });
  });

  it("the event's own set-up, detached, chooses every variable in it", () => {
    const w = world();
    const live = journeyLiveSetup(w.items, w.journey())!;
    const own = w.journey({ setupFollows: false, setup: setSlotInput(live, live.id, "slowing", { value: "2" }) });
    expect([...eventChooses(w.items, own)].sort()).toEqual(["how fast", "weariness"]);
  });
});
