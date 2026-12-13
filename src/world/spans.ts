// Spans along a connector or road (owner, 13 Dec: "it can measure to a sat on or a distance point";
// "adding something at 35% on a 33% paved road shouldn't assume the past value is wrong"). A span is an
// entry along it with an end: `to`, something on the road it follows, or `toFields`, a distance measured as
// its start is. Where it runs is worked out in positions.ts (SpanEnd, spanOnStretch); here, keeping where
// an end was, so a span whose end is taken away stays where it last was (flagged). Build log "13 Dec:
// modifiers at every level, variables on features, persistence, spans".

import type { AlongEntry, Item, LinkValue } from "../items/items";
import { alongHolder, alongKey } from "./along";
import { measuresAlong } from "./positions";

// Where an entry's end is now, as distances measured as its start is (from its measuredFrom, towards
// its towards), per field that places both; empty when none does.
export function endAsDistances(items: Item[], world: string, whole: string, entry: AlongEntry): LinkValue[] {
  const key = alongKey(alongHolder(items, whole), entry.id);
  const out: LinkValue[] = [];
  for (const m of measuresAlong(items, world, whole)) {
    const start = m.sitting.find((s) => s.link.key === key);
    const end = m.spans.find((s) => s.key === key);
    if (!start || end?.at === undefined) continue;
    const ref = start.link.measuredFrom ?? "";
    const at = (k: string | undefined) => (k === undefined ? undefined : m.points.has(k) ? m.points.get(k) : m.sitting.find((s) => s.place === k && s.link.to === start.link.to)?.at);
    const base = at(ref);
    if (base === undefined) continue;
    const target = start.toward && start.toward !== ref ? at(start.toward) : undefined;
    const ahead = target === undefined ? (start.at !== undefined && start.value ? start.at >= base : true) : target >= base;
    const d = ahead ? end.at - base : base - end.at;
    out.push({ field: m.field, value: String(Math.round(d * 1000) / 1000) });
  }
  return out;
}

// Before something is taken away: every span that runs to it keeps where its end is now.
export function keepSpansAt(items: Item[], anchor: string): Item[] {
  let changed = false;
  const out = items.map((i) => {
    if ((i.kind !== "link" && i.kind !== "thing") || !i.along?.some((e) => e.to === anchor)) return i;
    const whole = i.kind === "link" ? (i.asThing ?? i.key) : i.key;
    const along = i.along.map((e) => {
      if (e.to !== anchor) return e;
      const kept = endAsDistances(items, i.world, whole, e);
      if (!kept.length) return e;
      changed = true;
      return { ...e, toFields: kept };
    });
    return { ...i, along } as typeof i;
  });
  return changed ? out : items;
}
