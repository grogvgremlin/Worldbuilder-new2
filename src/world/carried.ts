// Running totals (owner, 11 Dec): "Wait isn't the only thing a place should do - it might remove
// weariness (linked to wait) or cost money …"; asked how: "numbers and ringfence - i.e. only things that
// affect the model(s) in question (bearing in mind that we said there may be interactions with prior
// step). e.g. for our decays, instead of having it embedded in the speed model, speed could take
// weariness at the previous time slice as a factor which is in itself calculated based on prior moving
// time"; "the important thing is that models aren't hardcoded … freedom to do what's wanted from
// simple to complex"; "keep it generic … everything relative to time is per unit time".
//
// A running total is a model (measure "carried") with a name (`carries`: weariness), a value setting
// off (`start`), how it changes per unit time while moving (`rate`) and while waiting at a place
// (`waiting`), and its new value on reaching a place (`arriving`). Its formulas read its inputs (found as
// any model's are), t, length (moving) or wait (at a place), its own value and other running totals.
// Other models (travel, wait) read a running total by its name.
//
// Ringfenced: a value is carried on a journey only if the journey's wiring reaches it (journey-models.ts):
// a model the journey uses reads it, through the model chosen for that reader. Each slice of time reads the values as they stood at the end of the
// previous slice, so nothing goes round in a circle. journeys.ts runs it.
// Build log "11 Dec 2026: World — running totals".

import type { Item, Journey, Model, ModelSlot } from "../items/items";
import { slotGives, slotsIn, slotValues, type SlotContext } from "./model-setup";
import { namesIn, readFormula, type Formula } from "./formula";
import { boundModel, HOW_FAST, JOURNEY, journeyPool, journeyWiring, variablesRead, WAIT, wiredModels, type Wire } from "./journey-models";
import { modelOf } from "./lookups";

type CarriedFormulas = { start?: Formula; rate?: Formula; waiting?: Formula; arriving?: Formula };
// key: the model's (or its slot's); state is kept by it. `inside`: a feature's model used in its place there
// (owner, 15 Dec), the feature's name.
export type CarriedPlan = { key: string; name: string; model: Model; formulas: CarriedFormulas; inside?: string };
export type CarriedValues = Record<string, number>; // by carried model key

function carriedModelsIn(items: Item[], world: string): Model[] {
  return items.filter((i): i is Model => i.kind === "model" && i.world === world && i.measure === "carried" && !!i.carries?.trim());
}

// The names carried in a world (for checking formulas), each once.
export function carriedNamesIn(items: Item[], world: string): string[] {
  return [...new Set(carriedModelsIn(items, world).map((m) => m.carries!.trim()))];
}

// The texts of a carried model's formulas, by what each is for.
function carriedTexts(model: Model): Record<keyof CarriedFormulas, string | undefined> {
  return { start: model.start, rate: model.rate, waiting: model.waiting, arriving: model.arriving };
}

// Every name a model's formulas read.
export function namesReadBy(model: Model): string[] {
  const texts = model.measure === "carried" ? Object.values(carriedTexts(model)) : [model.rate];
  return [...new Set(texts.flatMap((text) => {
    const read = text?.trim() ? readFormula(text) : {};
    return read.formula ? namesIn(read.formula) : [];
  }))];
}

// Its formulas read; problems back in words ("While moving: …").
const WORDS: Record<keyof CarriedFormulas, string> = { start: "Setting off", rate: "While moving", waiting: "While waiting", arriving: "On arriving" };
export function carriedFormulas(model: Model): { formulas: CarriedFormulas; problems: string[] } {
  const formulas: CarriedFormulas = {};
  const problems: string[] = [];
  for (const [part, text] of Object.entries(carriedTexts(model)) as [keyof CarriedFormulas, string | undefined][]) {
    if (!text?.trim()) continue;
    const read = readFormula(text);
    if (read.formula) formulas[part] = read.formula;
    else problems.push(`${WORDS[part]}: ${read.problem}.`);
  }
  return { formulas, problems };
}

// --- On a journey: the wiring (journey-models.ts) decides which model gives each reader each variable ---

// What a journey carries: every carried model its wiring reaches, each once (by model: two models giving
// weariness are two values; the same model read by two readers is one). `env` gives a reader's formula its
// variables: each from the model wired to it for that reader (a carried model also reads its own value).
// A reader is named by key: a model's key, or with a set-up (model-setup.ts) its slot's id, so two
// instances of one model are two readers. `ctx` (where it's read: what's found there, t, length or wait)
// lets a set-up's feeders be worked out there and then.
export type Wiring = {
  plan: CarriedPlan[];
  howFast?: Model;
  topKey?: string; // the reader key of how fast: its slot's id with a set-up, else the model's key
  wait?: Model;
  wires: Wire[];
  env: (reader: string, state: CarriedValues, ctx?: SlotContext) => Record<string, number>;
  gives: (reader: string, variable: string) => boolean;
  flat?: (reader: string, name: string) => { value: number; fixed?: boolean } | undefined; // a set-up's flat value for a reader's name (Fixed: no modifiers)
  readerOf: (model: Model) => string; // a model chosen elsewhere (a stretch's) read as its first instance, or itself
};

export function wiringFor(items: Item[], world: string, journey: Journey): Wiring {
  const more = modelsChosenElsewhere(items, journey);
  const wires = journeyWiring(items, world, journey, more);
  if (journey.setup) return wiringFromSetup(items, journey.setup, wires);
  const pool = journeyPool(items, journey);
  const plan: CarriedPlan[] = wiredModels(wires).filter((m) => m.measure === "carried").map((model) => ({ key: model.key, name: model.carries!.trim(), model, formulas: carriedFormulas(model).formulas }));
  const pairs = new Map<string, [string, string][]>(); // reader key → [variable, model key]
  const readerModel = (key: string) => modelOf(items, key);
  const pairsOf = (reader: string) => {
    let got = pairs.get(reader);
    if (!got) {
      const m = readerModel(reader);
      got = m ? variablesRead(m).flatMap((v): [string, string][] => {
        const b = boundModel(items, journey, reader, v, pool);
        return b ? [[v, b.key]] : [];
      }) : [];
      pairs.set(reader, got);
    }
    return got;
  };
  const env = (reader: string, state: CarriedValues) => {
    const out: Record<string, number> = {};
    for (const [v, key] of pairsOf(reader)) if (state[key] !== undefined) out[v] = state[key];
    const m = readerModel(reader);
    if (m?.measure === "carried" && m.carries && state[reader] !== undefined) out[m.carries.trim()] = state[reader];
    return out;
  };
  const gives = (reader: string, variable: string) => pairsOf(reader).some(([v, key]) => v === variable && plan.some((p) => p.key === key));
  const top = (v: string) => wires.find((w) => w.reader === JOURNEY && w.variable === v)?.model;
  const howFast = top(HOW_FAST);
  return { plan, howFast, topKey: howFast?.key, wait: top(WAIT), wires, env, gives, readerOf: (m) => m.key };
}

// With a set-up: how fast is its top model; every carried model in it is carried, once per instance (by
// slot id); each reader's names come from its slot (flat values, feeders). The wait is the journey's as
// before (its list).
function wiringFromSetup(items: Item[], setup: ModelSlot, wires: Wire[]): Wiring {
  const slots = slotsIn(setup);
  const plan: CarriedPlan[] = [...slots.values()].flatMap((s) => {
    const model = modelOf(items, s.model);
    return model?.measure === "carried" && model.carries?.trim() ? [{ key: s.id, name: model.carries.trim(), model, formulas: carriedFormulas(model).formulas }] : [];
  });
  const env = (reader: string, state: CarriedValues, ctx?: SlotContext) => {
    const slot = slots.get(reader);
    // A reader outside the set-up (the wait model, a stretch's model): the running totals by name, the
    // first instance of each.
    if (!slot) {
      const out: Record<string, number> = {};
      for (const p of plan) if (out[p.name] === undefined && state[p.key] !== undefined) out[p.name] = state[p.key];
      return out;
    }
    const out = slotValues(items, slots, slot, state, ctx ?? { find: () => undefined, t: 0 });
    const m = modelOf(items, slot.model);
    if (m?.measure === "carried" && m.carries && state[reader] !== undefined) out[m.carries.trim()] = state[reader];
    return out;
  };
  const gives = (reader: string, variable: string) => (slots.has(reader) ? slotGives(slots, slots.get(reader), variable) : plan.some((p) => p.name === variable));
  const waitTop = wires.find((w) => w.reader === JOURNEY && w.variable === WAIT)?.model;
  const readerOf = (m: Model) => [...slots.values()].find((s) => s.model === m.key)?.id ?? m.key;
  const flat = (reader: string, name: string) => flatOf(slots, reader, name);
  return { plan, howFast: modelOf(items, setup.model), topKey: setup.id, wait: waitTop, wires, env, gives, flat, readerOf };
}

// A stretch's or network type's own set-up (owner, 12 Dec), read on that stretch: its slots give their
// names (flat values, feeders worked out there and then); a carried model in it reads the journey's value
// of that model (its first instance), else of that name, so values still carry from stretch to stretch.
export function levelWiring(items: Item[], journey: Wiring, setup: ModelSlot): Wiring {
  const slots = slotsIn(setup);
  const carriedKey = (slot: ModelSlot): string | undefined => {
    const m = modelOf(items, slot.model);
    if (m?.measure !== "carried") return undefined;
    return (journey.plan.find((p) => p.model.key === m.key) ?? journey.plan.find((p) => p.name === m.carries?.trim()))?.key;
  };
  const mapped = (state: CarriedValues): CarriedValues => {
    const out: CarriedValues = {}; // by this set-up's own slot ids only

    for (const s of slots.values()) {
      const k = carriedKey(s);
      if (k && state[k] !== undefined) out[s.id] = state[k];
    }
    return out;
  };
  const env = (reader: string, state: CarriedValues, ctx?: SlotContext) => {
    const slot = slots.get(reader);
    if (!slot) return journey.env(reader, state, ctx);
    return slotValues(items, slots, slot, mapped(state), ctx ?? { find: () => undefined, t: 0 });
  };
  const gives = (reader: string, variable: string) => (slots.has(reader) ? slotGives(slots, slots.get(reader), variable) : journey.gives(reader, variable));
  const flat = (reader: string, name: string) => {
    if (!slots.has(reader)) return journey.flat?.(reader, name);
    return flatOf(slots, reader, name);
  };
  return { ...journey, howFast: modelOf(items, setup.model), topKey: setup.id, env, gives, flat };
}

// A slot's flat value for a name, and whether it's Fixed (owner, 13 Dec).
function flatOf(slots: Map<string, ModelSlot>, reader: string, name: string): { value: number; fixed?: boolean } | undefined {
  const input = slots.get(reader)?.inputs?.find((i) => i.name === name);
  const n = input?.value === undefined ? NaN : Number(input.value);
  return Number.isFinite(n) ? { value: n, ...(input?.fixed ? { fixed: true } : {}) } : undefined;
}

// Models chosen for one stretch, network type, node or item type: they read too.
function modelsChosenElsewhere(items: Item[], journey: Journey): Model[] {
  const keys = [...(journey.networks ?? []).map((n) => n.model), ...(journey.stretches ?? []).map((s) => s.model), ...(journey.stops ?? []).map((s) => s.model), ...(journey.kinds ?? []).map((k) => k.model)];
  return items.filter((i): i is Model => i.kind === "model" && keys.includes(i.key));
}

// The running totals by name (each name's first), for a model read outside the set-up.
export function totalsByName(plan: CarriedPlan[], carried: CarriedValues): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of plan) if (out[p.name] === undefined && carried[p.key] !== undefined) out[p.name] = carried[p.key];
  return out;
}

// What a running total's formula reads from the others: through the wiring, or (a feature's model) by name,
// itself included.
export function totalsFor(wiring: Wiring, p: CarriedPlan, carried: CarriedValues, ctx?: SlotContext): Record<string, number> {
  if (!p.inside) return wiring.env(p.key, carried, ctx);
  return { ...totalsByName(wiring.plan, carried), ...(carried[p.key] !== undefined ? { [p.name]: carried[p.key] } : {}) };
}
