// What sits along a connector without being an item (owner, 7 Dec: "we have a connection, we have
// sits on … qualitative, potentially give a distance, until they were nominated as an item").
//
// An entry is kept on what it sits along: a connection (a link of a network type), a road (its item),
// or a stretch (on the link its item stands for, so the link and its item show the same entries). Its
// position is a sitting link's (positions.ts), so positions.ts reads each entry as a stand-in sitting
// link whose `from` is the entry's own key, `along:<holder>:<id>`. Nothing derived is stored.
// Build log "7 Dec 2026: World — sits on, along a connector".

import { featureAsRead } from "./feature-flavours";
import type { AlongEnd, AlongEntry, Feature, Item, Link, LinkValue, Thing } from "../items/items";
import { linkOf, rememberedFor, thingOf } from "./lookups";

const PREFIX = "along:";

// The key an entry goes by in positions and on the Diagram.
export function alongKey(holder: string, id: string): string {
  return `${PREFIX}${holder}:${id}`;
}

export function isAlongKey(key: string | undefined): boolean {
  return !!key?.startsWith(PREFIX);
}

// The holder and id in an entry's key.
export function alongParts(key: string): { holder: string; id: string } | undefined {
  if (!isAlongKey(key)) return undefined;
  const rest = key.slice(PREFIX.length);
  const cut = rest.lastIndexOf(":");
  return cut < 0 ? undefined : { holder: rest.slice(0, cut), id: rest.slice(cut + 1) };
}

// Where entries for a connector, road or stretch item are kept: a stretch's item keeps them on the
// link it stands for; anything else keeps its own.
export function alongHolder(items: Item[], key: string): string {
  // Links by the item they stand for, once per list of items (large worlds, 13 Dec).
  const stands = rememberedFor(items, "links by what they stand for", () => {
    const out = new Map<string, string>();
    for (const i of items) if (i.kind === "link" && i.asThing && !out.has(i.asThing)) out.set(i.asThing, i.key);
    return out;
  });
  return stands.get(key) ?? key;
}

function holderOf(items: Item[], key: string): Link | Thing | undefined {
  return linkOf(items, key) ?? thingOf(items, key);
}

// The entries along a connector, road or stretch item.
export function alongOf(items: Item[], key: string): AlongEntry[] {
  return holderOf(items, alongHolder(items, key))?.along ?? [];
}

// One entry by its key.
export function alongEntryOf(items: Item[], key: string): AlongEntry | undefined {
  const parts = alongParts(key);
  return parts ? holderOf(items, parts.holder)?.along?.find((e) => e.id === parts.id) : undefined;
}

// What an entry is called: its description; with a feature, its name and the feature's ("Fergie's
// (Toll house)"), or the feature's alone.
export function alongName(items: Item[], key: string): string {
  const entry = alongEntryOf(items, key);
  const feature = entry?.feature ? featureOf(items, entry.feature) : undefined;
  if (feature) return entry?.text ? `${entry.text} (${feature.name})` : feature.name;
  return entry?.text || "(something along it)";
}

// As read: a flavour with its parent's fields and sits-along (feature-flavours.ts).
function featureOf(items: Item[], key: string): Feature | undefined {
  const f = items.find((i): i is Feature => i.kind === "feature" && i.key === key);
  return f && featureAsRead(items, f);
}

// Whether an entry is a range (owner, 13 Dec): as its feature (or its preset's feature) sits along; a
// description, as ticked on it (or, as first built, with an end set).
export function isRange(items: Item[], entry: AlongEntry): boolean {
  if (entry.feature) {
    const chosen = featureOf(items, entry.feature);
    const base = chosen?.form === "preset" && chosen.of ? featureOf(items, chosen.of) : chosen;
    return base?.sitsAs === "range";
  }
  return entry.range ?? !!(entry.to || entry.toFields?.length);
}

// A range's end as stored, or as first built (#280): `to` an anchor; `toFields` a distance from `startFrom`,
// where its start is measured from.
export function endOf(entry: AlongEntry, startFrom?: string): AlongEnd {
  if (entry.end) return entry.end;
  if (entry.to) return { from: entry.to };
  if (entry.toFields?.length) return { from: startFrom, ...(entry.towards ? { towards: entry.towards } : {}), fields: entry.toFields, ...(entry.fraction ? { fraction: true } : {}) };
  return {};
}

// What an end is placed from: its anchor, else its own start.
export const START = "@start";
export const NEXT = "@next";

// Changes a range's end (fields as given; empty parts dropped); the first-built `to` and `toFields` go.
export function setAlongEnd(items: Item[], key: string, end: AlongEnd | undefined): Item[] {
  const parts = alongParts(key);
  if (!parts) return items;
  return withEntries(items, parts.holder, (list) =>
    list.map((e) => {
      if (e.id !== parts.id) return e;
      const tidyEnd = end ? (Object.fromEntries(Object.entries(end).filter(([, v]) => v !== undefined && v !== "" && v !== false && !(Array.isArray(v) && !v.length))) as AlongEnd) : undefined;
      return clean({ ...e, end: tidyEnd && Object.keys(tidyEnd).length ? tidyEnd : undefined, to: undefined, toFields: undefined });
    }),
  );
}

// Whether a feature or preset can sit along a connector (a preset follows its feature).
function canSitAlong(items: Item[], key: string): boolean {
  const f = featureOf(items, key);
  if (!f) return false;
  if (f.form === "preset") return !!(f.of && featureOf(items, f.of)?.sitsOn);
  return f.form === "feature" && !!f.sitsOn;
}

// The features and presets that can sit along a connector, in a world.
export function sitsAlongFeatures(items: Item[], world: string): Feature[] {
  return items.filter((i): i is Feature => i.kind === "feature" && i.world === world && canSitAlong(items, i.key));
}

// An entry's feature values, one per field of its feature: its own, else its preset's.
export function alongFeatureValues(items: Item[], entry: AlongEntry): { field: string; value: string; own: boolean }[] {
  const chosen = entry.feature ? featureOf(items, entry.feature) : undefined;
  if (!chosen) return [];
  const base = chosen.form === "preset" && chosen.of ? featureOf(items, chosen.of) : chosen;
  return (base?.fields ?? []).map((f) => {
    const own = entry.values?.find((v) => v.field === f.name)?.value;
    const preset = chosen.form === "preset" ? chosen.values?.find((v) => v.field === f.name)?.value : undefined;
    return { field: f.name, value: own ?? preset ?? "", own: own !== undefined };
  });
}

// Sets one of an entry's feature values; blank removes it (back to its preset's).
export function setAlongFeatureValue(items: Item[], key: string, field: string, value: string): Item[] {
  const parts = alongParts(key);
  if (!parts) return items;
  return withEntries(items, parts.holder, (list) =>
    list.map((e) => {
      if (e.id !== parts.id) return e;
      const kept = (e.values ?? []).filter((v) => v.field !== field);
      return clean({ ...e, values: value.trim() ? [...kept, { field, value: value.trim() }] : kept });
    }),
  );
}

function withEntries(items: Item[], holder: string, change: (list: AlongEntry[]) => AlongEntry[]): Item[] {
  return items.map((i) => {
    if ((i.kind !== "link" && i.kind !== "thing") || i.key !== holder) return i;
    const next = change(i.along ?? []);
    const out = { ...i, along: next } as Link | Thing;
    if (!next.length) delete out.along;
    return out;
  });
}

// Adds an entry along a connector, road or stretch item; its key back.
export function addAlong(items: Item[], key: string, entry: Omit<AlongEntry, "id">): { items: Item[]; key: string; problem?: string } {
  if (entry.feature && !canSitAlong(items, entry.feature)) return { items, key: "", problem: "that feature can't sit along a connector (tick Sits along on it)" };
  const holder = alongHolder(items, key);
  const taken = new Set(alongOf(items, key).map((e) => e.id));
  let n = taken.size + 1;
  while (taken.has(String(n))) n++;
  const id = String(n);
  return { items: withEntries(items, holder, (list) => [...list, clean({ ...entry, id })]), key: alongKey(holder, id) };
}

// Changes an entry: its description, feature or position (fields with setAlongValue). A feature that
// can't sit along a connector is refused (left as it was).
export function changeAlong(items: Item[], key: string, patch: Partial<Omit<AlongEntry, "id" | "fields">>): Item[] {
  if (patch.feature && !canSitAlong(items, patch.feature)) return items;
  const parts = alongParts(key);
  if (!parts) return items;
  // Another feature: the old one's values go with it.
  const values = (e: AlongEntry) => ("feature" in patch && patch.feature !== e.feature ? { values: undefined } : {});
  // Choosing what it's measured from settles one that was lost (spans.ts).
  const found = "measuredFrom" in patch ? { lost: undefined } : {};
  return withEntries(items, parts.holder, (list) => list.map((e) => (e.id === parts.id ? clean({ ...e, ...patch, ...values(e), ...found }) : e)));
}

// Where an entry is, set anew (owner, 15 Dec: re-anchored, keeping it where it is): what it's measured from,
// towards, and by; any each-way values kept. Settles one that was lost.
export function placeAlongAnew(items: Item[], key: string, placed: { measuredFrom: string; towards?: string; fields: LinkValue[] }): Item[] {
  const parts = alongParts(key);
  if (!parts) return items;
  return withEntries(items, parts.holder, (list) =>
    list.map((e) => (e.id === parts.id ? clean({ ...e, measuredFrom: placed.measuredFrom, towards: placed.towards, fraction: undefined, lost: undefined, fields: [...(e.fields ?? []).filter((f) => f.direction), ...placed.fields] }) : e)),
  );
}

// Sets one of an entry's position values ("distance", "10"); blank removes it.
export function setAlongValue(items: Item[], key: string, field: string, value: string): Item[] {
  const parts = alongParts(key);
  if (!parts) return items;
  return withEntries(items, parts.holder, (list) =>
    list.map((e) => {
      if (e.id !== parts.id) return e;
      const kept: LinkValue[] = (e.fields ?? []).filter((f) => f.field !== field || f.direction);
      return clean({ ...e, fields: value.trim() ? [...kept, { field, value: value.trim() }] : kept });
    }),
  );
}

// Removes an entry; anything measured from it is measured from its holder's start instead.
export function removeAlong(items: Item[], key: string): Item[] {
  const parts = alongParts(key);
  if (!parts) return items;
  const out = withEntries(items, parts.holder, (list) => list.filter((e) => e.id !== parts.id));
  return withEntries(out, parts.holder, (list) => list.map((e) => (e.measuredFrom === key || e.towards === key ? clean({ ...e, measuredFrom: e.measuredFrom === key ? undefined : e.measuredFrom, towards: e.towards === key ? undefined : e.towards }) : e)));
}

function clean(e: AlongEntry): AlongEntry {
  const out = { ...e } as Record<string, unknown>;
  for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === "" || (Array.isArray(out[k]) && !(out[k] as unknown[]).length)) delete out[k];
  return out as AlongEntry;
}
