// Ranges along a connection or road (owner, 13 Dec: "it can measure to a sat on or a distance point";
// "we have 2x2 cases - feature/not feature x range/no range"). Where a range runs is worked out in
// positions.ts (SpanEnd, spanOnStretch). Here, before an anchor is taken away: an end placed from or
// towards it keeps where it is now (flagged until re-anchored), and a start measured from or towards it is
// measured from where the whole reads instead, at the same place ("keeps its last position"). Build log
// "13 Dec: things along a connection: points and ranges, one idea".

import type { AlongEnd, AlongEntry, Item, LinkValue } from "../items/items";
import { alongEntryOf, alongHolder, alongKey, alongName, endOf, isAlongKey, isRange } from "./along";
import { measuresAlong, readsFrom, sittingLinks, type Measure } from "./positions";
import { itemName } from "./lookups";

const round = (n: number) => String(Math.round(n * 1000) / 1000);

// Where an entry's end is now, along the whole from where it reads, per field that places it.
export function endNow(items: Item[], world: string, whole: string, entry: AlongEntry): LinkValue[] {
  return endAt(items, world, whole, alongKey(alongHolder(items, whole), entry.id));
}

// Where a range's end is now, by its key (an entry's along key, or an item's sitting link).
function endAt(items: Item[], world: string, whole: string, key: string): LinkValue[] {
  return measuresAlong(items, world, whole).flatMap((m) => {
    const at = m.spans.find((s) => s.key === key)?.at;
    return at === undefined ? [] : [{ field: m.field, value: round(at) }];
  });
}

// Where an entry's start is now, the same way.
function startNow(items: Item[], world: string, whole: string, entry: AlongEntry): LinkValue[] {
  const key = alongKey(alongHolder(items, whole), entry.id);
  return measuresAlong(items, world, whole).flatMap((m) => {
    const at = m.sitting.find((s) => s.link.key === key)?.at;
    return at === undefined ? [] : [{ field: m.field, value: round(at) }];
  });
}

// --- When an anchor goes (owner, 15 Dec) ------------------------------------------------------------------
// "the top options [are] the other things that the now loose item was indirectly anchored to so it doesn't
// change position. It can then be tweaked or changed to anchor to something not on the list manually."
//   - first, the nearest thing left in its own chain (the ford was measured from the Bell, the Bell from
//     Kleindorf: now from Kleindorf, the distances added up), the rest of the chain offered beneath;
//   - nothing left in the chain: from the nearer end of the whole, in miles, or a share of the whole if it
//     was a share ("15% from x where x is no longer there would be 35/65 from one end");
//   - neither (lengths not known): "3 miles past where the ford was (35% along)", flagged yellow until an
//     anchor is chosen; never offered as a choice.

type Placed = { measuredFrom: string; towards?: string; fields: LinkValue[]; fraction?: boolean };

// What a point on the whole is anchored to: an entry's or a sitting item's own anchor; a node, nothing.
function anchorOf(items: Item[], world: string, whole: string, key: string): string | undefined {
  if (isAlongKey(key)) return alongEntryOf(items, key)?.measuredFrom;
  return sittingLinks(items, world, whole).find((l) => l.from === key)?.measuredFrom;
}

// The anchors above one, nearest first (its anchor's anchor, and so on), never `self`.
export function chainAbove(items: Item[], world: string, whole: string, key: string, self?: string): string[] {
  const out: string[] = [];
  let at = anchorOf(items, world, whole, key);
  while (at && at !== self && !out.includes(at) && at !== key && out.length < 20) {
    out.push(at);
    at = anchorOf(items, world, whole, at);
  }
  return out;
}

// Where a point is along the whole by a field: a node's place, or where something sitting on it is.
function positionIn(m: Measure, key: string): number | undefined {
  if (m.points.has(key)) return m.points.get(key);
  return m.sitting.find((s) => s.link.from === key || s.link.key === key)?.at;
}

// `at` along the whole, measured from `from` instead (keeping it where it is), per field.
function measuredFrom(ms: Measure[], from: string, at: Map<string, number>): Placed | undefined {
  const fields: LinkValue[] = [];
  let towards: string | undefined;
  for (const m of ms) {
    const here = at.get(m.field);
    const base = positionIn(m, from);
    if (here === undefined || base === undefined) continue;
    const ends = [...m.points.keys()];
    const [first, last] = [ends[0], ends[ends.length - 1]];
    const d = here - base;
    towards ??= d >= 0 ? (from === last ? undefined : last) : from === first ? undefined : first;
    fields.push({ field: m.field, value: round(Math.abs(d)) });
  }
  if (!fields.length) return undefined;
  return { measuredFrom: from, ...(towards ? { towards } : {}), fields };
}

// From the nearer end of the whole: a share of it if it was one, else a distance.
function fromNearerEnd(ms: Measure[], at: Map<string, number>, share: boolean): Placed | undefined {
  const m = ms.find((x) => at.has(x.field));
  if (!m) return undefined;
  const ends = [...m.points.keys()];
  const [first, last] = [ends[0], ends[ends.length - 1]];
  const [a, b] = [m.points.get(first), m.points.get(last)];
  const here = at.get(m.field)!;
  if (a === undefined || b === undefined || b === a) return undefined;
  const nearFirst = Math.abs(here - a) <= Math.abs(b - here);
  if (share) {
    const s = Math.abs(here - (nearFirst ? a : b)) / Math.abs(b - a);
    return { measuredFrom: nearFirst ? first : last, towards: nearFirst ? last : first, fields: [{ field: m.field, value: `${round(s * 100)}%` }] };
  }
  return measuredFrom(ms, nearFirst ? first : last, at);
}

// Whether a stored position was a share of the way.
function wasShare(fields: LinkValue[] | undefined, fraction?: boolean): boolean {
  return !!fraction || (fields ?? []).some((f) => /%|\//.test(f.value));
}

// Where something placed from `anchor` goes when the anchor is taken away; `at` where it is now, per field.
// Undefined when it can't be re-expressed (then it's lost: see `lostWords`).
function reanchored(items: Item[], world: string, whole: string, ms: Measure[], self: string, anchor: string, at: Map<string, number>, share: boolean): Placed | undefined {
  for (const k of chainAbove(items, world, whole, anchor, self)) {
    const placed = measuredFrom(ms, k, at);
    if (placed) return placed;
  }
  return fromNearerEnd(ms, at, share);
}

// "3 past where the Bell was (35% along)": a position with nothing left to anchor it by.
function lostWords(items: Item[], ms: Measure[], anchor: string, fields: LinkValue[] | undefined): string {
  const name = alongName(items, anchor) || itemName(items, anchor);
  const how = (fields ?? []).filter((f) => !f.direction && f.value.trim()).map((f) => `${f.field} ${f.value}`).join(", ") || "at";
  const m = ms[0];
  const was = m ? positionIn(m, anchor) : undefined;
  const ends = m ? [...m.points.values()] : [];
  const [a, b] = [ends[0], ends[ends.length - 1]];
  const along = was !== undefined && a !== undefined && b !== undefined && b !== a ? ` (${Math.round(((was - a) / (b - a)) * 100)}% along)` : "";
  return `${how === "at" ? "at" : `${how} past`} where ${name} was${along}`;
}

// Where something is now along the whole, per field: its sitting link's key.
function startAt(ms: Measure[], key: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of ms) {
    const v = m.sitting.find((s) => s.link.key === key)?.at;
    if (v !== undefined) out.set(m.field, v);
  }
  return out;
}
function endPlace(ms: Measure[], key: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of ms) {
    const v = m.spans.find((s) => s.key === key)?.at;
    if (v !== undefined) out.set(m.field, v);
  }
  return out;
}

// Before `anchor` is taken away: what's placed from or towards it, along any connection or road, is
// re-anchored where it is (above); a range's end the same way, else kept where it was, flagged.
export function keepSpansAt(items: Item[], anchor: string): Item[] {
  let changed = false;
  const measured = new Map<string, Measure[]>();
  const msOf = (world: string, whole: string) => measured.get(whole) ?? measured.set(whole, measuresAlong(items, world, whole)).get(whole)!;
  const out = items.map((i) => {
    // An item sitting along: its start, and as a range (the marsh as an item) its end, the same way.
    if (i.kind === "link" && i.measuredFrom !== undefined) {
      let next = i;
      const ms = msOf(i.world, i.to);
      if (i.range && (i.rangeEnd?.from === anchor || i.rangeEnd?.towards === anchor)) {
        const end = i.rangeEnd ?? {};
        const placed = reanchored(items, i.world, i.to, ms, i.from, anchor, endPlace(ms, i.key), wasShare(end.fields, end.fraction));
        const kept = endAt(items, i.world, i.to, i.key);
        next = { ...next, rangeEnd: placed ? tidyEnd({ from: placed.measuredFrom, towards: placed.towards, fields: placed.fields }) : { ...end, ...(kept.length ? { kept } : {}) } };
      }
      if (i.measuredFrom === anchor || i.towards === anchor) {
        const placed = reanchored(items, i.world, i.to, ms, i.from, anchor, startAt(ms, i.key), wasShare(i.fields, i.fraction));
        if (placed) {
          next = { ...next, measuredFrom: placed.measuredFrom, fields: [...(i.fields ?? []).filter((f) => f.direction), ...placed.fields] };
          if (placed.towards) next.towards = placed.towards;
          else delete next.towards;
          delete next.fraction;
        }
      }
      if (next !== i) changed = true;
      return next;
    }
    if ((i.kind !== "link" && i.kind !== "thing") || !i.along?.length) return i;
    const whole = i.kind === "link" ? (i.asThing ?? i.key) : i.key;
    const holder = alongHolder(items, whole);
    let touched = false;
    const along = i.along.map((e) => {
      let next = e;
      const key = alongKey(holder, e.id);
      const ms = msOf(i.world, whole);
      if (isRange(items, e)) {
        const end = endOf(e, e.measuredFrom);
        if (end.from === anchor || end.towards === anchor) {
          const placed = reanchored(items, i.world, whole, ms, key, anchor, endPlace(ms, key), wasShare(end.fields, end.fraction));
          const kept = endNow(items, i.world, whole, e);
          next = { ...next, end: placed ? tidyEnd({ from: placed.measuredFrom, towards: placed.towards, fields: placed.fields }) : { ...end, ...(kept.length ? { kept } : {}) } };
          delete next.to;
          delete next.toFields;
        }
      }
      if (e.measuredFrom === anchor || e.towards === anchor) {
        const placed = reanchored(items, i.world, whole, ms, key, anchor, startAt(ms, key), wasShare(e.fields, e.fraction));
        if (placed) {
          next = { ...next, measuredFrom: placed.measuredFrom, fields: [...(e.fields ?? []).filter((f) => f.direction), ...placed.fields] };
          if (placed.towards) next.towards = placed.towards;
          else delete next.towards;
          delete next.fraction;
          delete next.lost;
        } else {
          // Nothing to anchor it by: kept as it was, measured from where the whole reads, flagged.
          next = { ...next, lost: lostWords(items, ms, anchor, e.fields), measuredFrom: readsFrom(items, i.world, whole) };
          delete next.towards;
        }
      }
      if (next !== e) touched = true;
      return next;
    });
    if (!touched) return i;
    changed = true;
    return { ...i, along } as typeof i;
  });
  return changed ? out : items;
}

// An end with its empty parts dropped.
function tidyEnd(end: AlongEnd): AlongEnd {
  return Object.fromEntries(Object.entries(end).filter(([, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && !v.length))) as AlongEnd;
}

// The choices that keep an entry where it is, measured from another point (owner, 15 Dec: "the top
// options"): the anchors above its own, nearest first, each with what it'd be measured as.
export function keepPlaceChoices(items: Item[], world: string, whole: string, key: string): { from: string; placed: Placed }[] {
  const entry = alongEntryOf(items, key);
  if (!entry?.measuredFrom) return [];
  const ms = measuresAlong(items, world, whole);
  const at = startAt(ms, key);
  return [entry.measuredFrom, ...chainAbove(items, world, whole, entry.measuredFrom, key)].slice(1).flatMap((from) => {
    const placed = measuredFrom(ms, from, at);
    return placed ? [{ from, placed }] : [];
  });
}

// An item sitting along, as a point or a range (owner, 13 Dec: the marsh as an item): `range` false makes
// it a point again and forgets its end; `end` replaces where it ends (empty parts dropped).
export function setLinkRange(items: Item[], linkKey: string, range: boolean, end?: AlongEnd): Item[] {
  return items.map((i) => {
    if (i.kind !== "link" || i.key !== linkKey) return i;
    const next = { ...i };
    delete next.range;
    delete next.rangeEnd;
    if (!range) return next;
    next.range = true;
    const tidy = Object.fromEntries(Object.entries(end ?? i.rangeEnd ?? {}).filter(([, v]) => v !== undefined && v !== "" && v !== false && !(Array.isArray(v) && !v.length))) as AlongEnd;
    if (Object.keys(tidy).length) next.rangeEnd = tidy;
    return next;
  });
}
