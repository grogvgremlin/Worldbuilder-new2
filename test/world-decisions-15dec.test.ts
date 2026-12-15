// The decisions made while building, gone through one by one (owner, 14–15 Dec; build log "14–15 Dec: the
// decisions made while building"): the small engine rules. 1: a crossing's own model decides it ("that means
// I can effectively mix types - so nodes for one stage, paths for another"); 3: "any output by its own
// name"; 5: "drop it, fix makes the value"; 6: "Keep the guard for now then - flag the usage of it"; 10:
// "^0.5 per hour is valid"; 11: "keep formula meaning with at most/at least"; 14: "yellow flag, whole
// connection".
import { describe, expect, it } from "vitest";
import type { Item, Journey, Thing } from "../src/items/items";
import { linkKindsIn, newFeature, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn, newModel } from "../src/world/models";
import { activateFeature, setFeatureValue } from "../src/world/features";
import { crossingKey } from "../src/world/crossings";
import { addAlong } from "../src/world/along";
import { applyModifiers, modifierWords, readModifier, scaled, type Modifier } from "../src/world/modifiers";
import { flagsIn } from "../src/world/kinds";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;
const stops = ["averheim", "kleindorf", "hof"];

function world() {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const thing = (name: string): Thing => ({ key: key(name), kind: "thing", world: W, name, kinds: [place], fields: [] });
  let items: Item[] = [...start, ...stops.map(thing)];
  const road = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const links: string[] = [];
  [10, 5].forEach((length, i) => {
    const made = join(items, W, key(stops[i]), road, key(stops[i + 1]));
    items = setLinkValue(made.items, made.link!, "length", String(length));
    links.push(made.link!);
  });
  items = addReadyMadeModels(items, W);
  items = items.map((i) => (i.key === key("kleindorf") ? { ...(i as Thing), fields: [{ field: "length", value: "2" }] } : i));
  const model = (name: string) => modelsIn(items, W).find((m) => m.name === name)!;
  return { get items() { return items; }, set items(v) { items = v; }, links, model, journey: (extra: Partial<Journey> = {}): Journey => ({ places: stops.map(key), links, ...extra }) };
}

describe("a crossing's own model decides it (decision 1)", () => {
  it("by nodes on the journey, a crossing set to Speed is still crossed, by its size", () => {
    const w = world();
    const nodes = w.model("Nodes per unit time").key;
    expect(workOutJourney(w.items, w.journey({ model: nodes })).legs).toHaveLength(2);
    const r = workOutJourney(w.items, w.journey({ model: nodes, stretches: [{ link: crossingKey(key("kleindorf")), model: w.model("Speed").key }] }));
    expect(r.legs.map((l) => l.crossing)).toEqual([undefined, key("kleindorf"), undefined]);
    expect(r.legs[1].length).toBe(2);
  });

  it("by Speed on the journey, a crossing set to nodes isn't", () => {
    const w = world();
    expect(workOutJourney(w.items, w.journey({ model: w.model("Speed").key })).legs).toHaveLength(3);
    const r = workOutJourney(w.items, w.journey({ model: w.model("Speed").key, stretches: [{ link: crossingKey(key("kleindorf")), model: w.model("Nodes per unit time").key }] }));
    expect(r.legs).toHaveLength(2);
  });
});

describe("modifiers (decisions 10, 11)", () => {
  const mod = (text: string): Modifier => ({ ...readModifier(text)!, text, from: "Marsh" });

  it("a power per time builds up: ^0.5 per hour, over 2 hours, is ^0.25", () => {
    expect(scaled(mod("^0.5 per hour"), 2).n).toBeCloseTo(0.25, 9);
    expect(applyModifiers(16, [mod("^0.5 per hour")], 2).value).toBeCloseTo(2, 9);
  });

  it("at most and at least read as min and max, with their formula meaning, and read back so", () => {
    expect(readModifier("at most 6")).toMatchObject({ op: "min", n: 6 });
    expect(readModifier("At least 2")).toMatchObject({ op: "max", n: 2 });
    expect(applyModifiers(9, [mod("at most 6")]).value).toBe(6);
    expect(applyModifiers(1, [mod("at least 2")]).value).toBe(2);
    expect(modifierWords(mod("min(6)"))).toBe("at most 6");
    expect(modifierWords(mod("max(2)"))).toBe("at least 2");
  });

  it("a fix, at most or at least per time is flagged: the per has no effect", () => {
    const w = world();
    const marsh = newFeature(w.items, W, "Marsh", "feature", { on: ["items"], fields: [{ name: "speed" }, { name: "drag" }] });
    w.items = activateFeature([...w.items, marsh], key("hof"), marsh.key).items;
    w.items = setFeatureValue(w.items, key("hof"), marsh.key, "speed", "fix(3) per hour");
    w.items = setFeatureValue(w.items, key("hof"), marsh.key, "drag", "^0.5 per hour");
    const flags = flagsIn(w.items, W).filter((f) => f.why.includes("has no effect"));
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ level: "info", item: key("hof") });
    expect(flags[0].why).toContain("fix(3) per hour");
  });
});

describe("a feature's fix makes the value; an add adjusts (decision 5)", () => {
  it("on a connector with nothing set, + 2 adds to the default, fix(2) makes it", () => {
    const w = world();
    const paved = newFeature(w.items, W, "Paved", "feature", { on: ["connectors"], fields: [{ name: "speed" }] });
    w.items = activateFeature([...w.items, paved], w.links[0], paved.key).items;
    const speed = () => workOutJourney(w.items, w.journey({ model: w.model("Speed").key })).legs[0].inputs.find((v) => v.input === "base_speed");
    w.items = setFeatureValue(w.items, w.links[0], paved.key, "speed", "+ 2");
    expect(speed()).toMatchObject({ value: 12, from: "default" });
    w.items = setFeatureValue(w.items, w.links[0], paved.key, "speed", "fix(2)");
    expect(speed()).toMatchObject({ value: 2, from: "connector" });
  });
});

describe("the slice's outputs, a feeder's by its own name (decision 3)", () => {
  it("a feeder giving pace into Speed's base_speed: pace is read in the slice, as well as speed", () => {
    const w = world();
    const pace = newModel(w.items, W, "Pace", { rate: "8", inputs: [], output: "pace" });
    w.items = [...w.items, pace];
    const setup = { id: "m1", model: w.model("Speed").key, inputs: [{ name: "base_speed", model: { id: "m2", model: pace.key } }] };
    const r = workOutJourney(w.items, w.journey({ setup }));
    const out = r.legs[0].outputsAt!(0.5, {});
    expect(out.pace).toBe(8);
    expect(out.speed).toBe(8);
  });
});

describe("the guard, flagged (decision 6)", () => {
  it("Mud's × 0.5 halves base_speed once, and says it isn't applied again to Speed's output", () => {
    const w = world();
    const mud = newFeature(w.items, W, "Mud", "feature", { on: ["connectors"], fields: [{ name: "speed" }] });
    w.items = activateFeature([...w.items, mud], w.links[0], mud.key).items;
    w.items = setFeatureValue(w.items, w.links[0], mud.key, "speed", "*0.5");
    const r = workOutJourney(w.items, w.journey({ model: w.model("Speed").key, applyModifiers: "yes" }));
    expect(r.legs[0].inputs.find((v) => v.input === "base_speed")?.value).toBe(5);
    const told = r.flags.filter((f) => f.why.includes("not applied again"));
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ level: "info", leg: 0 });
    expect(told[0].why).toContain("Mud");
  });
});

describe("each leg counts one, in parts (decision 4)", () => {
  it("a connection split at what sits on it counts 1 in all, each part its share: 0, 0.35, 1", () => {
    const w = world();
    const nodes = w.model("Nodes per unit time").key;
    const whole = workOutJourney(w.items, w.journey({ model: nodes }));
    w.items = addAlong(w.items, w.links[0], { text: "The Bell", measuredFrom: key("averheim"), fields: [{ field: "length", value: "3.5" }] }).items;
    const split = workOutJourney(w.items, w.journey({ model: nodes, splitAll: true }));
    expect(split.legs.map((l) => l.share)).toEqual([[0, 0.35], [0.35, 1], [0, 1]]);
    const took = (n: number) => split.legs[n].end! - split.legs[n].start!;
    const one = whole.legs[0].end! - whole.legs[0].start!;
    expect(took(0)).toBeCloseTo(0.35 * one, 6);
    expect(took(0) + took(1)).toBeCloseTo(one, 6);
    expect(split.end).toBeCloseTo(whole.end!, 6);
  });
});

describe("things at the same position combine (decision 4)", () => {
  it("two things at 35% make no extra part of their own: the time is the same", () => {
    const w = world();
    const nodes = w.model("Nodes per unit time").key;
    const whole = workOutJourney(w.items, w.journey({ model: nodes }));
    w.items = addAlong(w.items, w.links[0], { text: "The Bell", measuredFrom: key("averheim"), fields: [{ field: "length", value: "3.5" }] }).items;
    w.items = addAlong(w.items, w.links[0], { text: "The Ford", measuredFrom: key("averheim"), fields: [{ field: "length", value: "3.5" }] }).items;
    const split = workOutJourney(w.items, w.journey({ model: nodes, splitAll: true }));
    expect(split.flags.filter((f) => f.level === "break")).toEqual([]);
    expect(split.legs.map((l) => l.share)).toEqual([[0, 0.35], [0.35, 0.35], [0.35, 1], [0, 1]]);
    expect(split.end).toBeCloseTo(whole.end!, 6);
  });
});
