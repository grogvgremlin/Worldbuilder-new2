// An event's journey in layers (owner, 12 Dec): "I have building blocks - these are the current models. I
// have the top box on an event card, this is basically the packages, so let's make them equivalent. Then I
// have down to networks and items. This is the templates." Agreed in full (build log, "12 Dec: packages,
// event templates, and what's next"):
//   - a model is a building block (a formula);
//   - a package is exactly the event card's top box: the top model and what feeds it, the wait at places,
//     values, stopping at places on the way, slices (TOP_FIELDS);
//   - an event template holds the lower part: what moves, transport, by network type, by item type
//     (LOWER_FIELDS), and points at a package for its top box;
//   - an event follows a template (and through it, its package), each level with its own differences.
//
// Every level stores the same shape (a journey: a package's `box`, a template's `journey`, an event's
// `journey`). What a level sets itself is a difference from what it follows; what it leaves unset comes
// from above. `effectiveJourney` gives the journey as worked out: every layer merged, the set-up as it is
// now. The engine and the screens read that; changes are written back as differences (`ownPatch`).

import type { EventTemplate, Item, Journey, JourneyValue, Model, ModelSlot, TopBox, WorldEvent } from "../items/items";
import { diffsBetween, followedSetup, follows, journeyDiffs, journeyLiveSetup, setupModels } from "./model-setup";
import { journeyModelKeys, journeyPool } from "./journey-models";
import { newKey } from "./world";
import { modelOf, templateOf } from "./lookups";

// The event card's top box (a package's fields), and its lower part (a template's).
export const TOP_FIELDS = ["setupFrom", "setup", "setupFollows", "setupDiffs", "models", "bindings", "waitModel", "values", "splitAll", "slice", "sliceBy"] as const;
const LOWER_FIELDS = ["what", "transport", "networks", "kinds"] as const;
// The top box's single choices, taken from above where a level leaves them unset.
const TOP_CHOICES = ["waitModel", "splitAll", "slice", "sliceBy", "applyModifiers", "unwind"] as const;
const DEPTH = 8; // a package following a package following …: stop there (a loop)

export function templatesIn(items: Item[], world: string): EventTemplate[] {
  return items.filter((i): i is EventTemplate => i.kind === "event-template" && i.world === world);
}

// A package's top box as a journey (no route).
export function packageJourney(items: Item[], pkg: Model): Journey {
  return { places: [], links: [], ...structuredClone(pkg.box ?? {}) };
}

// What a level's top box follows: a package it picks itself (`setupFrom`), else its template's top box.
// A plain model picked (not a package) is followed by the set-up alone (model-setup.ts), not here.
export type Parent = { journey: Journey; key: string; name: string; via: "package" | "template" };
export function topParent(items: Item[], j: Journey): Parent | undefined {
  const own = modelOf(items, j.setupFrom);
  if (own?.measure === "package") return { journey: packageJourney(items, own), key: own.key, name: own.name, via: "package" };
  if (j.setupFrom) return undefined;
  const t = templateOf(items, j.template);
  return t ? { journey: t.journey, key: t.key, name: t.name, via: "template" } : undefined;
}

// What a level's lower part follows: its template.
function lowerParent(items: Item[], j: Journey): Parent | undefined {
  const t = templateOf(items, j.template);
  return t ? { journey: t.journey, key: t.key, name: t.name, via: "template" } : undefined;
}

// --- Merging -------------------------------------------------------------------------------------------

// Values by name, a level's own winning.
function mergeValues(above: JourneyValue[] | undefined, own: JourneyValue[] | undefined): JourneyValue[] | undefined {
  if (!above?.length) return own;
  if (!own?.length) return above;
  return [...above.filter((v) => !own.some((o) => o.input === v.input)), ...own];
}

// Entries by their key (a network type, an item type): field by field, a level's own winning.
function mergeEntries<T extends Record<string, unknown>>(above: T[] | undefined, own: T[] | undefined, key: keyof T): T[] | undefined {
  if (!above?.length) return own;
  if (!own?.length) return above;
  const out = above.map((a) => {
    const mine = own.find((o) => o[key] === a[key]);
    if (!mine) return a;
    const merged: Record<string, unknown> = { ...a };
    for (const [k, v] of Object.entries(mine)) if (v !== undefined) merged[k] = k === "values" ? mergeValues(a.values as JourneyValue[], v as JourneyValue[]) : v;
    return merged as T;
  });
  return [...out, ...own.filter((o) => !above.some((a) => a[key] === o[key]))];
}

function union(a: string[] | undefined, b: string[] | undefined): string[] | undefined {
  if (!a?.length) return b;
  if (!b?.length) return a;
  return [...new Set([...b, ...a])];
}

// The journey as worked out: every layer merged into one, its set-up as its models and packages are now.
// What it follows is resolved, so the result follows nothing (it reads the same however often it's taken).
export function effectiveJourney(items: Item[], j: Journey, depth = 0): Journey {
  if (depth > DEPTH) return j;
  const out: Journey = { ...j };
  const top = topParent(items, j);
  if (top) {
    const above = effectiveJourney(items, top.journey, depth + 1);
    for (const f of TOP_CHOICES) if (j[f] === undefined && above[f] !== undefined) (out as Record<string, unknown>)[f] = above[f];
    out.values = mergeValues(above.values, j.values);
    out.models = union(above.models, j.models);
    out.bindings = [...(j.bindings ?? []), ...(above.bindings ?? [])];
    if (!out.bindings.length) delete out.bindings;
  }
  const low = lowerParent(items, j);
  if (low) {
    const above = effectiveJourney(items, low.journey, depth + 1);
    if (j.what === undefined) out.what = above.what;
    if (j.transport === undefined) out.transport = above.transport;
    out.networks = mergeEntries(above.networks, j.networks, "networkType");
    out.kinds = mergeEntries(above.kinds, j.kinds, "kind");
  }
  const setup = journeyLiveSetup(items, j);
  for (const f of ["setupFrom", "setupDiffs", "template"] as const) delete out[f];
  if (setup) out.setup = setup;
  else delete out.setup;
  out.setupFollows = false;
  for (const [k, v] of Object.entries(out)) if (v === undefined) delete (out as Record<string, unknown>)[k];
  return out;
}

// --- Writing back as differences -----------------------------------------------------------------------

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

// What a change made on the worked-out journey comes to as this level's own: what's the same as above
// isn't kept (so it goes on following), what differs is (◆). Fields with nothing above are kept as given.
export function ownPatch(items: Item[], j: Journey, patch: Partial<Journey>): Partial<Journey> {
  const top = topParent(items, j);
  const low = lowerParent(items, j);
  const topAbove = top ? effectiveJourney(items, top.journey) : undefined;
  const lowAbove = low ? effectiveJourney(items, low.journey) : undefined;
  const out: Partial<Journey> = {};
  for (const [k, v] of Object.entries(patch) as [keyof Journey, unknown][]) {
    const above = (TOP_CHOICES as readonly string[]).includes(k) || k === "values" || k === "models" ? topAbove : (["what", "transport", "networks", "kinds"] as string[]).includes(k) ? lowAbove : undefined;
    let mine: unknown = v;
    if (above) {
      if (k === "values") mine = ownValues(above.values, v as JourneyValue[] | undefined);
      else if (k === "models") mine = ((v as string[] | undefined) ?? []).filter((m) => !(above.models ?? []).includes(m));
      else if (k === "networks") mine = ownEntries(above.networks, v as Journey["networks"], "networkType");
      else if (k === "kinds") mine = ownEntries(above.kinds, v as Journey["kinds"], "kind");
      else if (same(v, above[k])) mine = undefined;
      if (Array.isArray(mine) && mine.length === 0) mine = undefined;
    }
    (out as Record<string, unknown>)[k] = mine;
  }
  return out;
}

function ownValues(above: JourneyValue[] | undefined, given: JourneyValue[] | undefined): JourneyValue[] | undefined {
  const out = (given ?? []).filter((v) => !(above ?? []).some((a) => a.input === v.input && a.value === v.value));
  return out.length ? out : undefined;
}

// Each entry's fields that differ from above; an entry above that's gone from the list stays (a level
// can't take away what the template sets, only change it).
function ownEntries<T extends Record<string, unknown>>(above: T[] | undefined, given: T[] | undefined, key: keyof T): T[] | undefined {
  const out: T[] = [];
  for (const g of given ?? []) {
    const a = (above ?? []).find((x) => x[key] === g[key]);
    if (!a) {
      out.push(g);
      continue;
    }
    const diff: Record<string, unknown> = { [key]: g[key] };
    for (const [f, v] of Object.entries(g)) {
      if (f === key) continue;
      if (f === "values") {
        const vs = ownValues(a.values as JourneyValue[] | undefined, v as JourneyValue[] | undefined);
        if (vs) diff.values = vs;
      } else if (!same(v, a[f])) diff[f] = v;
    }
    if (Object.keys(diff).length > 1) out.push(diff as T);
  }
  return out.length ? out : undefined;
}

// Whether a level sets this itself where something above sets it too (◆, with Revert).
export function differsHere(items: Item[], j: Journey, field: keyof Journey): boolean {
  const parent = (["what", "transport", "networks", "kinds"] as string[]).includes(field) ? lowerParent(items, j) : topParent(items, j);
  return !!parent && j[field] !== undefined;
}

// --- Packages and templates made from a level, and linked ----------------------------------------------

// A level's top box as it works out, to save as a package (its own, following nothing).
export function topBoxOf(items: Item[], j: Journey): TopBox {
  const eff = effectiveJourney(items, j);
  const box: TopBox = {};
  for (const f of TOP_FIELDS) if (eff[f] !== undefined && f !== "setupFollows") (box as Record<string, unknown>)[f] = structuredClone(eff[f]);
  if (box.setup) box.setupFollows = false;
  return box;
}

// A level's lower part as it works out, to save as a template.
export function lowerOf(items: Item[], j: Journey): Partial<Journey> {
  const eff = effectiveJourney(items, j);
  const out: Partial<Journey> = {};
  for (const f of LOWER_FIELDS) if (eff[f] !== undefined) (out as Record<string, unknown>)[f] = structuredClone(eff[f]);
  return out;
}

// A level's top box to keep on a template saved from it (owner, 12 Dec: "an event should have the ability to
// do the same for a template"): still following the package it follows (directly or through its template),
// with the differences it comes to; with no package, its set-up as it works out, its own.
function topToKeep(items: Item[], j: Journey, depth = 0): Partial<Journey> {
  const parent = topParent(items, j);
  const own: Partial<Journey> = {};
  for (const f of TOP_FIELDS) if (j[f] !== undefined) (own as Record<string, unknown>)[f] = structuredClone(j[f]);
  if (!parent || parent.via === "package" || depth > DEPTH) return own;
  const above = topToKeep(items, parent.journey, depth + 1);
  const out: Partial<Journey> = {};
  for (const f of TOP_CHOICES) {
    const v = j[f] ?? above[f];
    if (v !== undefined) (out as Record<string, unknown>)[f] = v;
  }
  const values = mergeValues(above.values, j.values);
  if (values) out.values = values;
  const models = union(above.models, j.models);
  if (models) out.models = models;
  const live = journeyLiveSetup(items, j);
  if (above.setupFrom && follows(j) && follows({ places: [], links: [], ...above })) {
    out.setupFrom = above.setupFrom;
    const base = followedSetup(items, { places: [], links: [], setupFrom: above.setupFrom });
    if (base && live) out.setupDiffs = diffsBetween(base, live);
  } else if (live) {
    out.setup = live;
    out.setupFollows = false;
  }
  return out;
}

// A template saved from a level: its lower part as it works out, its top box as above. No route.
export function templateJourneyFrom(items: Item[], j: Journey): Journey {
  return { places: [], links: [], ...lowerOf(items, j), ...topToKeep(items, j) };
}

// The top box following a package from now, with nothing of its own (Link to it).
export function linkedToPackage(pkg: string): Partial<Journey> {
  const clear: Partial<Journey> = {};
  for (const f of TOP_FIELDS) (clear as Record<string, unknown>)[f] = undefined;
  return { ...clear, setupFrom: pkg };
}

// The lower part following a template from now, with nothing of its own; its top box too.
export function linkedToTemplate(template: string): Partial<Journey> {
  const clear: Partial<Journey> = {};
  for (const f of [...TOP_FIELDS, ...LOWER_FIELDS]) (clear as Record<string, unknown>)[f] = undefined;
  return { ...clear, template };
}

// The packages and templates using a level (by key): what follows it directly. A plain model's: the events
// that use it (one pop-up for every followers' question: clean-up, 12 Dec; owner, "converge where possible").
export function followersOf(items: Item[], key: string): Follower[] {
  if (isPlainModel(items, key)) return items.filter((i): i is WorldEvent => i.kind === "event" && usesModel(i.journey, key, items));
  const out: Follower[] = [];
  for (const i of items) {
    const j = i.kind === "event" ? i.journey : i.kind === "event-template" ? i.journey : i.kind === "model" && i.measure === "package" ? (i.box as Journey | undefined) : undefined;
    if (j && (j.setupFrom === key || j.template === key)) out.push(i as Follower);
  }
  return out;
}

// --- The same as a package or template already there: offer to link (owner, 12 Dec: "if a set-up becomes
// the same as an existing package or template, offer to link to it"; exact matches only for now) ------------

// A set-up in a form that compares: each slot by its model and each name's setting, feeders written out,
// an instance shared with another slot named by that slot's model (ids differ between copies).
function canonSetup(top: ModelSlot | undefined): unknown {
  if (!top) return null;
  const all = new Map<string, ModelSlot>();
  const walk = (s: ModelSlot) => {
    all.set(s.id, s);
    for (const i of s.inputs ?? []) if (i.model) walk(i.model);
  };
  walk(top);
  const canon = (s: ModelSlot): unknown => ({
    model: s.model,
    inputs: [...(s.inputs ?? [])]
      .filter((i) => i.value !== undefined || i.model || i.same)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((i) => ({ name: i.name, value: i.value ?? null, model: i.model ? canon(i.model) : null, same: i.same ? all.get(i.same)?.model ?? i.same : null })),
  });
  return canon(top);
}

function sortedValues(values: JourneyValue[] | undefined): JourneyValue[] {
  return [...(values ?? [])].sort((a, b) => a.input.localeCompare(b.input));
}

// A level's top box as it works out, comparable.
function topSignature(items: Item[], j: Journey): string {
  const eff = effectiveJourney(items, j);
  return JSON.stringify({ setup: canonSetup(eff.setup), wait: eff.waitModel || null, values: sortedValues(eff.values), splitAll: !!eff.splitAll, slice: eff.slice ?? null, sliceBy: eff.sliceBy ?? null });
}

// A level's lower part as it works out, comparable.
function lowerSignature(items: Item[], j: Journey): string {
  const eff = effectiveJourney(items, j);
  const entries = <T extends Record<string, unknown>>(list: T[] | undefined, key: string) => [...(list ?? [])].map((e) => ({ ...e, values: e.values ? sortedValues(e.values as JourneyValue[]) : undefined })).sort((a, b) => String(a[key]).localeCompare(String(b[key])));
  return JSON.stringify({ what: eff.what ?? null, transport: eff.transport ?? null, networks: entries(eff.networks, "networkType"), kinds: entries(eff.kinds, "kind") });
}

// The packages whose top box this level's works out the same as (not the one it already follows as it is).
export function samePackages(items: Item[], j: Journey, world: string, self?: string): Model[] {
  const mine = topSignature(items, j);
  const following = topParent(items, j);
  const ownTop = TOP_FIELDS.some((f) => f !== "setupFrom" && j[f] !== undefined);
  return items.filter((i): i is Model => i.kind === "model" && i.world === world && i.measure === "package" && i.key !== self)
    .filter((p) => !(following?.via === "package" && following.key === p.key && !ownTop))
    .filter((p) => topSignature(items, packageJourney(items, p)) === mine);
}

// The templates this level works out the same as, top box and lower part (not the one it follows as it is).
export function sameTemplates(items: Item[], j: Journey, world: string, self?: string): EventTemplate[] {
  const top = topSignature(items, j);
  const low = lowerSignature(items, j);
  const ownAny = [...TOP_FIELDS, ...LOWER_FIELDS].some((f) => j[f] !== undefined);
  return templatesIn(items, world)
    .filter((t) => t.key !== self && !(j.template === t.key && !ownAny))
    .filter((t) => topSignature(items, t.journey) === top && lowerSignature(items, t.journey) === low);
}

// --- When a package or template changes (owner, 12 Dec: "it's either change all or keep all - can we have
// some configurability"): each event, template or package following it, one of: ---------------------------
//   - "keep-differences": take the change, keeping what it sets itself (◆);
//   - "exact": take the change and drop its differences, so it's the same as what it follows;
//   - "as-it-was": keep it as it was before the change, detached (its own settings, following nothing).
export type FollowerChoice = "keep-differences" | "exact" | "as-it-was";
export type Follower = Model | EventTemplate | WorldEvent;

// The journey a follower holds: an event's or template's, a package's box.
function followerJourney(items: Item[], f: Follower): Journey | undefined {
  if (f.kind === "model") return packageJourney(items, f);
  return f.journey;
}

function withJourney(f: Follower, j: Journey): Follower {
  if (f.kind !== "model") return { ...f, journey: j };
  const box: Record<string, unknown> = {};
  for (const k of TOP_FIELDS) if (j[k] !== undefined) box[k] = j[k];
  return { ...f, box: box as TopBox, splitAll: undefined };
}

function cleared(j: Journey, fields: readonly (keyof Journey)[]): Journey {
  const out = { ...j };
  for (const f of fields) delete out[f];
  return out;
}

// One follower after the change to `key`, as chosen. `before`: the items as they were before the change.
// A plain model's event, dropping its differences: they go; it keeps following the model. (Kept as it was,
// it's detached onto a copy of the model: applyChoices.)
export function applyChoice(before: Item[], f: Follower, key: string, choice: FollowerChoice): Follower {
  const j = followerJourney(before, f);
  if (!j || choice === "keep-differences") return f;
  if (isPlainModel(before, key)) return choice === "exact" && follows(j) ? withJourney(f, { ...j, setupDiffs: [], setup: undefined }) : f;
  const viaTemplate = j.template === key;
  if (choice === "exact") {
    const drop = viaTemplate ? [...TOP_FIELDS, ...LOWER_FIELDS] : TOP_FIELDS.filter((x) => x !== "setupFrom");
    return withJourney(f, cleared(j, drop));
  }
  // As it was: what it followed written onto it, as it worked out before the change.
  if (viaTemplate) return withJourney(f, { ...cleared(j, [...TOP_FIELDS, ...LOWER_FIELDS, "template"]), ...lowerOf(before, j), ...topBoxOf(before, j) });
  return withJourney(f, { ...cleared(j, TOP_FIELDS), ...topBoxOf(before, j) });
}

// Whether a follower sets anything itself over what it follows (so "exact" would change it).
export function hasDifferences(items: Item[], f: Follower, key: string): boolean {
  const j = followerJourney(items, f);
  if (!j) return false;
  if (isPlainModel(items, key)) return follows(j) && journeyDiffs(items, j).length > 0;
  const fields = j.template === key ? [...TOP_FIELDS, ...LOWER_FIELDS] : TOP_FIELDS.filter((x) => x !== "setupFrom");
  return fields.some((x) => j[x] !== undefined && !(x === "setupFollows" && j[x] !== false));
}

// Every follower chosen for, after the change to `key` (`choices`: by the follower's key; one not in it is left
// alone), as the items to save. A plain model's events kept as they were (owner, 12 Dec, "Ask"): one copy of
// the model as it was, "(as it was)", and each detached onto it with its set-up as it worked out.
export function applyChoices(before: Item[], items: Item[], key: string, choices: Record<string, FollowerChoice>): Item[] {
  const followers = followersOf(before, key).filter((f) => choices[f.key]);
  const changed = new Map(followers.map((f) => [f.key, applyChoice(before, f, key, choices[f.key])]));
  const was = modelOf(before, key);
  const detached = isPlainModel(before, key) ? followers.filter((f) => choices[f.key] === "as-it-was") : [];
  if (!was || !detached.length) return items.map((i) => changed.get(i.key) ?? i);
  const copy: Model = { ...structuredClone(was), key: newKey(items, was.world, "model", `${was.name} as it was`), name: `${was.name} (as it was)` };
  const swap = (j: Journey): Journey => JSON.parse(JSON.stringify(j).split(JSON.stringify(key)).join(JSON.stringify(copy.key)));
  for (const f of detached) {
    const old = (f as WorldEvent).journey!;
    const now = (items.find((i) => i.key === f.key) as WorldEvent | undefined)?.journey ?? old;
    changed.set(f.key, { ...(f as WorldEvent), journey: swap({ ...now, setupFollows: false, setup: journeyLiveSetup(before, old), setupDiffs: undefined }) });
  }
  return [...items.map((i) => changed.get(i.key) ?? i), copy];
}

// A model that isn't a package: its followers are the events that use it.
function isPlainModel(items: Item[], key: string): boolean {
  const m = modelOf(items, key);
  return !!m && m.measure !== "package";
}

// Whether a journey uses a model: on its list (or in a package there), chosen anywhere on it, or in its set-up.
export function usesModel(j: Journey | undefined, model: string, items?: Item[]): boolean {
  if (!j) return false;
  if (journeyModelKeys(j, items).includes(model)) return true;
  if ([...(j.networks ?? []), ...(j.stretches ?? []), ...(j.stops ?? []), ...(j.kinds ?? [])].some((x) => x.model === model)) return true;
  if (!items) return false;
  if (journeyPool(items, j).some((m) => m.key === model) || j.setupFrom === model) return true;
  return setupModels(items, journeyLiveSetup(items, j)).some((m) => m.key === model);
}

// --- An event's own differences copied up to its template (owner, 12 Dec: "if an event uses a template
// and updates its variables then give the option to port to the template - if update is clicked then flag
// existing links, and ask to update or detach the current"): the template takes what the event sets over
// it, the event then follows the template with nothing of its own there, and every other follower of the
// template is asked, as for any change to it (applyChoice). -------------------------------------------------

// What a level sets over its template (◆) that the template could take: its lower part; its top box too
// where the top box comes from the template (not a package the event picks itself).
export function ownOverTemplate(items: Item[], j: Journey): (keyof Journey)[] {
  if (!templateOf(items, j.template)) return [];
  const lower = LOWER_FIELDS.filter((f) => j[f] !== undefined);
  const top = topParent(items, j)?.via === "template" ? TOP_FIELDS.filter((f) => j[f] !== undefined && !(f === "setupFollows" && j[f] !== false)) : [];
  return [...lower, ...top];
}

// The template with the level's differences taken in, and the level following it with them dropped. The
// level works out the same before and after; the template's own following (its package) is kept.
export function copyToTemplate(items: Item[], j: Journey): { template: EventTemplate; journey: Journey } | undefined {
  const t = templateOf(items, j.template);
  const fields = ownOverTemplate(items, j);
  if (!t || !fields.length) return undefined;
  const taken: Partial<Journey> = {};
  const lower = lowerOf(items, j);
  for (const f of LOWER_FIELDS) if (fields.includes(f)) (taken as Record<string, unknown>)[f] = lower[f];
  if (fields.some((f) => (TOP_FIELDS as readonly string[]).includes(f))) {
    for (const f of TOP_FIELDS) (taken as Record<string, unknown>)[f] = undefined;
    Object.assign(taken, topToKeep(items, j));
  }
  const journey = withoutUnset({ ...t.journey, ...ownPatch(items, t.journey, taken) });
  return { template: { ...t, journey }, journey: withoutUnset(cleared(j, fields)) };
}

function withoutUnset(j: Journey): Journey {
  const out = { ...j };
  for (const [k, v] of Object.entries(out)) if (v === undefined) delete (out as Record<string, unknown>)[k];
  return out;
}
