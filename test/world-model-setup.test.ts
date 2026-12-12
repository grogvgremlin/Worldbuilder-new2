// A journey's models set up as a tree (owner, 12 Dec): "either the model or package gets selected … each
// input should have a box next to it (so weariness in speed slowed by should have a box) … a tick box for
// flat … or model … if a model is selected as an input then open the model box for that and have the same
// process. If two inputs are the same model have the option to use independently or the same instance … a
// package should be able to prepopulate all of this info, and then allow the event to edit it."
// src/world/model-setup.ts, worked by src/world/journeys.ts through the wiring (carried.ts).
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25 (40 in all).
import { describe, expect, it } from "vitest";
import type { Item, Journey, Model, ModelSlot, Thing } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { addReadyMadeModels, modelsIn, newModel, workOutJourney } from "../src/world/journeys";
import { outputClash } from "../src/world/journey-models";
import { namesTaken, setSlotInput, setupFrom, setupModels, setupOfPackage, slotsIn } from "../src/world/model-setup";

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
  const model = (name: string) => modelsIn(items, W).find((m) => m.name === name)!;
  const journey = (extra: Partial<Journey> = {}): Journey => ({ places: stops.map(key), links, ...extra });
  const add = (m: Model) => ((items = [...items, m]), m);
  return { get items() { return items; }, model, journey, add };
}

describe("a model set up on a journey", () => {
  it("a model can't read what it gives (owner, 12 Dec)", () => {
    const w = world();
    expect(outputClash(w.model("Speed"))).toBeUndefined();
    expect(outputClash({ ...w.model("Speed"), rate: "speed * 2", inputs: [{ name: "speed" }] })).toMatch(/can't read what it gives/);
  });

  it("takes its inputs and the names its formula reads (weariness gets a box)", () => {
    const w = world();
    expect(namesTaken(w.model("Speed, slowed by weariness"))).toEqual(["base_speed", "slowing", "lowest", "weariness"]);
  });

  it("works out as the same models on the list did, weariness fed by the carried model", () => {
    const w = world();
    const slowed = w.model("Speed, slowed by weariness");
    const weary = w.model("Weariness, carried");
    const listed = workOutJourney(w.items, w.journey({ models: [slowed.key, weary.key] }));
    const setup = setupFrom(slowed, (name) => (name === "weariness" ? weary : undefined));
    const tree = workOutJourney(w.items, w.journey({ setup }));
    expect(tree.end).toBeCloseTo(listed.end!, 6);
    expect(tree.carried.plan.map((p) => p.name)).toEqual(["weariness"]);
  });

  it("a flat value for an input is used for the whole trip", () => {
    const w = world();
    const speed = w.model("Speed");
    const setup = setSlotInput({ id: "m1", model: speed.key }, "m1", "base_speed", { value: "5" });
    expect(workOutJourney(w.items, w.journey({ setup })).end).toBeCloseTo(8, 6); // 40 at 5
    // Blank: found as before (its default, 10).
    expect(workOutJourney(w.items, w.journey({ setup: setSlotInput(setup, "m1", "base_speed", { value: "" }) })).end).toBeCloseTo(4, 6);
  });

  it("an input fed by a model that isn't carried: its formula worked out there and then (its output name masked)", () => {
    const w = world();
    const doubled = w.add({ ...newModel(w.items, W, "Doubled"), output: "fast", rate: "2 * base", inputs: [{ name: "base", default: "4" }] });
    const speed = w.model("Speed");
    const setup = setSlotInput({ id: "m1", model: speed.key }, "m1", "base_speed", { model: doubled.key });
    expect(workOutJourney(w.items, w.journey({ setup })).end).toBeCloseTo(5, 6); // 40 at 8
    // Its own input set flat in its own box.
    const fed = slotsIn(setup).get("m2")!;
    const deeper = setSlotInput(setup, fed.id, "base", { value: "10" });
    expect(workOutJourney(w.items, w.journey({ setup: deeper })).end).toBeCloseTo(2, 6); // 40 at 20
  });

  it("two inputs fed by one model: the same instance, or each its own", () => {
    const w = world();
    const weary = w.model("Weariness, carried");
    // A speed that reads weariness twice over, under two names.
    const both = w.add({ ...newModel(w.items, W, "Two wearies"), rate: "max(1, 10 - a - b)", inputs: [] });
    let setup: ModelSlot = { id: "m1", model: both.key };
    setup = setSlotInput(setup, "m1", "a", { model: weary.key });
    const first = slotsIn(setup).get("m2")!;
    const shared = setSlotInput(setup, "m1", "b", { same: first.id });
    const apart = setSlotInput(setup, "m1", "b", { model: weary.key });
    expect(workOutJourney(w.items, w.journey({ setup: shared })).carried.plan).toHaveLength(1);
    expect(workOutJourney(w.items, w.journey({ setup: apart })).carried.plan).toHaveLength(2);
    // Same values either way (both instances start alike): the same end.
    expect(workOutJourney(w.items, w.journey({ setup: shared })).end).toBeCloseTo(workOutJourney(w.items, w.journey({ setup: apart })).end!, 6);
    // Taking out the one the other shares: that one becomes the instance, set-up kept.
    const mended = setSlotInput(shared, "m1", "a", null);
    expect(mended.inputs).toEqual([{ name: "b", model: { id: first.id, model: weary.key } }]);
  });
});

describe("a package's set-up", () => {
  it("is worked out from its models: the top model, fed by the package's models that give what it reads", () => {
    const w = world();
    const pkg = w.model("Speed with weariness");
    const setup = setupOfPackage(w.items, pkg)!;
    expect(setupModels(w.items, setup).map((m) => m.name)).toEqual(["Speed, slowed by weariness", "Weariness, carried"]);
    expect(setup.inputs?.map((i) => i.name)).toEqual(["weariness"]);
  });

  it("uses its own set-up where it has one, which the event can then change", () => {
    const w = world();
    const pkg = w.model("Speed with weariness");
    const own = setSlotInput(setupOfPackage(w.items, pkg)!, "m1", "speed", { value: "20" });
    const stored = { ...pkg, setup: own };
    expect(setupOfPackage(w.items, stored)?.inputs?.find((i) => i.name === "speed")?.value).toBe("20");
  });
});
