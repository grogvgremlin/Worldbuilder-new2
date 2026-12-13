// Ranges along a connection or road (owner, 13 Dec: "it can measure to a sat on or a distance point";
// "we have 2x2 cases - feature/not feature x range/no range"). Where a range runs is worked out in
// positions.ts (SpanEnd, spanOnStretch). Here, before an anchor is taken away: an end placed from or
// towards it keeps where it is now (flagged until re-anchored), and a start measured from or towards it is
// measured from where the whole reads instead, at the same place ("keeps its last position"). Build log
// "13 Dec: things along a connection: points and ranges, one idea".

import type { AlongEntry, Item, LinkValue } from "../items/items";
import { alongHolder, alongKey, endOf, isRange } from "./along";
import { measuresAlong, readsFrom } from "./positions";

const round = (n: number) => String(Math.round(n * 1000) / 1000);

// Where an entry's end is now, along the whole from where it reads, per field that places it.
export function endNow(items: Item[], world: string, whole: string, entry: AlongEntry): LinkValue[] {
  const key = alongKey(alongHolder(items, whole), entry.id);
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

// Before `anchor` is taken away: what's placed from or towards it, along any connection or road, stays put.
export function keepSpansAt(items: Item[], anchor: string): Item[] {
  let changed = false;
  const out = items.map((i) => {
    if ((i.kind !== "link" && i.kind !== "thing") || !i.along?.length) return i;
    const whole = i.kind === "link" ? (i.asThing ?? i.key) : i.key;
    let touched = false;
    const along = i.along.map((e) => {
      let next = e;
      if (isRange(items, e)) {
        const end = endOf(e, e.measuredFrom);
        if (end.from === anchor || end.towards === anchor) {
          const kept = endNow(items, i.world, whole, e);
          next = { ...next, end: { ...end, ...(kept.length ? { kept } : {}) } };
          delete next.to;
          delete next.toFields;
        }
      }
      if (e.measuredFrom === anchor || e.towards === anchor) {
        const now = startNow(items, i.world, whole, e);
        const reads = readsFrom(items, i.world, whole);
        if (now.length && reads && reads !== anchor) {
          next = { ...next, measuredFrom: reads, fields: [...(e.fields ?? []).filter((f) => f.direction), ...now] };
          delete next.towards;
          delete next.fraction;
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
