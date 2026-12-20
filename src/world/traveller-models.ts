// The traveller's models (owner, 15 Dec: "This is more about putting models on features … wherever something
// interacts - the weariness example"; build log "15 Dec: the traveller's models, and models on features",
// points 1–2). What moves (the item, or one of its templates, such as its race) can name a model for a
// variable: Dwarf names "Dwarf weariness", so a dwarf tires his own way on any journey.
//
//   - Two roles, kept apart: `during` (how a value changes while the event runs: a travel model, a wait, a
//     running total) and `afterwards` (back to its baseline once the event is over). Afterwards is kept but
//     not used yet (owner, 15 Dec: "park afterwards for now": it needs the timeline).
//   - Each model gives one variable, so the list needs no names: the first naming a variable wins, the
//     item's own, then its templates in its order, each before those it's a flavour of.
//   - Where it sits (owner: "above the package and template, below the event"; "show that in the settings
//     and allow it to be rearranged so that traveller can come above event"): over the package and template,
//     under the event's own choice; World → Settings can put it over the event's too.
//   - Everything below (a network type's, an item type's, a leg's own model, features) applies as before.
//
// Applied when the event is worked out (`withTravellerModels`), never written onto the event: the set-up's
// slot for that variable takes the traveller's model, its flat values kept for the names the new model reads.

import type { Item, Journey, Model, ModelSlot, Thing, ThingKind } from "../items/items";
import { HOW_FAST, WAIT, journeyModelKeys, openModels, variableOf } from "./journey-models";
import { kindLines } from "./kinds";
import { modelOf, thingKindOf, thingOf } from "./lookups";
import { mendSetup, namesTaken, setupModels, slotsIn } from "./model-setup";
import { worldSettings, type TravellerOrder } from "./world-settings";

export type ModelRole = "during" | "afterwards";
export const ROLE_WORDS: Record<ModelRole, string> = { during: "During an event", afterwards: "Afterwards" };

// One of the traveller's models: the variable it gives, the model, and who names it (Bob, or Dwarf).
export type TravellerModel = { variable: string; model: Model; from: string };

// The models a holder (an item, a template, a feature) names in one role, as stored.
export function namedModels(holder: { models?: { during?: string[]; afterwards?: string[] } } | undefined, role: ModelRole): string[] {
  return holder?.models?.[role] ?? [];
}

// A holder's models with one role's list changed (absent when nothing's left).
export function withNamedModels<T extends { models?: { during?: string[]; afterwards?: string[] } }>(holder: T, role: ModelRole, keys: string[]): T {
  const models = { ...(holder.models ?? {}), [role]: keys.length ? keys : undefined };
  if (!models.during) delete models.during;
  if (!models.afterwards) delete models.afterwards;
  const { models: _was, ...rest } = holder;
  return (Object.keys(models).length ? { ...rest, models } : rest) as T;
}

// Who speaks for what moves, nearest first: the item itself, then each of its templates and the templates
// they're flavours of (a generic template: itself and those above it).
function speakers(items: Item[], what: string | undefined): (Thing | ThingKind)[] {
  if (!what) return [];
  const thing = thingOf(items, what);
  const kind = thing ? undefined : thingKindOf(items, what);
  const kinds = thing ? thing.kinds : kind ? [kind.key] : [];
  const world = thing?.world ?? kind?.world ?? "";
  return [...(thing ? [thing] : []), ...kindLines(items, world, kinds)];
}

// One model per variable from holders in order, nearest first: the first naming a variable wins (the
// traveller's own before its templates'; a feature's before its parents'; the nearest feature acting).
export function firstPerVariable(items: Item[], holders: { name: string; keys: string[] }[]): TravellerModel[] {
  const out: TravellerModel[] = [];
  const taken = new Set<string>();
  for (const h of holders) {
    for (const key of h.keys) {
      const model = modelOf(items, key);
      const variable = model && variableOf(model);
      if (!model || !variable || taken.has(variable)) continue;
      taken.add(variable);
      out.push({ variable, model, from: h.name });
    }
  }
  return out;
}

// The traveller's models in one role: one per variable, the nearest naming it winning.
export function travellerModels(items: Item[], what: string | undefined, role: ModelRole = "during"): TravellerModel[] {
  return firstPerVariable(items, speakers(items, what).map((s) => ({ name: s.name, keys: namedModels(s, role) })));
}

// The variables an event chooses a model for itself (its own, not its template's or package's): a plain
// model it picks as its top; its own set-up, detached; a feeder it changes (◆); its wait model; a model it
// adds to its list; a model it binds to a reader. A package it picks is the package's level, not its own.
export function eventChooses(items: Item[], own: Journey): Set<string> {
  const out = new Set<string>();
  const add = (m: Model | undefined) => {
    const v = m && variableOf(m);
    if (v) out.add(v);
  };
  const origin = modelOf(items, own.setupFrom);
  if (origin && origin.measure !== "package") add(origin);
  if (own.setupFollows === false && own.setup) setupModels(items, own.setup).forEach(add);
  for (const d of own.setupDiffs ?? []) if (d.input.model) setupModels(items, d.input.model).forEach(add);
  if (own.waitModel !== undefined) out.add(WAIT);
  openModels(items, own.models ?? []).forEach(add);
  for (const b of own.bindings ?? []) out.add(b.variable);
  return out;
}

// What the traveller's models do on one event: each used, or not used because the event chooses its own.
type TravellerUse = TravellerModel & { used: boolean };

export function travellerUse(items: Item[], own: Journey, what: string | undefined, order: TravellerOrder): TravellerUse[] {
  const chosen = order === "above-event" ? new Set<string>() : eventChooses(items, own);
  return travellerModels(items, what).map((t) => ({ ...t, used: !chosen.has(t.variable) }));
}

// The worked-out journey with the traveller's during models in it. `own`: the event as stored (what it
// chooses itself); `world`: for the order (World → Settings).
export function withTravellerModels(items: Item[], journey: Journey, own: Journey, world: string): Journey {
  const order = worldSettings(items, world).travellerOrder;
  const use = travellerUse(items, own, journey.what, order).filter((u) => u.used);
  if (!use.length) return journey;
  // The list as the event has it, its earlier single choices (`model`, `waitModel`, `carried`) included: a
  // list of its own would otherwise replace them (an event naming its travel model as `model` lost it).
  let out: Journey = { ...journey, models: journeyModelKeys(journey, items) };
  for (const { variable, model } of use) {
    if (variable === WAIT) out.waitModel = model.key;
    out.models = [model.key, ...(out.models ?? []).filter((k) => k !== model.key)];
    const bindings = (out.bindings ?? []).filter((b) => b.variable !== variable);
    out.bindings = bindings.length ? bindings : undefined;
    if (out.setup) out.setup = swapInSetup(items, out.setup, variable, model);
  }
  if (!out.bindings) delete out.bindings;
  // What else the new models read, fed by a model on the list giving it (as choosing them would).
  if (out.setup) out.setup = mendSetup(items, out.setup, openModels(items, [...(out.models ?? []), ...setupModels(items, out.setup).map((m) => m.key)]));
  return out;
}

// A set-up with every slot giving `variable` (how fast: the top) taking `model`; each keeps its id (so an
// instance shared stays shared) and the names it set that the new model reads.
function swapInSetup(items: Item[], top: ModelSlot, variable: string, model: Model): ModelSlot {
  const takes = new Set(namesTaken(model));
  const swap = (s: ModelSlot, isTop: boolean): ModelSlot => {
    const was = modelOf(items, s.model);
    const gives = isTop ? variable === HOW_FAST : !!was && variableOf(was) === variable;
    const inputs = (s.inputs ?? []).map((i) => (i.model ? { ...i, model: swap(i.model, false) } : i));
    if (!gives) return inputs.length ? { ...s, inputs } : s;
    const kept = inputs.filter((i) => takes.has(i.name));
    const out: ModelSlot = { id: s.id, model: model.key };
    if (kept.length) out.inputs = kept;
    return out;
  };
  const out = swap(top, true);
  // A `same` left pointing at a slot no longer in the tree is dropped (found as before).
  const ids = slotsIn(out);
  const mend = (s: ModelSlot): ModelSlot => {
    if (!s.inputs) return s;
    const inputs = s.inputs.filter((i) => !i.same || ids.has(i.same)).map((i) => (i.model ? { ...i, model: mend(i.model) } : i));
    return inputs.length ? { ...s, inputs } : { id: s.id, model: s.model };
  };
  return mend(out);
}
