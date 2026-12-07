// What sits along a connector without being an item (owner, 7 Dec: "we have a connection, we have
// sits on … qualitative, potentially give a distance, until they were nominated as an item").
//
// An entry is kept on what it sits along: a connection (a link of a network type), a road (its item),
// or a stretch (on the link its item stands for, so the link and its item show the same entries). Its
// position is a sitting link's (positions.ts), so positions.ts reads each entry as a stand-in sitting
// link whose `from` is the entry's own key, `along:<holder>:<id>`. Nothing derived is stored.
// Build log "7 Dec 2026: World — sits on, along a connector".

import type { AlongEntry, Item, Link, LinkValue, Thing } from "../items/items";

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
  const stood = items.find((i): i is Link => i.kind === "link" && i.asThing === key);
  return stood ? stood.key : key;
}

function holderOf(items: Item[], key: string): Link | Thing | undefined {
  return items.find((i): i is Link | Thing => (i.kind === "link" || i.kind === "thing") && i.key === key);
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

// What an entry is called: its description.
export function alongName(items: Item[], key: string): string {
  return alongEntryOf(items, key)?.text || "(something along it)";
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
export function addAlong(items: Item[], key: string, entry: Omit<AlongEntry, "id">): { items: Item[]; key: string } {
  const holder = alongHolder(items, key);
  const taken = new Set(alongOf(items, key).map((e) => e.id));
  let n = taken.size + 1;
  while (taken.has(String(n))) n++;
  const id = String(n);
  return { items: withEntries(items, holder, (list) => [...list, clean({ ...entry, id })]), key: alongKey(holder, id) };
}

// Changes an entry: its description or position (fields with setAlongValue).
export function changeAlong(items: Item[], key: string, patch: Partial<Omit<AlongEntry, "id" | "fields">>): Item[] {
  const parts = alongParts(key);
  if (!parts) return items;
  return withEntries(items, parts.holder, (list) => list.map((e) => (e.id === parts.id ? clean({ ...e, ...patch }) : e)));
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
