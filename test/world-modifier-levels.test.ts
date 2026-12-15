// Modifiers at every level (owner, 13 Dec): "a flat input would be adjusted, a modelled input calcd then
// adj, then the top level calcd, then adj"; "yes, adjust hand-set values too"; "a fix tickbox … which would
// make the value invariant"; a tick on models (and events, templates, packages) to apply output modifiers.
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25 (40 in all); Mud on the first stretch.
import { describe, expect, it } from "vitest";
import type { Item, Journey, Model, Thing } from "../src/items/items";
import { linkKindsIn, newFeature, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn, newModel } from "../src/world/models";
import { activateFeature, setFeatureValue } from "../src/world/features";
import { setSlotInput } from "../src/world/model-setup";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;

function world(mud: { field: string; value: string }[]) {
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
  const f = newFeature(items, W, "Mud", "feature", { on: ["connectors"], fields: mud.map((m) => ({ name: m.field })) });
  items = activateFeature([...items, f], links[0], f.key).items;
  for (const m of mud) items = setFeatureValue(items, links[0], f.key, m.field, m.value);
  const model = (name: string) => modelsIn(items, W).find((m) => m.name === name)!;
  const journey = (extra: Partial<Journey> = {}): Journey => ({ places: stops.map(key), links, ...extra });
  const add = (m: Model) => ((items = [...items, m]), m);
  const swap = (m: Model) => (items = items.map((i) => (i.key === m.key ? m : i)));
  return { get items() { return items; }, model, journey, add, swap };
}

const first = (r: ReturnType<typeof workOutJourney>, input: string) => r.legs[0].inputs.find((v) => v.input === input);

describe("hand-set values are adjusted too", () => {
  it("a value set on the journey goes through the features' modifiers, and says how", () => {
    const w = world([{ field: "speed", value: "*0.5" }]);
    const r = workOutJourney(w.items, w.journey({ model: w.model("Speed").key, values: [{ input: "base_speed", value: "4" }] }));
    expect(first(r, "base_speed")).toMatchObject({ value: 2, from: "trip", parts: "4 (the journey) × 0.5 (Mud)" });
    expect(r.legs[1].inputs.find((v) => v.input === "base_speed")?.value).toBe(4); // no mud there
  });

  it("ticked Fixed, nothing changes it", () => {
    const w = world([{ field: "speed", value: "*0.5" }]);
    const r = workOutJourney(w.items, w.journey({ model: w.model("Speed").key, values: [{ input: "base_speed", value: "4", fixed: true }] }));
    expect(first(r, "base_speed")).toMatchObject({ value: 4, from: "trip", fixed: true });
  });

  it("a flat value in the set-up too, unless Fixed", () => {
    const w = world([{ field: "speed", value: "*0.5" }]);
    const setup = setSlotInput({ id: "m1", model: w.model("Speed").key }, "m1", "base_speed", { value: "5" });
    expect(first(workOutJourney(w.items, w.journey({ setup })), "base_speed")).toMatchObject({ value: 2.5, from: "setup" });
    const fixed = setSlotInput(setup, "m1", "base_speed", { value: "5", fixed: true });
    expect(first(workOutJourney(w.items, w.journey({ setup: fixed })), "base_speed")).toMatchObject({ value: 5 });
  });

  it("with nothing on the connector, a feature's fix makes the value, ahead of the default; an add adjusts the default (owner, 15 Dec)", () => {
    const w = world([{ field: "speed", value: "fix(3)" }]);
    expect(first(workOutJourney(w.items, w.journey({ model: w.model("Speed").key })), "base_speed")).toMatchObject({ value: 3, from: "connector" });
    const plus = world([{ field: "speed", value: "3" }]);
    expect(first(workOutJourney(plus.items, plus.journey({ model: plus.model("Speed").key })), "base_speed")).toMatchObject({ value: 13, from: "default" });
    const times = world([{ field: "speed", value: "*0.5" }]);
    expect(first(workOutJourney(times.items, times.journey({ model: times.model("Speed").key })), "base_speed")).toMatchObject({ value: 5, from: "default" }); // × alone makes nothing: the default, halved
  });
});

describe("what a model gives, adjusted where it's ticked", () => {
  // Pace = base × 2, read off the journey; Mud halves the pace it gives.
  function paced() {
    const w = world([{ field: "pace", value: "*0.5" }]);
    const pace = w.add({ ...newModel(w.items, W, "Pace"), measure: "length", output: "pace", rate: "2 * base", inputs: [{ name: "base", default: "5" }] });
    return { w, pace };
  }

  it("unticked: as worked out, the modifier flagged", () => {
    const { w, pace } = paced();
    const r = workOutJourney(w.items, w.journey({ model: pace.key }));
    expect(r.legs[0].end).toBeCloseTo(1); // 10 miles at 10
    expect(r.flags.some((f) => f.level === "info" && /Pace gives pace as worked out: × 0.5 \(Mud\) not applied/.test(f.why))).toBe(true);
  });

  it("ticked on the model, or on the event: applied; the event can say no", () => {
    const { w, pace } = paced();
    w.swap({ ...pace, applyModifiers: true });
    const r = workOutJourney(w.items, w.journey({ model: pace.key }));
    expect(r.legs[0].end).toBeCloseTo(2); // 10 miles at 5
    expect(r.legs[0].rateText).toMatch(/then × 0.5 \(Mud\)/);
    expect(r.legs[1].end! - r.legs[1].start!).toBeCloseTo(0.5); // no mud: 5 at 10
    expect(workOutJourney(w.items, w.journey({ model: pace.key, applyModifiers: "no" })).legs[0].end).toBeCloseTo(1);
    w.swap({ ...pace, applyModifiers: false });
    expect(workOutJourney(w.items, w.journey({ model: pace.key, applyModifiers: "yes" })).legs[0].end).toBeCloseTo(2);
  });

  it("a feeding model's output is adjusted before the top reads it", () => {
    const { w, pace } = paced();
    w.swap({ ...pace, applyModifiers: true });
    const speed = w.model("Speed");
    const setup = setSlotInput({ id: "m1", model: speed.key }, "m1", "base_speed", { model: pace.key });
    const r = workOutJourney(w.items, w.journey({ setup }));
    expect(r.legs[0].end).toBeCloseTo(2); // pace 10, halved to 5 by Mud: 10 miles at 5
    expect(r.legs[1].end! - r.legs[1].start!).toBeCloseTo(0.5);
  });

  it("a name used on an input isn't used again on the output (Speed reads speed and gives speed)", () => {
    const w = world([{ field: "speed", value: "*0.5" }]);
    w.swap({ ...w.model("Speed"), applyModifiers: true });
    const r = workOutJourney(w.items, w.journey({ model: w.model("Speed").key }));
    expect(r.legs[0].end).toBeCloseTo(2); // 10 halved once: 10 miles at 5
  });
});
