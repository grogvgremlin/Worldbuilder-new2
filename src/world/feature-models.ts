// Models on features (owner, 15 Dec: "This is more about putting models on features … wherever something
// interacts - the weariness example, but also a feature that reacts differently depending on how fast you
// travel through it"; build log "15 Dec: the traveller's models, and models on features", point 5).
//
// A feature can name a during model for a variable ("weariness: Marsh weariness"). It's used whilst the
// traveller is inside it; on leaving, the traveller's own model is used again (the running total carries
// on from where it is: the whilst-here and unwind rules, #296, still apply to the feature's values).
//   - Inside: on a connector it's on (or the part of it a range covers, which is then a section of its own),
//     across a place with a size, at a place it's on (arriving and waiting there). A point along a leg
//     that isn't a stop acts over the leg, as its values do.
//   - Over the leg's own model and settings; switch the feature off on the event not to use it.
//   - A travel model on a feature reads the speed the traveller would have there by its name (`speed`, or
//     what the leg's own model gives): "pace = speed * 0.5" halves it inside the marsh.
// Features carry during models only. A preset reads its feature's; a flavour its parents' after its own.

import type { Item, Model, ModelInput } from "../items/items";
import { carriedFormulas, totalsByName, type CarriedPlan, type CarriedValues } from "./carried";
import { namesIn, readBack, readFormula, workOut } from "./formula";
import { featuresActingAll, type ReadAt } from "./journey-inputs";
import { outputOf } from "./journey-models";
import type { InputValue, JourneyFlag, Leg } from "./journeys";
import { featureLine } from "./feature-flavours";
import { linkOf, rememberedFor, storedFeature } from "./lookups";
import { firstPerVariable, namedModels } from "./traveller-models";
import { alongEntryOf, isAlongKey } from "./along";
import { featuresOf } from "./features";

// A feature's during models, by variable: its own, then those it's a flavour of (a preset: its feature's).
export function featureDuringModels(items: Item[], key: string): Model[] {
  const f = storedFeature(items, key);
  if (!f) return [];
  const line = [...(f.form === "preset" ? [f] : []), ...featureLine(items, f.form === "preset" && f.of ? f.of : key)];
  return firstPerVariable(items, line.map((x) => ({ name: x.name, keys: namedModels(x, "during") }))).map((t) => t.model);
}

// Whether any feature in the items names a model (so sections need cutting at ranges): remembered.
export function anyFeatureModels(items: Item[]): boolean {
  return rememberedFor(items, "any feature models", () => items.some((i) => i.kind === "feature" && namedModels(i, "during").length > 0));
}

// The models used inside, by variable, from the features acting there (nearest first: the first wins), each
// with the feature's name.
export type Inside = Map<string, { model: Model; from: string }>;
export function insideModels(items: Item[], features: { key: string; name: string; off: boolean }[]): Inside {
  const acting = features.filter((f) => !f.off).map((f) => ({ name: f.name, keys: featureDuringModels(items, f.key).map((m) => m.key) }));
  return new Map(firstPerVariable(items, acting).map((t) => [t.variable, { model: t.model, from: t.from }]));
}

// Whether a span along a connector (an entry with a feature, or an item sitting as a range) has a feature
// naming a model: its inside is then a section of its own.
export function spanHasModels(items: Item[], key: string): boolean {
  if (!anyFeatureModels(items)) return false;
  if (isAlongKey(key)) {
    const feature = alongEntryOf(items, key)?.feature;
    return !!feature && featureDuringModels(items, feature).length > 0;
  }
  const place = linkOf(items, key)?.from ?? key;
  return featuresOf(items, place).some((r) => !r.off && featureDuringModels(items, r.feature.key).length > 0);
}

// The models used inside, by variable, from the features acting where a value is read.
export function insideAt(items: Item[], at: ReadAt): Inside {
  return insideModels(items, featuresActingAll(items, at));
}

// The running totals with a feature's model in place of the traveller's where it's inside (owner, 15 Dec):
// the same value (by its key), changed by the feature's model there; the traveller's own again on leaving.
export function planInside(plan: CarriedPlan[], inside: Inside): CarriedPlan[] {
  if (!inside.size) return plan;
  return plan.map((p) => {
    const f = inside.get(p.name);
    return f && f.model.measure === "carried" ? { ...p, model: f.model, formulas: carriedFormulas(f.model).formulas, inside: f.from } : p;
  });
}

// A feature's travel model on a leg (owner, 15 Dec: "a feature that reacts differently depending on how fast
// you travel through it"): worked out with its own inputs (found as any model's are), the running totals by
// name, and what the leg's own model gives (speed, its feeders' outputs), so "pace = speed * 0.5" halves it.
// Read in the leg's own measure; what the slice gives by the leg's output name is then this.
export function insideTravel(leg: Leg, inside: { model: Model; from: string }, ctx: { find: (input: ModelInput) => InputValue | undefined; measures: Record<string, number>; need: number; plan: CarriedPlan[]; where: string; flags: JourneyFlag[]; index: number; answers?: Record<string, number> }) {
  const { model } = inside;
  const read = readFormula(model.rate);
  if (!read.formula) return void ctx.flags.push({ level: "warn", leg: ctx.index, why: `${ctx.where}: inside ${inside.from}, ${model.name}'s formula can't be read (${read.problem}): the leg's own model used.` });
  const own: Record<string, number> = {};
  for (const input of model.inputs) {
    const found = ctx.find(input);
    if (found) own[input.name] = found.value;
  }
  const base = { rate: leg.rate!, outputsAt: leg.outputsAt! };
  const env = (t: number, carried: CarriedValues, done: number) => ({ ...ctx.answers, ...totalsByName(ctx.plan, carried), ...base.outputsAt(t, carried, done), ...own, t, ...ctx.measures });
  const known = new Set([...Object.keys(env(leg.start ?? 0, {}, 0)), ...ctx.plan.map((p) => p.name)]);
  const unknown = namesIn(read.formula).filter((n) => !known.has(n));
  if (unknown.length) return void ctx.flags.push({ level: "warn", leg: ctx.index, why: `${ctx.where}: inside ${inside.from}, ${model.name} reads ${unknown.join(", ")}, which isn't found there: the leg's own model used.` });
  const gives = leg.model ? outputOf(leg.model) : "";
  const formula = read.formula;
  leg.rate = (t, carried, done = 0) => workOut(formula, env(t, carried, done)) / ctx.need;
  leg.outputsAt = (t, carried, done = 0) => ({ ...base.outputsAt(t, carried, done), ...(gives ? { [gives]: leg.rate!(t, carried, done) * ctx.need } : {}) });
  leg.inside = inside.from;
  leg.rateText += ` · inside ${inside.from}: ${model.name}, ${readBack(model.rate, { ...ctx.answers, ...own })}`;
}
