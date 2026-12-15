// Where each value a journey's model reads comes from (spec/research/propagation-first-principles.md §7):
// the stretch, the network type, the trip, the transport, what's moved, the connector's characteristics
// (its fields and its features', owner 9 Dec: "feature fields FEED characteristics"), the model's
// default; and the same at a node (a place set off from, owner 10 Dec). Moved out of journeys.ts
// (clean-up, 12 Dec), word for word.


import type { Item, Journey, JourneyValue, Link, Model, ModelInput } from "../items/items";
import { outputOf } from "./journey-models";
import { kindLine, linkKindIs, linkKindAsRead } from "./kinds";
import { measuresAlong, numberOf, sitsBeside, spanOnStretch, spansNear } from "./positions";
import { plain } from "./formula";
import { featuresOf } from "./features";
import { featureLine, featureLineKeys } from "./feature-flavours";
import { alongEntryOf, alongFeatureValues, alongHolder, alongKey, alongName, isAlongKey } from "./along";
import { valueByName } from "./template-values";
import { holderOf } from "./generic-items";
import { linkOf, thingOf } from "./lookups";
import type { InputValue, Source } from "./journeys";
import { routeName } from "./routes";
import { fieldsReadAs } from "./field-variables";
import { actingHere, applyModifiers, atStart, howWords, modifierWords, readModifier, type Modifier, type Op, type PlainNumber } from "./modifiers";
import type { CarriedValues } from "./carried";
import { worldSettings } from "./world-settings";
import { crossingPlace, isCrossingKey } from "./crossings";

// --- Where each value comes from (§7) -------------------------------------------------------------------

export function stretchOf(journey: Journey, link: Link) {
  return (journey.stretches ?? []).find((s) => s.link === link.key);
}

// The journey's settings for the network type of this connector (or a type it's a flavour of).
export function networkOf(items: Item[], journey: Journey, link: Link) {
  return (journey.networks ?? []).find((n) => linkKindIs(items, link.linkKind, n.networkType));
}

export function given(values: JourneyValue[] | undefined, input: string): number | undefined {
  const v = (values ?? []).find((x) => x.input === input);
  return numberOf(v?.value);
}

// A number on an item, by its field's name: its own value, else its preset's or template's
// (template-values.ts, owner 10 Dec).
function thingNumber(items: Item[], key: string | undefined, field: string): number | undefined {
  const thing = holderOf(items, key); // an item, or a generic template read as one (generic-items.ts)
  const v = thing ? valueByName(items, thing, field) : undefined;
  return numberOf(v);
}

// Field names match whatever their case or spacing ("Length" is length).
function same(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

// The transport for one stretch: its own, else its network type's, else the trip's (owner, 9 Dec: "each
// leg may have its own as well").
function transportFor(items: Item[], journey: Journey, link: Link): string | undefined {
  return stretchOf(journey, link)?.transport || networkOf(items, journey, link)?.transport || journey.transport;
}

// --- A connector's characteristics (owner, 9 Dec: "feature fields FEED characteristics - if they don't
// exist they create them, else assume for now that they're additive if numeric. They aren't in and of
// themselves feeding the model") ------------------------------------------------------------------------

// A feature that feeds a stretch: one on the connector, or sitting along it (an entry or an item, on
// the connector or on a road it's a stretch of). `id` is what a stretch or node switches off; `key`,
// the feature, what a network type or item type switches off (owner, 10 Dec). `offBy`: where it was
// switched off.
// `span`: the part of the connector it covers, as shares from its from end, when it's a span that doesn't
// cover all of it (owner, 13 Dec).
export type StretchFeature = { id: string; key: string; name: string; where: string; values: { field: string; value: string }[]; off: boolean; offBy?: OffBy; span?: { from: number; to: number } };
type OffBy = "here" | "all here" | "network type" | "all on the network type" | "item type" | "all on the item type";

// What's switched off for one stretch or node: by id (here), by feature key (its network or item type),
// or all; `skip`: what sits on it that's a node of its own (a split), left out altogether.
type FeaturesOff = { ids?: string[]; allHere?: boolean; keys?: string[]; allAbove?: boolean; above?: "network type" | "item type"; skip?: string[] };

// `keys`: the feature and what it's a flavour of (walls off takes a gatehouse with it).
function offReason(off: FeaturesOff, id: string, keys: string[]): OffBy | undefined {
  if (off.allHere) return "all here";
  if (off.ids?.includes(id)) return "here";
  const above = off.above ?? "network type";
  if (off.allAbove) return above === "network type" ? "all on the network type" : "all on the item type";
  if (keys.some((k) => off.keys?.includes(k))) return above;
  return undefined;
}

function asOff(off: FeaturesOff | string[]): FeaturesOff {
  return Array.isArray(off) ? { ids: off } : off;
}

// A share as a percentage, from the connector's from end ("33%").
function pct(n: number): string {
  return `${Math.round(n * 1000) / 10}%`;
}

export function featuresOnStretch(items: Item[], link: Link, offHere: FeaturesOff | string[] = []): StretchFeature[] {
  const off = asOff(offHere);
  const out: StretchFeature[] = [];
  const add = (id: string, key: string, name: string, where: string, values: { field: string; value: string }[], span?: { from: number; to: number }) => {
    if (out.some((f) => f.id === id)) return;
    const offBy = offReason(off, id, featureLineKeys(items, key));
    out.push({ id, key, name, where, values: values.filter((v) => v.value.trim() !== ""), off: !!offBy, ...(offBy ? { offBy } : {}), ...(span ? { span } : {}) });
  };
  const fromHolder = (holder: string, where: string) => {
    for (const r of featuresOf(items, holder)) if (!r.off) add(`${holder}|${r.id}`, r.feature.key, r.name || r.copy || r.feature.name, where, r.values);
  };
  // A place's crossing (crossings.ts): the place's features drive it (owner, 13 Dec), and nothing else.
  if (isCrossingKey(link.key)) {
    const place = crossingPlace(link.key);
    fromHolder(place, `across ${routeName(items, place)}`);
    return out;
  }
  fromHolder(link.key, "on the connector");
  // What sits along it: entries and items on the connector itself, or placed on this stretch of a road.
  const sitters = new Set<string>();
  for (const e of link.along ?? []) sitters.add(alongKey(link.key, e.id));
  // Beside it, not on it (owner, 13 Dec: the marsh beside the causeway): its features don't act on the way.
  const beside = new Set<string>();
  for (const e of link.along ?? []) if (e.beside) beside.add(alongKey(link.key, e.id));
  for (const whole of [...(link.partOf ?? []), ...(link.asThing ? [link.asThing] : [])]) {
    for (const m of measuresAlong(items, link.world, whole)) for (const sat of m.sitting) if (!sat.stretch || sat.stretch.key === link.key) if (sat.stretch || whole === link.asThing) {
      sitters.add(sat.place);
      if (sitsBeside(items, sat.link)) beside.add(sat.place);
    }
  }
  // A span (owner, 13 Dec): on the part of this stretch it covers, wherever along the road it starts; one
  // whose ends aren't known acts as what sits on the stretch does, over all of it. Never a node's alone.
  const spans = spansNear(items, link);
  // An item that sits as a range (the marsh as an item): its features, on its part, the same way.
  const rangeItems = new Set<string>();
  for (const key of spans) {
    const sat = isAlongKey(key) ? undefined : linkOf(items, key);
    const place = sat?.from ?? key;
    if (beside.has(place) || (sat ? sat.beside : alongEntryOf(items, key)?.beside)) {
      if (sat) rangeItems.add(place);
      continue;
    }
    const span = spanOnStretch(items, link.world, link, key);
    if (span === null || (span === undefined && !sitters.has(place))) continue;
    const whole = !span || (span.from <= 1e-9 && span.to >= 1 - 1e-9);
    const where = whole ? "along it" : `along part of it (${pct(span.from)} to ${pct(span.to)})`;
    if (sat) {
      rangeItems.add(place);
      for (const r of featuresOf(items, place)) if (!r.off) add(`${place}|${r.id}`, r.feature.key, r.name || r.copy || r.feature.name, `${where}, ${routeName(items, place)}`, r.values, whole ? undefined : span);
      continue;
    }
    const entry = alongEntryOf(items, key);
    if (!entry?.feature) continue;
    add(key, entry.feature, alongName(items, key), where, alongFeatureValues(items, entry), whole ? undefined : span);
  }
  for (const key of sitters) {
    if (spans.includes(key) || rangeItems.has(key) || beside.has(key)) continue;
    if (off.skip?.includes(key)) continue; // a node of its own here
    if (isAlongKey(key)) {
      const entry = alongEntryOf(items, key);
      if (entry?.feature) add(key, entry.feature, alongName(items, key), "along it", alongFeatureValues(items, entry));
    } else fromHolder(key, `along it, at ${routeName(items, key)}`);
  }
  return out;
}

// The features at a node (owner, 10 Dec: "each node should have the same treatment as each
// connection"): an item's, or the feature of an entry along a connector.
export function featuresAtNode(items: Item[], place: string, offHere: FeaturesOff | string[] = []): StretchFeature[] {
  const off = { above: "item type" as const, ...asOff(offHere) };
  const make = (id: string, key: string, name: string, where: string, values: { field: string; value: string }[]): StretchFeature => {
    const offBy = offReason(off, id, featureLineKeys(items, key));
    return { id, key, name, where, values: values.filter((v) => v.value.trim() !== ""), off: !!offBy, ...(offBy ? { offBy } : {}) };
  };
  if (isAlongKey(place)) {
    const entry = alongEntryOf(items, place);
    return entry?.feature ? [make(place, entry.feature, alongName(items, place), "here", alongFeatureValues(items, entry))] : [];
  }
  return featuresOf(items, place).filter((r) => !r.off).map((r) => make(`${place}|${r.id}`, r.feature.key, r.name || r.copy || r.feature.name, "here", r.values));
}

// One characteristic of a connector, as the journey reads it: its own value (or its item's), with what
// each feature feeding it adds (or the value it creates).
export type Characteristic = { name: string; value: string; number?: number; parts: { from: string; value: string; op?: Op }[] };

// `withFeatures` false: the connector's own values only (a value a journey reads, before modifiers).
export function characteristicsOf(items: Item[], link: Link, direction: "from to" | "to from", offHere: FeaturesOff | string[] = [], withFeatures = true): Characteristic[] {
  const out: Characteristic[] = [];
  const base = baseAdder(out);
  const fields = link.fields ?? [];
  for (const f of fields.filter((x) => x.direction === direction)) base(f.field, f.value, "the connector");
  for (const f of fields.filter((x) => !x.direction)) base(f.field, f.value, "the connector");
  const item = link.asThing ? thingOf(items, link.asThing) : undefined;
  for (const f of item?.fields ?? []) if (!f.of && !f.copy) base(f.field, f.value, "the connector's item");
  // A span over part of it acts on that part only, as the journey goes (modifiersFor): not the whole's value.
  if (withFeatures) addFeatures(out, featuresOnStretch(items, link, offHere).filter((f) => !f.span), plainNumberIn(items, link.world));
  return out;
}

// A node's characteristics (owner, 10 Dec: "features in general may be read"): its own fields (and its
// templates' and presets' values), with its features' fields feeding them as on a connector.
export function nodeCharacteristics(items: Item[], place: string, offHere: FeaturesOff | string[] = [], withFeatures = true): Characteristic[] {
  const out: Characteristic[] = [];
  const base = baseAdder(out);
  const thing = thingOf(items, place);
  if (thing) {
    const features = new Set(items.filter((i) => i.kind === "feature").map((i) => i.key));
    for (const f of thing.fields) if (!f.copy && !(f.of && features.has(f.of))) base(f.field, f.value, "the place");
    for (const k of thing.kinds.flatMap((k) => kindLine(items, thing.world, k))) for (const f of k.fields) base(f.name, valueByName(items, thing, f.name) ?? "", "the place");
  }
  if (withFeatures) addFeatures(out, featuresAtNode(items, place, offHere), plainNumberIn(items, worldOfPlace(items, place)));
  return out;
}

// What a plain number on a feature does in this world (World → Settings; absent: adds).
function plainNumberIn(items: Item[], world: string | undefined): PlainNumber {
  return world ? worldSettings(items, world).plainNumber : "add";
}

function worldOfPlace(items: Item[], place: string): string | undefined {
  const key = isAlongKey(place) ? alongHolder(items, place) : place;
  return thingOf(items, key)?.world ?? linkOf(items, key)?.world;
}

function baseAdder(out: Characteristic[]) {
  return (name: string, value: string, from: string) => {
    if (!value.trim() || out.some((c) => same(c.name, name))) return;
    const n = numberOf(value);
    out.push({ name, value, ...(n !== undefined ? { number: n } : {}), parts: [{ from, value }] });
  };
}

// What's along a connector first (the nearest source wins a replace), then the connector's own.
function nearestFirst(features: StretchFeature[]): StretchFeature[] {
  return [...features.filter((f) => !f.where.startsWith("on the connector")), ...features.filter((f) => f.where.startsWith("on the connector"))];
}

// Features feed characteristics: a field not there yet is made; a number changes a number by its
// modifier (modifiers.ts: replace → add → multiply → limits; a plain number adds unless World → Settings
// says it sets). Nearest first for replace: what's along the connector, then the connector's own.
function addFeatures(out: Characteristic[], features: StretchFeature[], plainOp: PlainNumber): void {
  const changes = new Map<string, { name: string; mods: Modifier[] }>();
  for (const feature of nearestFirst(features)) {
    if (feature.off) continue;
    for (const v of feature.values) {
      const m = readModifier(v.value, plainOp);
      if (!m) {
        if (!out.some((c) => same(c.name, v.field))) out.push({ name: v.field, value: v.value, parts: [{ from: feature.name, value: v.value }] });
        continue;
      }
      const key = v.field.trim().toLowerCase();
      const entry = changes.get(key) ?? { name: v.field, mods: [] };
      entry.mods.push({ ...m, text: v.value, from: feature.name });
      changes.set(key, entry);
    }
  }
  for (const { name, mods } of changes.values()) {
    const there = out.find((c) => same(c.name, name));
    if (there && there.number === undefined) continue; // a word stays a word
    const { value, applied } = applyModifiers(there?.number, mods);
    if (value === undefined) continue;
    const parts = applied.map((m) => ({ from: m.from, value: m.text, op: m.op }));
    if (there) {
      there.number = value;
      there.value = plain(value);
      there.parts.push(...parts);
    } else out.push({ name, value: plain(value), number: value, parts });
  }
}

// How a characteristic was made, in words: "10 (the connector) + 2 (Rest house) × 0.5 (Mud)". A plain
// number added reads "+ 2"; a fix starts afresh.
export function partsWords(c: Characteristic): string {
  return c.parts.map((p, i) => {
    if (i === 0 && !p.op) return `${p.value} (${p.from})`;
    const m = p.op ? readModifier(p.value, p.op === "replace" ? "replace" : "add") : undefined;
    const words = m && p.op ? modifierWords({ ...m, op: p.op, text: p.value, from: p.from }) : `+ ${p.value}`;
    return `${i === 0 ? words.replace(/^\+ /, "") : words} (${p.from})`;
  }).join(" ");
}

// What's switched off on one stretch for this journey: its own, and its network type's (owner, 10 Dec).
export function offOnStretch(items: Item[], journey: Journey, link: Link, skip: string[] = []): FeaturesOff {
  const own = stretchOf(journey, link);
  const network = networkOf(items, journey, link);
  return { ids: own?.featuresOff ?? [], allHere: !!own?.allOff, keys: network?.featuresOff ?? [], allAbove: !!network?.allOff, above: "network type", skip };
}

function connectorNumber(items: Item[], journey: Journey, link: Link, direction: "from to" | "to from", field: string, skip: string[] = []): { value: number; parts: string } | undefined {
  const c = characteristicsOf(items, link, direction, offOnStretch(items, journey, link, skip)).find((x) => same(x.name, field));
  return c?.number === undefined ? undefined : { value: c.number, parts: partsWords(c) };
}

// --- Modifiers wherever a value is read (owner, 13 Dec: "a flat input would be adjusted, a modelled input
// calcd then adj, then the top level calcd, then adj"; "yes, adjust hand-set values too, fix(n) to pin"; "a
// fix tickbox (better) which would make the value invariant"). Build log 13 Dec. -------------------------

// Where on the route a value is read: a stretch (its connector, with what's switched off there), or a node.
// `part`: on a section, the part of the connector it covers (shares from where it set off) and which way.
export type ReadAt = { link: Link; off: FeaturesOff; part?: Part } | { place: string; off: FeaturesOff };
export type Part = { a: number; b: number; forward: boolean };

// A span's part of the section read (owner, 13 Dec), as shares of the section in the way travelled: null
// when it doesn't reach this section; undefined when it covers it all (or isn't a span).
function sectionSpan(f: StretchFeature, at: ReadAt): Modifier["span"] | null | undefined {
  if (!f.span || !("link" in at)) return undefined;
  const p = at.part ?? { a: 0, b: 1, forward: true };
  const u = (x: number) => ((p.forward ? x : 1 - x) - p.a) / (p.b - p.a || 1);
  const [x, y] = [u(f.span.from), u(f.span.to)];
  const [lo, hi] = [Math.min(x, y), Math.max(x, y)];
  if (hi <= 1e-9 || lo >= 1 - 1e-9) return null;
  if (lo <= 1e-9 && hi >= 1 - 1e-9) return undefined;
  return { key: `${f.id}|${p.a}`, a: Math.max(0, lo), b: Math.min(1, hi) };
}

// A feature's modifiers here, as read: each with its field's per and persists, and its span.
function featureModifiers(items: Item[], at: ReadAt, f: StretchFeature, plainOp: PlainNumber, fields?: string[]): Modifier[] {
  const span = sectionSpan(f, at);
  if (span === null) return [];
  const out: Modifier[] = [];
  for (const v of f.values) {
    if (fields && !fields.includes(v.field.trim().toLowerCase())) continue;
    const m = readModifier(v.value, plainOp);
    if (m) out.push(withFieldDefaults(items, f.key, { ...m, text: v.value, from: f.name, field: v.field, ...(span ? { span } : {}) }));
  }
  return out;
}

// The features' modifiers for a value read here, by its names (and the fields read as them), nearest
// source first.
export function modifiersFor(items: Item[], at: ReadAt, names: string[]): Modifier[] {
  const world = "link" in at ? at.link.world : worldOfPlace(items, at.place);
  const fields = fieldsReadAs(items, world, names).map((f) => f.trim().toLowerCase());
  const features = "link" in at ? featuresOnStretch(items, at.link, at.off) : featuresAtNode(items, at.place, at.off);
  const plainOp = plainNumberIn(items, world);
  const out: Modifier[] = [];
  for (const f of nearestFirst(features)) if (!f.off) out.push(...featureModifiers(items, at, f, plainOp, fields));
  return out;
}

// A modifier's per and persists: as its value says, else as the feature's field says (owner, 13 Dec: "It's
// on the feature I think").
function withFieldDefaults(items: Item[], feature: string, m: Modifier): Modifier {
  if (m.per !== undefined && m.persists !== undefined) return m;
  const def = featureLine(items, feature).flatMap((f) => f.fields ?? []).find((x) => same(x.name, m.field ?? ""));
  return { ...m, ...(m.per === undefined && def?.per ? { per: def.per } : {}), ...(m.persists === undefined && def?.persists !== undefined ? { persists: def.persists } : {}) };
}

// With nothing on the connector (or the place) itself, a feature's fix makes the value (owner, 15 Dec: "drop
// it, fix makes the value"; the 9 Dec rule, where an add started one too, is gone): it counts as the
// connector's (or the place's) own, ahead of the model's default. An add or any other change adjusts what's
// found, the default included.
function createdBy(mods: Modifier[], from: Source): Found | undefined {
  const fixes = mods.filter((m) => m.op === "replace" && m.persists !== true && !m.per && !m.span);
  if (fixes.length === 0) return undefined;
  const { value, applied } = applyModifiers(undefined, mods.filter((m) => m.persists !== true && !m.per && !m.span));
  if (value === undefined) return undefined;
  const parts = applied.map((m) => `${modifierWords(m)} (${m.from})`).join(" ").replace(/^\+ /, "");
  return { value, from, field: applied[0]?.field, parts, done: true };
}

// Where a base value came from, in a breakdown.
const BASE_WORDS: Record<Source, string> = { stretch: "this leg", network: "the network type", setup: "the set-up", trip: "the journey", transport: "the transport", moved: "what's moved", connector: "the connector", node: "this place", kind: "the item type", place: "the place", default: "the default", world: "the world's settings" };

// A value found (before modifiers): where from, and whether it was ticked Fixed.
// `done`: made by the modifiers already (createdBy).
type Found = { value: number; from: Source; fixed?: boolean; field?: string; holder?: string; parts?: string; done?: boolean };

// The found value with this place's modifiers applied (none to a Fixed one); with no value found, the
// modifiers alone (a fix or an add starts one). How it was made goes in `parts`. `rework` works it out again
// part way along (owner, 13 Dec: "flat or per something else (eg time)") over the running value so far
// (what earlier stretches left that persists: persistedValue), the modifiers here on top. `keys`: the
// fields it's read as, for the running value. A modifier that persists acts through the running value
// (effectsAt), not here.
export function withModifiers(input: string, found: Found | undefined, mods: Modifier[], keys: string[] = []): InputValue | undefined {
  if (found?.fixed) return { input, ...dropFixed(found), fixed: true };
  const local = mods.filter((m) => m.persists !== true);
  const base = found?.done ? undefined : found?.value;
  const rework = (since: number, along: number, state: CarriedValues): number | undefined => {
    const v = persistedValue(state, keys, base);
    return applyModifiers(v, actingHere(local, since, along, state), since, along).value ?? v;
  };
  const { value, applied } = applyModifiers(base, local.filter(atStart));
  const entry = value ?? base;
  if (entry === undefined) {
    // Nothing yet: only a per change or one that persists might make it later.
    return undefined;
  }
  const varies = local.some((m) => m.per || m.span) ? { varies: true } : {};
  if (found?.done || applied.length === 0) return { input, ...(found ? dropFixed(found) : { from: "connector" as Source }), value: entry, rework, ...varies };
  const words = applied.map((m) => `${modifierWords(m)}${howWords(m)} (${m.from})`);
  const start = found ? `${found.parts ? `${plain(found.value)} [${found.parts}]` : plain(found.value)} (${BASE_WORDS[found.from]})` : "";
  const parts = [start, ...words].filter(Boolean).join(" ").replace(/^\+ /, "");
  const from = found ? dropFixed(found) : { from: "connector" as Source };
  return { input, ...from, value: entry, parts, rework, ...varies };
}

// Whether a span reaches part of this stretch (owner, 13 Dec): then how far along is read with each value.
export function spansOn(items: Item[], at: ReadAt): boolean {
  return "link" in at && featuresOnStretch(items, at.link, at.off).some((f) => f.span && !f.off);
}

// Whether any running value persists from a change to a value that isn't carried (checked before working
// values out again, as it rarely does).
export function anyPersisted(state: CarriedValues): boolean {
  for (const k in state) if (k.startsWith("persist")) return true;
  return false;
}

// A value with what persists from earlier on the route (owner, 13 Dec: "fix() may need to be treated as a
// basis not an abs number if we need memory"): a fix that persisted sets the basis, then what was added,
// then what was multiplied. Kept in the journey's running values under `persist=:`, `persist+:` and
// `persist*:` (the last as a logarithm, so multiplying adds up) by field.
export function persistedValue(state: CarriedValues, keys: string[], v: number | undefined): number | undefined {
  let value = v;
  let add = 0;
  let log = 0;
  for (const k of keys) {
    if (state[`persist=:${k}`] !== undefined && value === v) value = state[`persist=:${k}`];
    add += state[`persist+:${k}`] ?? 0;
    log += state[`persist*:${k}`] ?? 0;
  }
  if (add === 0 && log === 0) return value;
  return ((value ?? 0) + add) * Math.exp(log);
}

// The fields a value is read as, lower case: the keys of its running value.
export function keysFor(items: Item[], world: string | undefined, names: string[]): string[] {
  return fieldsReadAs(items, world, names).map((f) => f.trim().toLowerCase());
}

function dropFixed(f: Found): Omit<Found, "fixed" | "done"> {
  const { fixed: _fixed, done: _done, ...rest } = f;
  return rest;
}

// A value set by hand at one level, and whether it's Fixed.
function givenFound(values: JourneyValue[] | undefined, input: string, from: Source): Found | undefined {
  const v = (values ?? []).find((x) => x.input === input);
  const n = numberOf(v?.value);
  return n === undefined ? undefined : { value: n, from, ...(v?.fixed ? { fixed: true } : {}) };
}

// The names a value is modified by: the input's own name and the fields it reads.
function modifiedBy(input: ModelInput): string[] {
  return [...new Set([input.name, ...readsOf(input)])];
}

// One input's value for one stretch: the first found of the stretch, its network type, the trip (set by
// hand), the transport (this stretch's), what's moved, the connector's own value (this way first), the
// model's default; then the modifiers of the features here (unless it's Fixed).
export function inputValue(items: Item[], journey: Journey, link: Link, direction: "from to" | "to from", input: ModelInput, skip: string[] = [], part?: Part): InputValue | undefined {
  const off = offOnStretch(items, journey, link, skip);
  const mods = modifiersFor(items, { link, off, ...(part ? { part } : {}) }, modifiedBy(input));
  return withModifiers(input.name, baseInputValue(items, journey, link, direction, input, off, mods), mods, keysFor(items, link.world, modifiedBy(input)));
}

// The value before modifiers.
function baseInputValue(items: Item[], journey: Journey, link: Link, direction: "from to" | "to from", input: ModelInput, off: FeaturesOff, mods: Modifier[]): Found | undefined {
  const fields = fieldsReadAs(items, link.world, readsOf(input)); // and every field read as one of them (field-variables.ts)
  const transport = transportFor(items, journey, link);
  const own = characteristicsOf(items, link, direction, off, false);
  const firstOf = (from: Source, read: (f: string) => number | undefined, holder?: string): Found | undefined => {
    for (const f of fields) {
      const n = read(f);
      if (n !== undefined) return { value: n, from, field: f, ...(holder ? { holder } : {}) };
    }
    return undefined;
  };
  const levels: (() => Found | undefined)[] = [
    () => givenFound(stretchOf(journey, link)?.values, input.name, "stretch"),
    () => givenFound(networkOf(items, journey, link)?.values, input.name, "network"),
    () => givenFound(journey.values, input.name, "trip"),
    () => firstOf("transport", (f) => thingNumber(items, transport, f), transport),
    () => firstOf("moved", (f) => thingNumber(items, journey.what, f), journey.what),
    () => firstOf("connector", (f) => own.find((c) => same(c.name, f))?.number) ?? createdBy(mods, "connector"),
    () => (input.default === undefined || numberOf(input.default) === undefined ? undefined : { value: numberOf(input.default)!, from: input.fromWorld ? "world" : "default" }),
  ];
  for (const read of levels) {
    const found = read();
    if (found) return found;
  }
  return undefined;
}

// A value given in a set-up (a flat value), with this place's modifiers (owner, 13 Dec: hand-set values
// are adjusted too).
export function flatWithModifiers(items: Item[], at: ReadAt, input: ModelInput, value: number, fixed?: boolean): InputValue {
  return withModifiers(input.name, { value, from: "setup", ...(fixed ? { fixed: true } : {}) }, modifiersFor(items, at, modifiedBy(input)), keysFor(items, worldOf(items, at), modifiedBy(input)))!;
}

// What a model gives, adjusted by this place's modifiers of that name (owner, 13 Dec: "a modelled input
// calcd then adj, then the top level calcd, then adj") where the model (or the journey: its event,
// template or package) says to apply them; else unchanged, and an information flag says what was left out
// (once per model here). A carried model's formulas are changes, not the value: left alone here.
export function outputAdjuster(items: Item[], journey: Journey, at: ReadAt, flag?: (why: string) => void): (model: Model, value: number, since?: number, along?: number, state?: CarriedValues) => number {
  const told = new Set<string>();
  const cache = new Map<string, { mods: Modifier[]; local: Modifier[]; keys: string[] }>();
  return (model, value, since = 0, along = 0, state = {}) => {
    const name = outputOf(model);
    if (!name || model.measure === "carried" || model.measure === "package") return value;
    let got = cache.get(model.key);
    if (!got) {
      const mods = outputModifiers(items, at, model);
      cache.set(model.key, (got = { mods, local: mods.filter((m) => m.persists !== true), keys: outputKeys(items, at, model) }));
    }
    const { mods, local, keys } = got;
    const persisted = anyPersisted(state) ? (persistedValue(state, keys, value) ?? value) : value;
    // The guard (owner, 15 Dec: "Keep the guard for now then - flag the usage of it"): a modifier that
    // already changed what the model reads isn't applied again to what it gives; said once per model here.
    if (flag && !told.has(`guard|${model.key}`) && appliesModifiers(journey, model)) {
      told.add(`guard|${model.key}`);
      const skipped = modifiersFor(items, at, [name]).filter((m) => m.persists !== true && !mods.some((x) => x.text === m.text && x.from === m.from && x.field === m.field));
      if (skipped.length) flag(`${skipped.map((m) => `${m.from}'s ${m.field ?? name} ${modifierWords(m)}`).join(", ")} not applied again to ${model.name}'s ${name}: it already changed what ${model.name} reads.`);
    }
    if (mods.length === 0 && persisted === value) return value;
    if (!appliesModifiers(journey, model)) {
      if (flag && !told.has(model.key) && mods.length) flag(`${model.name} gives ${name} as worked out: ${mods.map((m) => `${modifierWords(m)}${howWords(m)} (${m.from})`).join(", ")} not applied (tick Apply modifiers on the model, or on the event).`);
      told.add(model.key);
      return value;
    }
    return applyModifiers(persisted, actingHere(local, since, along, state), since, along).value ?? persisted;
  };
}

// The world a place on the route is in.
function worldOf(items: Item[], at: ReadAt): string | undefined {
  return "link" in at ? at.link.world : worldOfPlace(items, at.place);
}

// The fields a model's output is read as (its running value), less those its inputs read.
function outputKeys(items: Item[], at: ReadAt, model: Model): string[] {
  const read = new Set(model.inputs.flatMap(modifiedBy).flatMap((n) => keysFor(items, worldOf(items, at), [n])));
  return keysFor(items, worldOf(items, at), [outputOf(model)]).filter((k) => !read.has(k));
}

// The modifiers on what a model gives: those of its output's name, less any one already used on its inputs
// (the ready-made Speed reads the field speed and gives speed: Mud's × 0.5 halves it once, not twice).
function outputModifiers(items: Item[], at: ReadAt, model: Model): Modifier[] {
  const read = new Set(model.inputs.flatMap(modifiedBy).flatMap((n) => fieldsReadAs(items, "link" in at ? at.link.world : worldOfPlace(items, at.place), [n])).map((n) => n.trim().toLowerCase()));
  return modifiersFor(items, at, [outputOf(model)]).filter((m) => !read.has((m.field ?? "").trim().toLowerCase()));
}

// Whether a model's output is adjusted: the event's (or its template's or package's) choice, else the
// model's own tick (owner, 13 Dec: "Models, packages and templates get a tick to apply output modifiers").
export function appliesModifiers(journey: Journey, model: Model): boolean {
  if (journey.applyModifiers) return journey.applyModifiers === "yes";
  return !!model.applyModifiers;
}

// How a model's output is adjusted here, in words ("× 0.5 (Mud)"), when it is.
export function outputWords(items: Item[], journey: Journey, at: ReadAt, model: Model): string {
  const name = outputOf(model);
  if (!name || !appliesModifiers(journey, model) || model.measure === "carried") return "";
  const mods = outputModifiers(items, at, model);
  const local = mods.filter((m) => m.persists !== true);
  return local.length ? applyModifiers(0, local).applied.map((m) => `${modifierWords(m)}${howWords(m)} (${m.from})`).join(" ") : "";
}

// The fields an input reads, in order: those named, else a field of its own name.
function readsOf(input: ModelInput): string[] {
  const named = readsNamed(input);
  return named.length ? named : [input.name];
}

// The field names typed in an input's reads box.
export function readsNamed(input: ModelInput): string[] {
  // A one-name `reads` from before 10 Dec isn't read (a red flag on its model: olderShape, models.ts).
  return Array.isArray(input.reads) ? input.reads.map((r) => r.trim()).filter(Boolean) : [];
}

// A stretch's length: given on the journey (this stretch, its network type), else the connector's
// characteristic ticked "measures position" on its network type, else one called length, distance or
// miles (any case); else its length worked out along a road it's a stretch of.
export function lengthOf(items: Item[], journey: Journey, link: Link): InputValue | undefined {
  for (const [from, values] of [["stretch", stretchOf(journey, link)?.values], ["network", networkOf(items, journey, link)?.values]] as const) {
    const n = given(values, "length");
    if (n !== undefined) return { input: "length", value: n, from };
  }
  const ticked = (linkKindAsRead(items, link.linkKind)?.fields ?? []).filter((f) => f.measures).map((f) => f.name);
  for (const field of [...ticked, "length", "distance", "miles"]) {
    const c = connectorNumber(items, journey, link, "from to", field);
    if (c) return { input: "length", value: c.value, from: "connector", field, parts: c.parts };
  }
  for (const road of link.partOf ?? []) {
    for (const m of measuresAlong(items, link.world, road)) {
      const v = m.lengths.get(link.key)?.value;
      if (v !== undefined) return { input: "length", value: v, from: "connector", field: m.field, parts: `${plain(v)} (worked out along ${routeName(items, road)})` };
    }
  }
  return undefined;
}

// How much of a field a connector has, for a model that's a rate of it (owner, 13 Dec: "a different model
// may track pathogens instead of length"): given on the journey for the leg or its network type, else the
// connector's own (its item's, features adding). Length reads as lengthOf.
export function amountOf(items: Item[], journey: Journey, link: Link, field: string): InputValue | undefined {
  if (same(field, "length")) return lengthOf(items, journey, link);
  for (const [from, values] of [["stretch", stretchOf(journey, link)?.values], ["network", networkOf(items, journey, link)?.values]] as const) {
    const n = given(values, field);
    if (n !== undefined) return { input: field, value: n, from };
  }
  const c = connectorNumber(items, journey, link, "from to", field);
  return c ? { input: field, value: c.value, from: "connector", field, parts: c.parts } : undefined;
}

// What a connector has, for a flag saying no length was found.
export function characteristicNames(items: Item[], link: Link): string[] {
  return characteristicsOf(items, link, "from to").map((c) => c.name);
}


// The journey's settings for a node's item type: the first of its templates (or the templates they're
// flavours of, nearest first) that has some.
export function kindSettingsFor(items: Item[], journey: Journey, place: string) {
  const thing = thingOf(items, place);
  if (!thing) return undefined;
  for (const k of thing.kinds.flatMap((k) => kindLine(items, thing.world, k))) {
    const own = (journey.kinds ?? []).find((x) => x.kind === k.key);
    if (own) return own;
  }
  return undefined;
}

// What's switched off at one node: its own, and its item type's.
export function offAtNode(items: Item[], journey: Journey, place: string): FeaturesOff {
  const own = (journey.stops ?? []).find((s) => s.place === place);
  const kind = kindSettingsFor(items, journey, place);
  return { ids: own?.featuresOff ?? [], allHere: !!own?.allOff, keys: kind?.featuresOff ?? [], allAbove: !!kind?.allOff, above: "item type" };
}

// One input of a wait model at a node: the node, its item type, the trip (set by hand), the transport,
// what's moved, the place's own values, the model's default; then the modifiers of its features (unless
// it's Fixed).
export function nodeInput(items: Item[], journey: Journey, place: string, off: FeaturesOff, input: ModelInput): InputValue | undefined {
  const mods = modifiersFor(items, { place, off }, modifiedBy(input));
  return withModifiers(input.name, baseNodeInput(items, journey, place, off, input, mods), mods, keysFor(items, worldOfPlace(items, place), modifiedBy(input)));
}

function baseNodeInput(items: Item[], journey: Journey, place: string, off: FeaturesOff, input: ModelInput, mods: Modifier[]): Found | undefined {
  const fields = fieldsReadAs(items, worldOfPlace(items, place), readsOf(input));
  const own = (journey.stops ?? []).find((s) => s.place === place);
  const kind = kindSettingsFor(items, journey, place);
  for (const [from, values] of [["node", own?.values], ["kind", kind?.values], ["trip", journey.values]] as const) {
    const found = givenFound(values, input.name, from);
    if (found) return found;
  }
  for (const [from, holder] of [["transport", journey.transport], ["moved", journey.what]] as const) {
    for (const f of fields) {
      const n = thingNumber(items, holder, f);
      if (n !== undefined) return { value: n, from, field: f, holder: holder! };
    }
  }
  const chars = nodeCharacteristics(items, place, off, false);
  for (const f of fields) {
    const c = chars.find((x) => same(x.name, f));
    if (c?.number !== undefined) return { value: c.number, from: "place", field: f };
  }
  const created = createdBy(mods, "place");
  if (created) return created;
  const d = input.default === undefined ? undefined : numberOf(input.default);
  return d === undefined ? undefined : { value: d, from: input.fromWorld ? "world" : "default" };
}

// --- What persists, and what's only here (owner, 13 Dec: "the magic marshes give you a boost inside but
// then you revert"; "fix() may need to be treated as a basis") ---------------------------------------------
// A journey keeps a running value for what persists: a carried value's own (weariness), and for any other
// value what persisting changes have added up to (persistedValue). A change that doesn't persist is a local
// overlay: on a carried value it's what's read here, not what's carried on.
//   entry:   the flat changes that persist, made on reaching the stretch or place;
//   rate:    those per time or per distance, as a change per unit of time (`speed`: distance per unit time);
//   overlay: a carried value as read here, with the changes here that don't persist;
//   crossings: on a stretch, the spans that begin part way along (owner, 13 Dec): where (a share of the
//            section) and what persists from them, made on crossing in.
// How far along is in the state under DONE (modifiers.ts): a span's changes act only within it.
export type Effects = {
  entry: (state: CarriedValues) => CarriedValues;
  rate: (state: CarriedValues, speed: number) => CarriedValues;
  overlay: (env: Record<string, number>, since: number, along: number, state?: CarriedValues) => Record<string, number>;
  crossings: { at: number; key: string; entry: (state: CarriedValues) => CarriedValues }[];
  any: boolean;
};

type Carried = { key: string; name: string };

// Every modifier of the features here, whatever value it's for.
function allModifiersAt(items: Item[], at: ReadAt): Modifier[] {
  const world = worldOf(items, at);
  const features = "link" in at ? featuresOnStretch(items, at.link, at.off) : featuresAtNode(items, at.place, at.off);
  const plainOp = plainNumberIn(items, world);
  const out: Modifier[] = [];
  for (const f of nearestFirst(features)) if (!f.off) out.push(...featureModifiers(items, at, f, plainOp));
  return out;
}

export function effectsAt(items: Item[], at: ReadAt, plan: Carried[]): Effects {
  const mods = allModifiersAt(items, at);
  const later = new Map<string, { at: number; mods: Modifier[] }>();
  const now: Modifier[] = [];
  // Every span from part way along is crossed into (when, for its changes per time or distance); what persists
  // from it is made then.
  for (const m of mods) {
    if (atStart(m)) now.push(m);
    else {
      const got = later.get(m.span!.key) ?? { at: m.span!.a, mods: [] };
      later.set(m.span!.key, got);
      if (m.per || m.persists === false) now.push(m);
      else got.mods.push(m);
    }
  }
  const made = effectsOf(items, at, plan, now);
  const crossings = [...later].map(([key, x]) => ({ key, at: x.at, entry: effectsOf(items, at, plan, x.mods).entry })).sort((a, b) => a.at - b.at);
  return { ...made, crossings, any: made.any || crossings.length > 0 };
}

// What these modifiers do to the running values.
function effectsOf(items: Item[], at: ReadAt, plan: Carried[], mods: Modifier[]): Effects {
  const world = worldOf(items, at);
  const carriedOf = (m: Modifier) => plan.filter((p) => keysFor(items, world, [p.name]).includes((m.field ?? "").trim().toLowerCase()));
  const entry: { key: string; mods: Modifier[] }[] = [];
  const perTime: { key: string; m: Modifier; carried: boolean }[] = [];
  const overlay = new Map<string, Modifier[]>();
  const addEntry = (key: string, m: Modifier) => {
    const got = entry.find((e) => e.key === key);
    if (got) got.mods.push(m);
    else entry.push({ key, mods: [m] });
  };
  for (const m of mods) {
    const carried = carriedOf(m);
    if (carried.length) {
      for (const p of carried) {
        if (m.persists === false) overlay.set(p.name, [...(overlay.get(p.name) ?? []), m]);
        else if (m.per) perTime.push({ key: p.key, m, carried: true });
        else addEntry(p.key, m);
      }
    } else if (m.persists === true) {
      const f = (m.field ?? "").trim().toLowerCase();
      if (m.per) perTime.push({ key: f, m, carried: false });
      else addEntry(`ordinary:${f}`, m);
    }
  }
  return {
    any: entry.length > 0 || perTime.length > 0 || overlay.size > 0,
    crossings: [],
    entry: (state) => {
      if (!entry.length) return state;
      const out = { ...state };
      for (const e of entry) {
        if (!e.key.startsWith("ordinary:")) {
          const v = applyModifiers(out[e.key], e.mods).value;
          if (v !== undefined) out[e.key] = v;
          continue;
        }
        const f = e.key.slice("ordinary:".length);
        const fix = e.mods.find((m) => m.op === "replace");
        if (fix) {
          out[`persist=:${f}`] = fix.n; // a new basis: what persisted before starts again from it
          out[`persist+:${f}`] = 0;
          out[`persist*:${f}`] = 0;
        }
        for (const m of e.mods) {
          if (m.op === "add") out[`persist+:${f}`] = (out[`persist+:${f}`] ?? 0) + m.n;
          if (m.op === "multiply" && m.n > 0) out[`persist*:${f}`] = (out[`persist*:${f}`] ?? 0) + Math.log(m.n);
        }
      }
      return out;
    },
    rate: (state, speed) => {
      const out: CarriedValues = {};
      for (const { key, m, carried } of perTime) {
        if (m.span && !actingHere([m], 0, 0, state).length) continue; // outside its span
        const by = m.per === "distance" ? speed : 1;
        if (m.op !== "add" && !(m.op === "multiply" && m.n > 0)) continue; // a fix or a limit has no rate
        if (carried) out[key] = (out[key] ?? 0) + (m.op === "add" ? m.n : (state[key] ?? 0) * Math.log(m.n)) * by;
        else {
          const k = m.op === "add" ? `persist+:${key}` : `persist*:${key}`;
          out[k] = (out[k] ?? 0) + (m.op === "add" ? m.n : Math.log(m.n)) * by;
        }
      }
      return out;
    },
    overlay: (env, since, along, state = {}) => {
      if (!overlay.size) return env;
      const out = { ...env };
      for (const [name, list] of overlay) {
        if (out[name] === undefined) continue;
        out[name] = applyModifiers(out[name], actingHere(list, since, along, state), since, along).value ?? out[name];
      }
      return out;
    },
  };
}
