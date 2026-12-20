// A journey's models, keyed to the variables they give (owner, 11 Dec): "it should just be 'add another
// model' (so you can add as many as you want)"; "the final calc should only be able to take the input for
// one variable from one model … the number of required models/asked for models should be keyed to the
// input variables"; "a specific model being named as part of a preset, and 'potential' models linked to
// the input variables required"; "model presets more as the package of specific models to prepopulate
// with".
//
// Each model gives one variable: a travel model, how fast; a wait model, the wait at a place; a carried
// model, its value (weariness). A package gives what its models give. On a journey:
//   - the list: models and packages added, opened in order (a pool);
//   - the wiring: the journey reads how fast (always) and the wait (if a wait model is on the list); each
//     model reads the names in its formulas that aren't its inputs (weariness), and so on down. Each
//     reader takes each variable from one model: the one chosen for that reader, else the first on the
//     list that gives it. So the speed can take one weariness and another factor a different one;
//   - what's needed: a variable read that nothing on the list gives, with the models that could.
// Nothing else is asked for: no wait model unless one is added.
// Build log "11 Dec 2026: World — a journey's models by variable, model packages".

import type { Item, Journey, Model } from "../items/items";
import { namesIn, readFormula } from "./formula";
import { thingOf, modelOf } from "./lookups";
import { byName } from "./world";

export const HOW_FAST = "how fast";
export const WAIT = "wait";
const BUILT_IN = ["t", "length", "wait"];

// The variable a model gives.
export function variableOf(model: Model): string | undefined {
  if (isTravelModel(model)) return HOW_FAST;
  if (model.measure === "wait") return WAIT;
  if (model.measure === "carried") return model.carries?.trim() || undefined;
  return undefined;
}

// A travel model: a rate of an amount (length, or another field), or by nodes.
export function isTravelModel(model: Model): boolean {
  return model.measure === "length" || model.measure === "places";
}

// What a travel model's output is a rate of (owner, 13 Dec): a field (blank: length); by nodes, none.
export function amountName(model: Model | undefined): string | undefined {
  if (model?.measure !== "length") return undefined;
  return model.of?.trim() || "length";
}

// What a model gives, by name (owner, 12 Dec: named before the = of its formula line): its own `output`,
// a carried model's value, else speed (travel) or wait. model-lines.ts.
export function outputOf(model: Model): string {
  if (model.measure === "carried") return model.carries?.trim() || "";
  if (model.output?.trim()) return model.output.trim();
  return model.measure === "wait" ? "wait" : model.measure === "package" ? "" : "speed";
}

// A model that reads the name it gives (owner, 12 Dec: "speed is both input and output. Shouldn't be
// allowed"): what to say, or undefined.
export function outputClash(model: Model): string | undefined {
  const out = outputOf(model);
  if (!out || model.measure === "carried" || model.measure === "package") return undefined;
  const read = [...model.inputs.map((i) => i.name), ...variablesRead(model)];
  return read.includes(out) ? `${model.name} gives ${out} and also reads ${out}: a model can't read what it gives. Rename the input (base_${out}, say: its fields can still be read by naming them under "Reads"), or name what it gives differently.` : undefined;
}

// Whether a change may be saved (owner, 12 Dec: "the error messages in models lag"): refused only if it
// makes a clash where there was none. A model already clashing takes each half of the fix (the formula,
// then the input), its warning staying until both are done.
export function newClash(before: Model, after: Model): string | undefined {
  return outputClash(before) ? undefined : outputClash(after);
}

// The clash fixed in one step: the name it reads becomes base_<name> in the formula and its input, and
// that input still reads the field named <name> (Moving Pace's speed, say), unless it names its own.
export function fixClash(model: Model): Model {
  const out = outputOf(model);
  if (!outputClash(model)) return model;
  const taken = new Set([...model.inputs.map((i) => i.name), ...variablesRead(model)]);
  let base = `base_${out}`;
  for (let n = 2; taken.has(base); n++) base = `base_${out}${n}`;
  const word = new RegExp(`(?<![\\w.])${out.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`, "g");
  const rate = model.rate.replace(word, base);
  const had = model.inputs.some((i) => i.name === out);
  const inputs = had
    ? model.inputs.map((i) => (i.name === out ? { ...i, name: base, reads: i.reads?.length ? i.reads : [out] } : i))
    : [...model.inputs, { name: base, reads: [out] }];
  return { ...model, rate, inputs };
}

// How a variable reads on the card.
export function variableWords(variable: string): string {
  return variable === HOW_FAST ? "Travel" : variable === WAIT ? "Wait at places" : variable;
}

// The groups a model is offered under when adding one to a journey (owner, 11 Dec: "your model groups
// as a dropdown … collect packages under their main purpose as well, although maybe they could fall
// into multiple groups"): a model, the variable it gives; a package, each variable its models give
// (Speed with weariness: How fast and weariness), and Packages.
export const PACKAGES = "Packages";
const NOT_NAMED = "Not named yet";
export function modelGroups(items: Item[], model: Model): string[] {
  if (model.measure !== "package") return [variableWords(variableOf(model) ?? NOT_NAMED)];
  const gives = openModels(items, [model.key]).map((m) => variableOf(m)).filter((v): v is string => !!v);
  return [...new Set(gives.map(variableWords)), PACKAGES];
}

// Groups in the order they're offered: How fast, Wait at places, running totals A–Z, Not named yet,
// Packages.
export function groupOrder(a: string, b: string): number {
  const rank = (g: string) => (g === "Travel" ? 0 : g === "Wait at places" ? 1 : g === NOT_NAMED ? 3 : g === PACKAGES ? 4 : 2);
  return rank(a) - rank(b) || a.localeCompare(b);
}

// Models and packages opened into models, in order, each once (a package in itself stops there).
export function openModels(items: Item[], keys: string[], seen: string[] = []): Model[] {
  const out: Model[] = [];
  for (const key of keys) {
    const m = modelOf(items, key);
    if (!m || seen.includes(key)) continue;
    if (m.measure === "package") out.push(...openModels(items, packageKeys(m), [...seen, key]));
    else out.push(m);
  }
  return out.filter((m, n) => out.findIndex((x) => x.key === m.key) === n);
}

// What a package holds: its top box's models (the wait first, the set-up's, the list).
function packageKeys(m: Model): string[] {
  if (!m.box) return [];
  const inSetup: string[] = [];
  const walk = (s: { model: string; inputs?: { model?: unknown }[] } | undefined) => {
    if (!s) return;
    inSetup.push(s.model);
    for (const i of s.inputs ?? []) walk(i.model as typeof s);
  };
  walk(m.box.setup);
  return [...new Set([...(m.box.waitModel ? [m.box.waitModel] : []), ...(m.box.setupFrom ? [m.box.setupFrom] : []), ...inSetup, ...(m.box.models ?? [])])];
}

// What's on a journey's list: its own, else the earlier single choices.
export function journeyModelKeys(journey: Journey, items?: Item[]): string[] {
  // The wait chosen in the top box first, so it's the wait used; "" (none): no wait model at all.
  if (journey.waitModel !== undefined && journey.models) {
    const others = (journey.models ?? []).filter((k) => !items || modelOf(items, k)?.measure !== "wait");
    return journey.waitModel ? [journey.waitModel, ...others.filter((k) => k !== journey.waitModel)] : others;
  }
  if (journey.models) return journey.models;
  const earlier = [journey.model, journey.waitModel, ...(journey.carried ?? []).map((c) => c.model)].filter((k): k is string => !!k);
  return items ? [...earlier, ...carriedFoundBefore(items, journey, earlier)] : earlier;
}

// A journey saved before it had a list (11 Dec) found its running totals in the world: a value a model
// on it read was carried by the first model in the world carrying it. Kept for those, until a model is
// added to it (its list then holds them).
function carriedFoundBefore(items: Item[], journey: Journey, keys: string[]): string[] {
  const world = thingOf(items, journey.places[0])?.world;
  const carriers = items.filter((i): i is Model => i.kind === "model" && i.world === world && i.measure === "carried");
  const found: string[] = [];
  let models = openModels(items, keys);
  for (let round = 0; round < 10; round++) {
    const given = new Set(models.map(variableOf));
    const read = new Set(models.flatMap(variablesRead).filter((v) => !given.has(v)));
    const more = [...read].map((v) => carriers.find((m) => variableOf(m) === v)).filter((m): m is Model => !!m && !found.includes(m.key));
    if (more.length === 0) break;
    found.push(...more.map((m) => m.key));
    models = [...models, ...more];
  }
  return found;
}

// The models on the list, opened.
export function journeyPool(items: Item[], journey: Journey): Model[] {
  return openModels(items, journeyModelKeys(journey, items));
}

// The journey itself, as the reader of how fast and the wait.
export const JOURNEY = "journey";

// The names a model's formulas read that aren't its inputs or built in: what it needs from other models.
export function variablesRead(model: Model): string[] {
  const texts = model.measure === "carried" ? [model.start, model.rate, model.waiting, model.arriving] : model.measure === "package" ? [] : [model.rate];
  const names = texts.flatMap((text) => {
    const read = text?.trim() ? readFormula(text) : {};
    return read.formula ? namesIn(read.formula) : [];
  });
  const own = model.measure === "carried" ? model.carries?.trim() : undefined;
  const amount = amountName(model); // read as the leg's amount (owner, 14 Dec)
  return [...new Set(names)].filter((n) => !BUILT_IN.includes(n) && n !== own && n !== amount && !model.inputs.some((i) => i.name === n));
}

// The model giving `variable` to `reader` (a model key, or JOURNEY): the one chosen for it, else the first
// on the list that gives it.
export function boundModel(items: Item[], journey: Journey, reader: string, variable: string, pool = journeyPool(items, journey)): Model | undefined {
  const givers = pool.filter((m) => variableOf(m) === variable);
  const chosen = journey.bindings?.find((b) => b.reader === reader && b.variable === variable)?.model;
  return givers.find((m) => m.key === chosen) ?? givers[0];
}

// What the travel models in a world give, by name (speed, pace): read by a running total slice by slice.
export function travelOutputsIn(items: Item[], world: string): string[] {
  return [...new Set(items.filter((i): i is Model => i.kind === "model" && i.world === world && gives(i)).map(outputOf).filter(Boolean))];
}

// The model on the list whose output, by name, a running total reads slice by slice (a travel model's
// speed, or whatever it names it, or a feeder's).
function sliceGiver(pool: Model[], name: string): Model | undefined {
  return pool.find((m) => gives(m) && outputOf(m) === name);
}

// A model whose output a slice gives: a travel model or a feeder to one, not a wait, running total or
// package (owner, 15 Dec: "any output by its own name", a feeder's included).
function gives(m: Model): boolean {
  return m.measure !== "wait" && m.measure !== "carried" && m.measure !== "package";
}

// One link in the journey's wiring: a reader, a variable it reads, and the model giving it (if any), with
// the others on the list that could, and those in the world not on the list.
export type Wire = { reader: string; readerName: string; variable: string; model?: Model; choices: Model[]; potential: Model[]; depth: number };

// The journey's wiring, from the top (how fast, and the wait if a wait model is on the list) down through
// what each model reads, in turn; `more`: models chosen elsewhere (a stretch's, a node's), which read too.
export function journeyWiring(items: Item[], world: string, journey: Journey, more: Model[] = []): Wire[] {
  const pool = journeyPool(items, journey);
  const all = items.filter((i): i is Model => i.kind === "model" && i.world === world);
  const out: Wire[] = [];
  const seen = new Set<string>();
  const wire = (reader: string, readerName: string, variable: string, depth: number) => {
    // A running total may read what the slice gives (owner, 13 Dec: "a running total can read the slice's
    // output"): a model on the list giving that name, read slice by slice, not carried.
    const model = boundModel(items, journey, reader, variable, pool) ?? (modelOf(items, reader)?.measure === "carried" ? sliceGiver(pool, variable) : undefined);
    const choices = pool.filter((m) => variableOf(m) === variable);
    const potential = all.filter((m) => variableOf(m) === variable && !choices.includes(m)).sort(byName);
    out.push({ reader, readerName, variable, model, choices, potential, depth });
    if (model) follow(model, depth + 1);
  };
  const follow = (model: Model, depth: number) => {
    if (seen.has(model.key)) return;
    seen.add(model.key);
    for (const v of variablesRead(model)) wire(model.key, model.name, v, depth);
  };
  wire(JOURNEY, "the journey", HOW_FAST, 0);
  if (pool.some((m) => variableOf(m) === WAIT)) wire(JOURNEY, "the journey", WAIT, 0);
  for (const m of more) follow(m, 1);
  return out;
}

// What's needed and not given: a reader reads a variable that nothing on the list gives.
export function neededWires(wires: Wire[]): Wire[] {
  return wires.filter((w) => !w.model);
}

// The models a journey's wiring reaches (each once): those it actually uses.
export function wiredModels(wires: Wire[]): Model[] {
  const out: Model[] = [];
  for (const w of wires) if (w.model && !out.includes(w.model)) out.push(w.model);
  return out;
}

// Chooses which model gives a variable to a reader (blank: back to the first on the list).
export function bindJourneyModel(journey: Journey, reader: string, variable: string, model: string | undefined): Partial<Journey> {
  const rest = (journey.bindings ?? []).filter((b) => !(b.reader === reader && b.variable === variable));
  const next = model ? [...rest, { reader, variable, model }] : rest;
  return { bindings: next.length ? next : undefined };
}

// Adds a model or package to the list (the earlier single choices moved onto it first). Several may give
// the same variable: each reader takes the first, unless another is chosen for it.
export function addJourneyModel(items: Item[], journey: Journey, key: string): Partial<Journey> {
  const now = journeyModelKeys(journey, items);
  return { models: now.includes(key) || !modelOf(items, key) ? now : [...now, key], ...clearEarlier };
}

export function removeJourneyModel(items: Item[], journey: Journey, key: string): Partial<Journey> {
  const bindings = (journey.bindings ?? []).filter((b) => b.model !== key && b.reader !== key);
  return { models: journeyModelKeys(journey, items).filter((k) => k !== key), bindings: bindings.length ? bindings : undefined, ...clearEarlier };
}

const clearEarlier = { model: undefined, waitModel: undefined, carried: undefined };
