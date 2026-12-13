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
import { legBreakdown, workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn, newModel } from "../src/world/models";
import { readSlice, slicingFor } from "../src/world/slices";
import { fixClash, newClash, outputClash } from "../src/world/journey-models";
import { diffsBetween, followedSetup, journeyLiveSetup, namesTaken, setSlotInput, setupFrom, setupModels, setupOfPackage, slotsIn } from "../src/world/model-setup";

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

  it("a clashing model can be fixed one half at a time, or in one step (owner, 12 Dec: the errors 'lag')", () => {
    const w = world();
    const old = { ...w.model("Speed, slowed by weariness"), rate: "max(lowest, speed - slowing * weariness)", inputs: [{ name: "speed", default: "10" }, { name: "slowing" }, { name: "lowest" }] };
    expect(outputClash(old)).toBeDefined();
    // The formula first, the input still speed: still a clash, but not a new one, so it saves.
    const formulaFixed = { ...old, rate: "max(lowest, base_speed - slowing * weariness)" };
    expect(newClash(old, formulaFixed)).toBeUndefined();
    // Then the input: no clash left.
    expect(outputClash({ ...formulaFixed, inputs: formulaFixed.inputs.map((i) => (i.name === "speed" ? { ...i, name: "base_speed" } : i)) })).toBeUndefined();
    // A clean model made to clash is refused.
    expect(newClash(w.model("Speed"), { ...w.model("Speed"), rate: "speed * 2" })).toMatch(/can't read what it gives/);
    // In one step: base_speed in the formula and the input, which still reads the field speed.
    const fixed = fixClash(old);
    expect(fixed.rate).toBe("max(lowest, base_speed - slowing * weariness)");
    expect(fixed.inputs[0]).toEqual({ name: "base_speed", default: "10", reads: ["speed"] });
    expect(outputClash(fixed)).toBeUndefined();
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

  it("with a set-up, the carried value reads the slice's speed too (owner, 13 Dec)", () => {
    const w = world();
    const slowed = w.model("Speed, slowed by weariness");
    const weary = { ...w.model("Weariness, carried"), rate: "speed / 10" };
    const items = w.items.map((i) => (i.key === weary.key ? weary : i));
    const setup = setupFrom(slowed, (name) => (name === "weariness" ? weary : undefined));
    const tree = workOutJourney(items, w.journey({ setup }));
    expect(tree.flags.filter((f) => f.level !== "info")).toEqual([]);
    expect(tree.end).toBeCloseTo(-10 * Math.log(0.6), 1);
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
    // "a" stays as found on the way (by choice), so a later model change doesn't wire it.
    expect(mended.inputs).toEqual([{ name: "a" }, { name: "b", model: { id: first.id, model: weary.key } }]);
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

  it("a ready-made package comes with that set-up in its top box; an event taking it gets the box's own", () => {
    const w = world();
    const pkg = w.model("Speed with weariness");
    expect(pkg.box?.setup).toEqual(setupOfPackage(w.items, pkg));
    expect(pkg.box?.models).toEqual([w.model("Speed, slowed by weariness").key, w.model("Weariness, carried").key]);
    const own = setSlotInput(setupOfPackage(w.items, pkg)!, "m1", "speed", { value: "20" });
    const items = w.items.map((i) => (i.key === pkg.key ? { ...pkg, box: { ...pkg.box, setup: own } } : i));
    const j: Journey = { places: [], links: [], setupFrom: pkg.key, models: [pkg.key] };
    expect(journeyLiveSetup(items, j)?.inputs?.find((i) => i.name === "speed")?.value).toBe("20");
  });
});

describe("settings at each level (owner, 12 Dec)", () => {
  it("a stretch's own set-up: its model and flat values on that stretch only", () => {
    const w = world();
    const speed = w.model("Speed");
    const base = w.journey({ setup: { id: "m1", model: speed.key } });
    const own = setSlotInput({ id: "m1", model: speed.key }, "m1", "base_speed", { value: "5" });
    const j = { ...base, stretches: [{ link: base.links[2], setup: own }] };
    const r = workOutJourney(w.items, j);
    expect(r.legs[2].end! - r.legs[2].start!).toBeCloseTo(5, 6); // 25 at 5
    expect(r.legs[0].end! - r.legs[0].start!).toBeCloseTo(1, 6); // 10 at 10, as the journey
  });

  it("a stretch's own set-up reads the journey's carried weariness", () => {
    const w = world();
    const slowed = w.model("Speed, slowed by weariness");
    const weary = w.model("Weariness, carried");
    const setup = setupFrom(slowed, (name) => (name === "weariness" ? weary : undefined));
    const base = w.journey({ setup });
    const own = setSlotInput(setup, "m1", "lowest", { value: "1" });
    const a = workOutJourney(w.items, base);
    const b = workOutJourney(w.items, { ...base, stretches: [{ link: base.links[2], setup: own }] });
    expect(b.legs[2].end).toBeCloseTo(a.legs[2].end!, 6); // lowest never reached here: the same
    expect(b.carried.plan).toHaveLength(1);
  });
});

describe("split at what sits on a connector, by level (owner, 12 Dec)", () => {
  it("the point, then the stretch, then the sitter's item type, then the network type, then the journey", async () => {
    const { splitsAt } = await import("../src/world/journeys");
    const link = { key: "l", kind: "link", world: W, from: "a", to: "b", linkKind: "road" } as unknown as import("../src/items/items").Link;
    const bell = { key: "bell", kind: "thing", world: W, name: "Bell", kinds: [], fields: [] } as Item;
    const road = { key: "road", kind: "link-kind", world: W, name: "road", hierarchy: "none", fields: [] } as unknown as Item;
    const items = [link, bell, road] as Item[];
    const base = { places: ["a", "b"], links: ["l"] };
    expect(splitsAt(items, base, link, "bell")).toBe(false);
    expect(splitsAt(items, { ...base, splitAll: true }, link, "bell")).toBe(true);
    expect(splitsAt(items, { ...base, splitAll: true, networks: [{ networkType: "road", split: "no" }] }, link, "bell")).toBe(false);
    expect(splitsAt(items, { ...base, networks: [{ networkType: "road", split: "no" }], stretches: [{ link: "l", split: "yes" }] }, link, "bell")).toBe(true);
    expect(splitsAt(items, { ...base, stretches: [{ link: "l", split: "yes", noSplitAt: ["bell"] }] }, link, "bell")).toBe(false);
    // The place's own wins over every level (owner, 12 Dec: "same at each node").
    expect(splitsAt(items, { ...base, stops: [{ place: "bell", interact: "yes" }] }, link, "bell")).toBe(true);
    expect(splitsAt(items, { ...base, splitAll: true, stretches: [{ link: "l", split: "yes" }], stops: [{ place: "bell", interact: "no" }] }, link, "bell")).toBe(false);
  });
});

// Owner, 12 Dec: "if I make a change to a model it also seems like I have to reset every event"; then:
// follow with differences, or detach (the 5 Dec rule).
describe("a journey follows its model or package, with differences", () => {
  const replace = (items: Item[], m: Model) => items.map((i) => (i.key === m.key ? m : i));
  const flat = (setup: ModelSlot | undefined, name: string) => setup?.inputs?.find((i) => i.name === name)?.value;

  it("a change to a model reaches the journey: a name it reads now is fed from the journey's models", () => {
    const w = world();
    const pkg = w.model("Speed with weariness");
    const j = w.journey({ setupFrom: pkg.key, models: [pkg.key] });
    const before = workOutJourney(w.items, j).end!;
    // The speed now reads weariness twice as hard: no reset, the journey works it out the new way.
    const slowed = w.model("Speed, slowed by weariness");
    const items = replace(w.items, { ...slowed, rate: "max(lowest, base_speed - 2 * slowing * weariness)" });
    expect(workOutJourney(items, j).end!).toBeGreaterThan(before);
    // Fed by a new model: give it a name the package's model gives, and it's wired.
    const plain = w.model("Speed");
    const j2 = w.journey({ setupFrom: plain.key, models: [plain.key, w.model("Weariness, carried").key] });
    const items2 = replace(w.items, { ...plain, rate: "max(1, base_speed - weariness)" });
    expect(slotsIn(journeyLiveSetup(items2, j2)).size).toBe(2);
  });

  it("its own settings stay as differences while the rest follows; detached, nothing follows", () => {
    const w = world();
    const pkg = w.model("Speed with weariness");
    const j = w.journey({ setupFrom: pkg.key, models: [pkg.key], setupDiffs: [{ slot: "m1", name: "slowing", input: { name: "slowing", value: "3" } }] });
    expect(flat(journeyLiveSetup(w.items, j), "slowing")).toBe("3");
    // The package sets lowest: the journey takes it and keeps its slowing.
    const base = setupOfPackage(w.items, pkg)!;
    const changed = replace(w.items, { ...pkg, box: { ...pkg.box, setup: setSlotInput(base, "m1", "lowest", { value: "1" }) } });
    const live = journeyLiveSetup(changed, j);
    expect([flat(live, "slowing"), flat(live, "lowest")]).toEqual(["3", "1"]);
    // Detached (its own set-up as it was): the package's change doesn't reach it.
    const detached = { ...j, setupFollows: false, setup: journeyLiveSetup(w.items, j), setupDiffs: undefined };
    expect(flat(journeyLiveSetup(changed, detached), "lowest")).toBeUndefined();
  });

  it("a journey from before (its set-up stored whole) follows from now on, keeping what it set", () => {
    const w = world();
    const pkg = w.model("Speed with weariness");
    const stored = setSlotInput(setupOfPackage(w.items, pkg)!, "m1", "slowing", { value: "3" });
    const old = w.journey({ setupFrom: pkg.key, models: [pkg.key], setup: stored });
    expect(diffsBetween(followedSetup(w.items, old)!, stored)).toEqual([{ slot: "m1", name: "slowing", input: { name: "slowing", value: "3" } }]);
    const changed = replace(w.items, { ...pkg, box: { ...pkg.box, setup: setSlotInput(setupOfPackage(w.items, pkg)!, "m1", "lowest", { value: "1" }) } });
    const live = journeyLiveSetup(changed, old);
    expect([flat(live, "slowing"), flat(live, "lowest")]).toEqual(["3", "1"]);
  });
});

// Owner, 12 Dec: "the ability to add a sub model has dropped out … gives me Speed, slowed by weariness reads
// weariness, which isn't an input, and no model on the journey gives it even when a model is selected".
describe("a feeder chosen on the journey reaches stretches with a set-up of their own", () => {
  it("a stretch's own set-up that leaves weariness unset is fed as the journey feeds it", () => {
    const w = world();
    const slowed = w.model("Speed, slowed by weariness");
    const carried = w.model("Weariness, carried");
    // The stretch was given its own set-up (a flat slowing) before weariness was chosen on the journey.
    const own: ModelSlot = { id: "m1", model: slowed.key, inputs: [{ name: "slowing", value: "2" }] };
    const before = w.journey({ setupFrom: slowed.key, models: [slowed.key] });
    const withStretch = { ...before, stretches: [{ link: before.links[1], setup: own }] };
    // Weariness chosen on the journey, as the box does it (a difference from the model it follows).
    const chosen = { ...withStretch, setupDiffs: [{ slot: "m1", name: "weariness", input: { name: "weariness", model: { id: "m2", model: carried.key } } }] };
    const breaks = (j: Journey) => workOutJourney(w.items, j).flags.filter((f) => f.level === "break").map((f) => f.why);
    expect(breaks(chosen)).toEqual([]);
    // The stretch keeps its own slowing: it's slower there than on the journey's set-up alone.
    const plain = workOutJourney(w.items, { ...chosen, stretches: undefined });
    const r = workOutJourney(w.items, chosen);
    expect(r.legs[1].end! - r.legs[1].start!).toBeGreaterThan(plain.legs[1].end! - plain.legs[1].start!);
  });

  it("where a stretch's own set-up says it's found on the way, the flag says where to choose it", () => {
    const w = world();
    const slowed = w.model("Speed, slowed by weariness");
    const j = w.journey({ setupFrom: slowed.key, models: [slowed.key], stretches: [] });
    const own: ModelSlot = { id: "m1", model: slowed.key, inputs: [{ name: "weariness" }] };
    const r = workOutJourney(w.items, { ...j, stretches: [{ link: j.links[0], setup: own }] });
    expect(r.flags.some((f) => f.level === "break" && /this leg has a set-up of its own/.test(f.why))).toBe(true);
  });
});

// Owner, 12 Dec: "where do I see and change this 1/256 … a setting on each model's card … alongside which
// variable is sliced"; and the breakdown "should have all the inputs by time slice as well as the result".
describe("how finely a journey is worked out", () => {
  it("a slice is a number or a fraction; the event's wins over its model's, else 1/256 of time", () => {
    expect([readSlice("1/256"), readSlice("0.5"), readSlice("2"), readSlice("x"), readSlice("0")]).toEqual([1 / 256, 0.5, 2, undefined, undefined]);
    expect(slicingFor({}, undefined)).toEqual({ by: "time", size: 1 / 256, from: "default" });
    expect(slicingFor({}, { slice: "1/4" })).toEqual({ by: "time", size: 0.25, from: "model" });
    expect(slicingFor({ slice: "2", sliceBy: "distance" }, { slice: "1/4" })).toEqual({ by: "distance", size: 2, from: "event" });
  });

  it("a steady speed arrives at the same time however it's sliced; a changing one comes closer as slices shrink", () => {
    const w = world();
    const speed = w.model("Speed");
    const steady = (extra: Partial<Journey>) => workOutJourney(w.items, w.journey({ setup: { id: "m1", model: speed.key, inputs: [{ name: "base_speed", value: "5" }] }, ...extra })).end!;
    for (const extra of [{}, { slice: "1" }, { slice: "3", sliceBy: "distance" as const }]) expect(steady(extra)).toBeCloseTo(8, 6);
    const pkg = w.model("Speed with weariness");
    const tired = (extra: Partial<Journey>) => workOutJourney(w.items, w.journey({ setupFrom: pkg.key, models: [pkg.key], ...extra })).end!;
    const fine = tired({ slice: "1/1024" });
    expect(Math.abs(tired({}) - fine)).toBeLessThan(0.01);
    expect(Math.abs(tired({ slice: "1/1024", sliceBy: "distance" }) - fine)).toBeLessThan(0.01);
    expect(tired({ slice: "1" })).not.toBeCloseTo(fine, 3); // coarse slices: a different answer
  });

  it("the breakdown gives every name the formula read, and what it gave, at each slice", () => {
    const w = world();
    const pkg = w.model("Speed with weariness");
    const leg = workOutJourney(w.items, w.journey({ setupFrom: pkg.key, models: [pkg.key], slice: "1/2" })).legs[0];
    const rows = legBreakdown(leg, "slice");
    expect(rows.length).toBe(leg.track!.length); // every slice, and the arrival
    expect(Object.keys(rows[1].env!)).toEqual(expect.arrayContaining(["base_speed", "slowing", "lowest", "weariness", "t"]));
    const r = rows[1].env!;
    expect(rows[1].speed).toBeCloseTo(Math.max(r.lowest, r.base_speed - r.slowing * r.weariness), 6);
  });
});

