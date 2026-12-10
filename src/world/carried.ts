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
// Ringfenced: a value is carried on a journey only if a model the journey uses reads it, or a carried
// value that is carried reads it. Each slice of time reads the values as they stood at the end of the
// previous slice, so nothing goes round in a circle. journeys.ts runs it.
// Build log "11 Dec 2026: World — carried values".

import type { Item, Journey, Model } from "../items/items";
import { namesIn, readFormula, type Formula } from "./formula";

export type CarriedFormulas = { start?: Formula; rate?: Formula; waiting?: Formula; arriving?: Formula };
export type CarriedPlan = { name: string; model: Model; formulas: CarriedFormulas };
export type CarriedValues = Record<string, number>;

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

// The model carrying a name on this journey: the one chosen, else the only one (or the first, flagged).
export function carrierOf(items: Item[], world: string, journey: Journey, name: string): { model?: Model; others: Model[] } {
  const all = carriedModelsIn(items, world).filter((m) => m.carries!.trim() === name).sort((a, b) => a.name.localeCompare(b.name));
  const chosen = all.find((m) => m.key === journey.carried?.find((c) => c.name === name)?.model);
  const model = chosen ?? all[0];
  return { model, others: all.filter((m) => m !== model) };
}

// What's carried on a journey whose models are `readers`: what they read, and what that reads, in turn.
export function carriedInPlay(items: Item[], world: string, journey: Journey, readers: Model[]): { plan: CarriedPlan[]; notes: string[] } {
  const names = new Set(carriedNamesIn(items, world));
  const plan: CarriedPlan[] = [];
  const notes: string[] = [];
  const wanted = readers.flatMap(namesReadBy).filter((n) => names.has(n));
  for (let i = 0; i < wanted.length; i++) {
    const name = wanted[i];
    if (plan.some((p) => p.name === name)) continue;
    const { model, others } = carrierOf(items, world, journey, name);
    if (!model) continue;
    if (others.length && !journey.carried?.some((c) => c.name === name)) notes.push(`${name}: carried by ${model.name}; ${others.map((m) => m.name).join(", ")} also carry it (choose under Carried values).`);
    const { formulas, problems } = carriedFormulas(model);
    for (const p of problems) notes.push(`${model.name}: ${p}`);
    plan.push({ name, model, formulas });
    for (const more of namesReadBy(model)) if (names.has(more) && !wanted.includes(more)) wanted.push(more);
  }
  return { plan, notes };
}

// The models a journey uses anywhere: its trip, network, stretch, wait, node and item-type models.
export function modelsUsedBy(items: Item[], journey: Journey): Model[] {
  const keys = [journey.model, journey.waitModel, ...(journey.networks ?? []).map((n) => n.model), ...(journey.stretches ?? []).map((s) => s.model), ...(journey.stops ?? []).map((s) => s.model), ...(journey.kinds ?? []).map((k) => k.model)];
  return items.filter((i): i is Model => i.kind === "model" && keys.includes(i.key));
}
