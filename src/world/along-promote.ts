// Something along a connector made an item (owner, 7 Dec: "until they were nominated as an item … If
// promoted to an item, the default would be a stub for the first and 'place' for the second").
//
// A description becomes a stub: an item of that name with no item template yet, flagged (information)
// until it has one. A feature becomes a place: an item of the world's Place template (a stub if the
// world has none) with the feature on and its values. Either way it then sits on what the entry sat
// along, by a sitting link (positions.ts) at the same position, and the entry goes. A single connection
// is sat on through its world item, made with its usual template (asThingKinds) if it isn't one yet.
// Build log "7 Dec 2026: World — sits on, along a connector".

import type { Item, Link, Thing } from "../items/items";
import { alongEntryOf, alongParts, endOf, isRange } from "./along";
import { activateFeature, setFeatureName, setFeatureValue } from "./features";
import { asThingKinds, changeLink, join, makeLinkAThing, setLinkValue } from "./links";
import { readsFrom } from "./positions";
import { newThing, thingKindsIn } from "./world";
import { linkOf } from "./lookups";

// The world's Place template, by name.
export function placeKindOf(items: Item[], world: string): string | undefined {
  return thingKindsIn(items, world).find((k) => k.name.trim().toLowerCase() === "place")?.key;
}

// What an entry would sit on as an item: a road's item, a stretch's item, or a single connection's item
// (undefined when the connection isn't an item yet).
export function promotedWhole(items: Item[], entryKey: string): { holder: string; whole?: string; link?: Link } {
  const holder = alongParts(entryKey)?.holder ?? "";
  const link = linkOf(items, holder);
  return link ? { holder, whole: link.asThing, link } : { holder, whole: holder };
}

export function promoteAlong(items: Item[], world: string, entryKey: string, linkKind: string): { items: Item[]; thing?: string; problem?: string } {
  const entry = alongEntryOf(items, entryKey);
  if (!entry) return { items, problem: "it isn't there" };
  let out = items;
  let { whole, link } = promotedWhole(out, entryKey);
  if (!whole && link) {
    const made = makeLinkAThing(out, world, link.key, asThingKinds(out, link.key));
    if (made.problem || !made.thing) return { items, problem: `${made.problem ?? "it can't be sat on"}: make the connection a world item first (As a world item)` };
    out = made.items;
    whole = made.thing;
  }
  const feature = entry.feature ? out.find((i) => i.kind === "feature" && i.key === entry.feature) : undefined;
  const name = entry.text || feature?.name || "Something along it";
  const place = feature ? placeKindOf(out, world) : undefined;
  const thing: Thing = newThing(out, world, name, place ? [place] : []);
  out = [...out, thing];
  if (entry.feature) {
    const on = activateFeature(out, thing.key, entry.feature);
    if (on.refused.length) return { items, problem: on.refused.map((m) => m.why).join("; ") };
    out = on.items;
    for (const v of entry.values ?? []) out = setFeatureValue(out, thing.key, entry.feature, v.field, v.value);
    if (entry.text) out = setFeatureName(out, thing.key, entry.feature, entry.text); // Fergie's, as named along it
  }
  const sat = join(out, world, thing.key, linkKind, whole!);
  const sitting = linkOf(sat.items, sat.link);
  if (!sat.link || !sitting || sitting.from !== thing.key) return { items, problem: sat.problem ?? "that link kind doesn't run from it to what it sits on" };
  const from = renamed(entry.measuredFrom, entryKey, thing.key) ?? readsFrom(sat.items, world, whole!);
  out = changeLink(sat.items, sat.link, { measuredFrom: from, towards: entry.towards, fraction: entry.fraction || undefined });
  // Beside it stays beside it (owner, 13 Dec).
  if (entry.beside) out = out.map((i) => (i.key === sat.link && i.kind === "link" ? { ...i, beside: true } : i));
  // A range stays one (owner, 13 Dec: "size on an item … roll with your suggestion when it comes to the
  // marsh"): its sitting link takes the entry's end, from or towards itself as the new item.
  if (isRange(out, entry)) {
    const end = endOf(entry, entry.measuredFrom);
    const rangeEnd = Object.fromEntries(Object.entries({ ...end, from: renamed(end.from, entryKey, thing.key), towards: renamed(end.towards, entryKey, thing.key) }).filter(([, v]) => v !== undefined));
    out = out.map((i) => (i.key === sat.link && i.kind === "link" ? { ...i, range: true, ...(Object.keys(rangeEnd).length ? { rangeEnd } : {}) } : i));
  }
  for (const f of entry.fields ?? []) if (!f.direction) out = setLinkValue(out, sat.link, f.field, f.value);
  return { items: withoutEntry(out, entryKey, thing.key), thing: thing.key };
}

function renamed(key: string | undefined, from: string, to: string): string | undefined {
  return key === from ? to : key;
}

// The entry gone; whatever was measured from or towards it (or ran to it), from or towards the new item instead.
function withoutEntry(items: Item[], entryKey: string, thing: string): Item[] {
  const parts = alongParts(entryKey)!;
  return items.map((i) => {
    if (i.kind === "link" && (i.measuredFrom === entryKey || i.towards === entryKey || i.rangeEnd?.from === entryKey || i.rangeEnd?.towards === entryKey)) {
      const next = { ...i, measuredFrom: renamed(i.measuredFrom, entryKey, thing), towards: renamed(i.towards, entryKey, thing) };
      if (i.rangeEnd) next.rangeEnd = { ...i.rangeEnd, from: renamed(i.rangeEnd.from, entryKey, thing), towards: renamed(i.rangeEnd.towards, entryKey, thing) };
      return Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as typeof i;
    }
    if ((i.kind !== "link" && i.kind !== "thing") || !i.along?.length) return i;
    const along = i.along
      .filter((e) => !(i.key === parts.holder && e.id === parts.id))
      .map((e) => ({ ...e, measuredFrom: renamed(e.measuredFrom, entryKey, thing), towards: renamed(e.towards, entryKey, thing), to: renamed(e.to, entryKey, thing), ...(e.end ? { end: { ...e.end, from: renamed(e.end.from, entryKey, thing), towards: renamed(e.end.towards, entryKey, thing) } } : {}) })) // a range from or to it follows it (13 Dec)
      .map((e) => Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined)) as typeof e);
    const next = { ...i, along } as typeof i;
    if (!along.length) delete (next as { along?: unknown }).along;
    return next;
  });
}
