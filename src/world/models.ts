// Models and events: making and finding them, the ready-made models, and a model's own checks. Moved out of
// journeys.ts (clean-up, 12 Dec); the ready-made packages are made with a `box` since #266. Research: spec/research/propagation-first-principles.md §5
// (the simple models), §6 (a model, an event).


import type { Item, Model, WorldEvent } from "../items/items";
import { newKey } from "./world";
import { namesIn, readFormula } from "./formula";
import { carriedFormulas } from "./carried";
import { setupOfPackage } from "./model-setup";
import { usesModel } from "./event-layers";
import { amountName } from "./journey-models";

// --- Making and finding ------------------------------------------------------------------------------

export function modelsIn(items: Item[], world: string): Model[] {
  return items.filter((i): i is Model => i.kind === "model" && i.world === world);
}

export function eventsIn(items: Item[], world: string): WorldEvent[] {
  return items.filter((i): i is WorldEvent => i.kind === "event" && i.world === world);
}

// A blank name makes a draft (key ""), as for other world items: its card gives it a key once named.
export function newModel(items: Item[], world: string, name: string, extra: Partial<Model> = {}): Model {
  const key = name.trim() ? newKey(items, world, "model", name) : "";
  return { key, kind: "model", world, name: name.trim(), measure: "length", rate: "speed", inputs: [{ name: "speed", default: "10" }], ...extra };
}

export function newEvent(items: Item[], world: string, name: string, extra: Partial<WorldEvent> = {}): WorldEvent {
  const key = name.trim() ? newKey(items, world, "event", name) : "";
  return { key, kind: "event", world, name: name.trim(), ...extra };
}

// The ready-made models (§5, the owner's four, with weariness three ways): copied into the world as
// the owner's own, to change freely or copy as a start for another.
const READY_MADE: Omit<Model, "key" | "kind" | "world">[] = [
  {
    // Owner, 14 Dec: "by places == by nodes?" … "By nodes".
    name: "Nodes per unit time",
    about: "A set number of nodes reached each unit of time, however far apart they are.",
    measure: "places",
    rate: "nodes",
    inputs: [{ name: "nodes", about: "nodes reached per unit time", default: "2" }],
  },
  {
    name: "Distance per unit time",
    about: "A set distance each unit of time, read at the end of each whole unit.",
    measure: "length",
    rate: "distance",
    steps: "whole",
    inputs: [{ name: "distance", about: "distance per unit time", default: "10" }],
  },
  {
    name: "Speed",
    about: "A set speed, read from the transport, the traveller or the connector (a field called speed), else 10.",
    measure: "length",
    rate: "base_speed",
    inputs: [{ name: "base_speed", about: "distance per unit time (a field called speed)", default: "10", reads: ["speed"] }],
  },
  {
    name: "Weariness, stepped",
    about: "Slower each unit of time by a set amount, never below the lowest; the speed changes at the end of each whole unit.",
    measure: "length",
    rate: "max(lowest, start - drop * floor(t))",
    inputs: [
      { name: "start", about: "speed when setting off", default: "12" },
      { name: "drop", about: "speed lost per unit time", default: "2" },
      { name: "lowest", about: "never slower than this", default: "6" },
    ],
  },
  {
    name: "Weariness, continuous",
    about: "Slowing steadily as he goes, never below the lowest.",
    measure: "length",
    rate: "max(lowest, start - drop * t)",
    inputs: [
      { name: "start", about: "speed when setting off", default: "12" },
      { name: "drop", about: "speed lost per unit time", default: "2" },
      { name: "lowest", about: "never slower than this", default: "6" },
    ],
  },
  {
    name: "Weariness, halving",
    about: "The speed above the lowest halves every so often (exponential decay).",
    measure: "length",
    rate: "lowest + (start - lowest) * 0.5 ^ (t / half)",
    inputs: [
      { name: "start", about: "speed when setting off", default: "12" },
      { name: "lowest", about: "never slower than this", default: "6" },
      { name: "half", about: "time for the speed above the lowest to halve", default: "2" },
    ],
  },
];

// The ready-made wait model (owner, 10 Dec: a node's wait from "different fields on different features,
// effectively a model of its own"): as long as the place's rest adds up to, its own and its features'.
READY_MADE.push({
  name: "Rest at stops",
  about: "Waits at a place on the way as long as its rest adds up to: its own rest field and its features' (a rest house's), else none.",
  measure: "wait",
  rate: "rest",
  inputs: [{ name: "rest", about: "time spent there", default: "0" }],
});

// Ready-made carried values (owner, 11 Dec): weariness carried from place to place, gained while moving
// and lost while resting; and a speed it slows. Starting points to change or copy, nothing built in.
READY_MADE.push(
  {
    name: "Weariness, carried",
    about: "Weariness carried along: it grows while moving and falls away while resting at a place.",
    measure: "carried",
    carries: "weariness",
    start: "0",
    rate: "tiring",
    waiting: "-weariness / recovery",
    inputs: [
      { name: "tiring", about: "weariness gained per unit time on the move", default: "1" },
      { name: "recovery", about: "the time a rest takes to clear most of it (about two thirds per recovery)", default: "1" },
    ],
  },
  {
    name: "Speed, slowed by weariness",
    about: "A speed that falls as weariness builds up (read from the carried weariness), never below the lowest.",
    measure: "length",
    rate: "max(lowest, base_speed - slowing * weariness)",
    inputs: [
      { name: "base_speed", about: "distance per unit time when fresh (a field called speed)", default: "10", reads: ["speed"] },
      { name: "slowing", about: "speed lost per point of weariness", default: "1" },
      { name: "lowest", about: "never slower than this", default: "2" },
    ],
  },
);

// Ready-made packages (owner, 11 Dec: "models should also be able to come as packages/dependencies so I
// don't need to load a bunch individually (e.g. vanilla speed, speed with weariness)"). Their top box's
// `models` name the ready-made models here; as they're added, the names become the world's keys and the
// box gets its set-up, worked out from them (model-setup.ts setupOfPackage).
READY_MADE.push(
  {
    name: "Speed (vanilla)",
    about: "A set speed, nothing else.",
    measure: "package",
    rate: "",
    box: { models: ["Speed"] },
    inputs: [],
  },
  {
    name: "Speed with weariness",
    about: "A speed slowed by weariness carried along: weariness grows on the move and falls away at rest.",
    measure: "package",
    rate: "",
    box: { models: ["Speed, slowed by weariness", "Weariness, carried"] },
    inputs: [],
  },
);

// The ready-made models the world hasn't got (by name). The "+ Add the ready-made" buttons show only
// while this has any, so they go once all are added (owner, 11 Dec).
export function missingReadyMade(items: Item[], world: string): typeof READY_MADE {
  const have = new Set(modelsIn(items, world).map((m) => m.name));
  return READY_MADE.filter((m) => !have.has(m.name));
}

// The ready-made models not in the world yet (by name), added.
export function addReadyMadeModels(items: Item[], world: string): Item[] {
  const have = new Set(modelsIn(items, world).map((m) => m.name));
  const out = [...items];
  const keyOf = (name: string) => modelsIn(out, world).find((x) => x.name === name)?.key ?? name;
  for (const m of READY_MADE) {
    if (have.has(m.name)) continue;
    const made: Model = { ...structuredClone(m), key: newKey(out, world, "model", m.name), kind: "model", world };
    if (made.box?.models) {
      made.box.models = made.box.models.map(keyOf);
      const setup = setupOfPackage([...out, made], made);
      if (setup) made.box = { setup, setupFollows: false, ...made.box };
    }
    out.push(made);
  }
  return out;
}

// --- A model's own checks ----------------------------------------------------------------------------

// Names every formula can read without an input: t (time since setting off, in units of time) and
// length (this stretch's length).
export const BUILT_IN: { name: string; about: string }[] = [
  { name: "t", about: "time since setting off" },
  { name: "length", about: "this leg's length" },
];

// A model saved in a shape no longer read (owner, 13 Dec: "if I can get into it and the erroring
// thumbnails are flagged I'll delete them … Give it a red one"): an input whose `reads` is one name, from
// before 10 Dec. Not converted (owner, 12 Dec): flagged red, to be removed and made again.
export function olderShape(model: Model): string | undefined {
  const old = model.inputs.find((i) => i.reads !== undefined && !Array.isArray(i.reads));
  return old ? `${model.name} was saved in an older shape (its input ${old.name} reads one name, from before 10 Dec): remove it and make it again` : undefined;
}

// The first model an event uses that's in an older shape (olderShape), if any.
export function olderModelOf(items: Item[], world: string, journey: WorldEvent["journey"]): Model | undefined {
  return modelsIn(items, world).find((m) => olderShape(m) && usesModel(journey, m.key, items));
}

// What's wrong with a model: a formula that can't be read, a name it reads that isn't an input, an
// input name that isn't a plain word.
// `carried`: the names carried in the world, which any formula may read (carried.ts).
// `slice`: what the world's travel models give (speed), which a carried value may read slice by slice
// (owner, 13 Dec).
export function modelProblems(model: Model, carried: string[] = [], slice: string[] = []): string[] {
  const out: string[] = [];
  const known = new Set([...BUILT_IN.map((b) => b.name), ...model.inputs.map((i) => i.name), ...carried, ...(amountName(model) ? [amountName(model)!] : [])]);
  if (model.measure === "package") return out; // a list of models: no formula of its own
  if (model.measure === "carried") {
    const name = model.carries?.trim() ?? "";
    if (!name) out.push("Give the value a name (weariness, money): other models read it by that name.");
    else if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) out.push(`"${name}" can't be used in a formula: one word, letters, digits and _.`);
    known.add(name);
    known.add("wait");
    for (const s of slice) known.add(s);
    const { formulas, problems } = carriedFormulas(model);
    out.push(...problems);
    for (const f of Object.values(formulas)) for (const n of f ? namesIn(f) : []) if (!known.has(n)) out.push(`A formula reads ${n}, which isn't an input, a carried value or what a travel model gives: add it below.`);
  } else {
    const read = readFormula(model.rate);
    if (read.problem) out.push(`The formula: ${read.problem}.`);
    for (const name of read.formula ? namesIn(read.formula) : []) if (!known.has(name)) out.push(`The formula reads ${name}, which isn't an input or a carried value: add it below.`);
  }
  for (const i of model.inputs) if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(i.name)) out.push(`"${i.name}" can't be used in a formula: one word, letters, digits and _.`);
  return out;
}
