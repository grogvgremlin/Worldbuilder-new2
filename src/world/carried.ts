// Carried values (owner, 11 Dec): "Wait isn't the only thing a place should do - it might remove
// weariness (linked to wait) or cost money …"; asked how: "numbers and ringfence - i.e. only things that
// affect the model(s) in question (bearing in mind that we said there may be interactions with prior
// step). e.g. for our decays, instead of having it embedded in the speed model, speed could take
// weariness at the previous time slice as a factor which is in itself calculated based on prior moving
// time"; "the important thing is that models aren't hardcoded … freedom to do what's wanted from
// simple to complex"; "keep it generic … everything relative to time is per unit time".
//
// A carried value is a model (measure "carried") with a name (`carries`: weariness), a value setting
// off (`start`), how it changes per unit time while moving (`rate`) and while waiting at a place
// (`waiting`), and its new value on reaching a place (`arriving`). Its formulas read its inputs (found as
// any model's are), t, length (moving) or wait (at a place), its own value and other carried values.
// Other models (travel, wait) read a carried value by its name.
//
// Ringfenced: a value is carried on a journey only if the journey's wiring reaches it (journey-models.ts):
// a model the journey uses reads it, through the model chosen for that reader. Each slice of time reads the values as they stood at the end of the
// previous slice, so nothing goes round in a circle. journeys.ts runs it.
// Build log "11 Dec 2026: World — carried values".

import type { Item, Journey, Model } from "../items/items";
import { namesIn, readFormula, type Formula } from "./formula";
import { boundModel, HOW_FAST, JOURNEY, journeyPool, journeyWiring, variablesRead, WAIT, wiredModels, type Wire } from "./journey-models";

export type CarriedFormulas = { start?: Formula; rate?: Formula; waiting?: Formula; arriving?: Formula };
export type CarriedPlan = { key: string; name: string; model: Model; formulas: CarriedFormulas }; // key: the model's; state is kept by it
export type CarriedValues = Record<string, number>; // by carried model key

export function carriedModelsIn(items: Item[], world: string): Model[] {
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
export type Wiring = {
  plan: CarriedPlan[];
  howFast?: Model;
  wait?: Model;
  wires: Wire[];
  env: (reader: Model, state: CarriedValues) => Record<string, number>;
  gives: (reader: Model, variable: string) => boolean;
};

export function wiringFor(items: Item[], world: string, journey: Journey): Wiring {
  const more = modelsChosenElsewhere(items, journey);
  const wires = journeyWiring(items, world, journey, more);
  const pool = journeyPool(items, journey);
  const plan: CarriedPlan[] = wiredModels(wires).filter((m) => m.measure === "carried").map((model) => ({ key: model.key, name: model.carries!.trim(), model, formulas: carriedFormulas(model).formulas }));
  const pairs = new Map<string, [string, string][]>(); // reader key → [variable, model key]
  const pairsOf = (reader: Model) => {
    let got = pairs.get(reader.key);
    if (!got) {
      got = variablesRead(reader).flatMap((v): [string, string][] => {
        const m = boundModel(items, journey, reader.key, v, pool);
        return m ? [[v, m.key]] : [];
      });
      pairs.set(reader.key, got);
    }
    return got;
  };
  const env = (reader: Model, state: CarriedValues) => {
    const out: Record<string, number> = {};
    for (const [v, key] of pairsOf(reader)) if (state[key] !== undefined) out[v] = state[key];
    if (reader.measure === "carried" && reader.carries && state[reader.key] !== undefined) out[reader.carries.trim()] = state[reader.key];
    return out;
  };
  const gives = (reader: Model, variable: string) => pairsOf(reader).some(([v, key]) => v === variable && plan.some((p) => p.key === key));
  const top = (v: string) => wires.find((w) => w.reader === JOURNEY && w.variable === v)?.model;
  return { plan, howFast: top(HOW_FAST), wait: top(WAIT), wires, env, gives };
}

// Models chosen for one stretch, network type, node or item type: they read too.
export function modelsChosenElsewhere(items: Item[], journey: Journey): Model[] {
  const keys = [...(journey.networks ?? []).map((n) => n.model), ...(journey.stretches ?? []).map((s) => s.model), ...(journey.stops ?? []).map((s) => s.model), ...(journey.kinds ?? []).map((k) => k.model)];
  return items.filter((i): i is Model => i.kind === "model" && keys.includes(i.key));
}

// Every model a journey uses: on its list, and chosen anywhere on it.
export function modelsUsedBy(items: Item[], journey: Journey): Model[] {
  return [...journeyPool(items, journey), ...modelsChosenElsewhere(items, journey)];
}
