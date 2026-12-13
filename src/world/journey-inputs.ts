// Where each value a journey's model reads comes from (spec/research/propagation-first-principles.md §7):
// the stretch, the network type, the trip, the transport, what's moved, the connector's characteristics
// (its fields and its features', owner 9 Dec: "feature fields FEED characteristics"), the model's
// default; and the same at a node (a place set off from, owner 10 Dec). Moved out of journeys.ts
// (clean-up, 12 Dec), word for word.


import type { Item, Journey, JourneyValue, Link, ModelInput } from "../items/items";
import { kindLine, linkKindIs, linkKindAsRead } from "./kinds";
import { measuresAlong, numberOf } from "./positions";
import { plain } from "./formula";
import { featuresOf } from "./features";
import { featureLineKeys } from "./feature-flavours";
import { alongEntryOf, alongFeatureValues, alongHolder, alongKey, alongName, isAlongKey } from "./along";
import { valueByName } from "./template-values";
import { holderOf } from "./generic-items";
import { linkOf, thingOf } from "./lookups";
import type { InputValue, Source } from "./journeys";
import { routeName } from "./routes";
import { fieldsReadAs } from "./field-variables";
import { applyModifiers, modifierWords, readModifier, type Modifier, type Op, type PlainNumber } from "./modifiers";
import { worldSettings } from "./world-settings";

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
export type StretchFeature = { id: string; key: string; name: string; where: string; values: { field: string; value: string }[]; off: boolean; offBy?: OffBy };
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

export function featuresOnStretch(items: Item[], link: Link, offHere: FeaturesOff | string[] = []): StretchFeature[] {
  const off = asOff(offHere);
  const out: StretchFeature[] = [];
  const add = (id: string, key: string, name: string, where: string, values: { field: string; value: string }[]) => {
    if (out.some((f) => f.id === id)) return;
    const offBy = offReason(off, id, featureLineKeys(items, key));
    out.push({ id, key, name, where, values: values.filter((v) => v.value.trim() !== ""), off: !!offBy, ...(offBy ? { offBy } : {}) });
  };
  const fromHolder = (holder: string, where: string) => {
    for (const r of featuresOf(items, holder)) if (!r.off) add(`${holder}|${r.id}`, r.feature.key, r.name || r.copy || r.feature.name, where, r.values);
  };
  fromHolder(link.key, "on the connector");
  // What sits along it: entries and items on the connector itself, or placed on this stretch of a road.
  const sitters = new Set<string>();
  for (const e of link.along ?? []) sitters.add(alongKey(link.key, e.id));
  for (const whole of [...(link.partOf ?? []), ...(link.asThing ? [link.asThing] : [])]) {
    for (const m of measuresAlong(items, link.world, whole)) for (const sat of m.sitting) if (!sat.stretch || sat.stretch.key === link.key) if (sat.stretch || whole === link.asThing) sitters.add(sat.place);
  }
  for (const key of sitters) {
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

export function characteristicsOf(items: Item[], link: Link, direction: "from to" | "to from", offHere: FeaturesOff | string[] = []): Characteristic[] {
  const out: Characteristic[] = [];
  const base = baseAdder(out);
  const fields = link.fields ?? [];
  for (const f of fields.filter((x) => x.direction === direction)) base(f.field, f.value, "the connector");
  for (const f of fields.filter((x) => !x.direction)) base(f.field, f.value, "the connector");
  const item = link.asThing ? thingOf(items, link.asThing) : undefined;
  for (const f of item?.fields ?? []) if (!f.of && !f.copy) base(f.field, f.value, "the connector's item");
  addFeatures(out, featuresOnStretch(items, link, offHere), plainNumberIn(items, link.world));
  return out;
}

// A node's characteristics (owner, 10 Dec: "features in general may be read"): its own fields (and its
// templates' and presets' values), with its features' fields feeding them as on a connector.
export function nodeCharacteristics(items: Item[], place: string, offHere: FeaturesOff | string[] = []): Characteristic[] {
  const out: Characteristic[] = [];
  const base = baseAdder(out);
  const thing = thingOf(items, place);
  if (thing) {
    const features = new Set(items.filter((i) => i.kind === "feature").map((i) => i.key));
    for (const f of thing.fields) if (!f.copy && !(f.of && features.has(f.of))) base(f.field, f.value, "the place");
    for (const k of thing.kinds.flatMap((k) => kindLine(items, thing.world, k))) for (const f of k.fields) base(f.name, valueByName(items, thing, f.name) ?? "", "the place");
  }
  addFeatures(out, featuresAtNode(items, place, offHere), plainNumberIn(items, worldOfPlace(items, place)));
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

// Features feed characteristics: a field not there yet is made; a number changes a number by its
// modifier (modifiers.ts: replace → add → multiply → limits; a plain number adds unless World → Settings
// says it sets). Nearest first for replace: what's along the connector, then the connector's own.
function addFeatures(out: Characteristic[], features: StretchFeature[], plainOp: PlainNumber): void {
  const changes = new Map<string, { name: string; mods: Modifier[] }>();
  const nearestFirst = [...features.filter((f) => !f.where.startsWith("on the connector")), ...features.filter((f) => f.where.startsWith("on the connector"))];
  for (const feature of nearestFirst) {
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

// One input's value for one stretch: the first found of the stretch, its network type, the trip, the
// transport (this stretch's), what's moved, the connector's characteristics (this way first), the
// model's default.
export function inputValue(items: Item[], journey: Journey, link: Link, direction: "from to" | "to from", input: ModelInput, skip: string[] = []): InputValue | undefined {
  const fields = fieldsReadAs(items, link.world, readsOf(input)); // and every field read as one of them (field-variables.ts)
  const transport = transportFor(items, journey, link);
  let parts: string | undefined;
  let field = fields[0];
  // The first of the fields it reads found on this holder (owner, 10 Dec: "Moving pace and walking pace").
  const firstOf = (read: (f: string) => number | undefined): number | undefined => {
    for (const f of fields) {
      const n = read(f);
      if (n !== undefined) return (field = f), n;
    }
    return undefined;
  };
  const levels: [Source, () => number | undefined][] = [
    ["stretch", () => given(stretchOf(journey, link)?.values, input.name)],
    ["network", () => given(networkOf(items, journey, link)?.values, input.name)],
    ["trip", () => given(journey.values, input.name)],
    ["transport", () => firstOf((f) => thingNumber(items, transport, f))],
    ["moved", () => firstOf((f) => thingNumber(items, journey.what, f))],
    ["connector", () => firstOf((f) => {
      const c = connectorNumber(items, journey, link, direction, f, skip);
      parts = c?.parts;
      return c?.value;
    })],
    [input.fromWorld ? "world" : "default", () => (input.default === undefined ? undefined : numberOf(input.default))],
  ];
  for (const [from, read] of levels) {
    const value = read();
    if (value === undefined) continue;
    const holder = from === "transport" ? transport : from === "moved" ? journey.what : undefined;
    return { input: input.name, value, from, ...(from === "transport" || from === "moved" || from === "connector" ? { field } : {}), ...(holder ? { holder } : {}), ...(from === "connector" && parts ? { parts } : {}) };
  }
  return undefined;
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

// One input of a wait model at a node: the node, its item type, the trip, the transport, what's moved,
// the place's characteristics (its own fields and its features'), the model's default.
export function nodeInput(items: Item[], journey: Journey, place: string, off: FeaturesOff, input: ModelInput): InputValue | undefined {
  const fields = fieldsReadAs(items, worldOfPlace(items, place), readsOf(input));
  const own = (journey.stops ?? []).find((s) => s.place === place);
  const kind = kindSettingsFor(items, journey, place);
  for (const [from, values] of [["node", own?.values], ["kind", kind?.values], ["trip", journey.values]] as const) {
    const n = given(values, input.name);
    if (n !== undefined) return { input: input.name, value: n, from };
  }
  for (const [from, holder] of [["transport", journey.transport], ["moved", journey.what]] as const) {
    for (const f of fields) {
      const n = thingNumber(items, holder, f);
      if (n !== undefined) return { input: input.name, value: n, from, field: f, holder: holder! };
    }
  }
  const chars = nodeCharacteristics(items, place, off);
  for (const f of fields) {
    const c = chars.find((x) => same(x.name, f));
    if (c?.number !== undefined) return { input: input.name, value: c.number, from: "place", field: f, ...(c.parts.length > 1 ? { parts: partsWords(c) } : {}) };
  }
  const d = input.default === undefined ? undefined : numberOf(input.default);
  return d === undefined ? undefined : { input: input.name, value: d, from: input.fromWorld ? "world" : "default" };
}
