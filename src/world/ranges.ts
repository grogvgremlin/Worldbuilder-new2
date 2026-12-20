// Ranges on the traveller's values (owner, 20 Dec: "speed can be 3-5"; "A, but fastest and slowest
// resolvable for comparison"; "don't think we can limit it to "speed" though"). Any of the traveller's own
// values written as a range ("3-5", "3–5", "3 to 5", "3..5") is read at a pace between its two ends, chosen
// leg by leg by a rule: as fast as it can (the default), or no faster than it needs. A first step towards
// optimising within a known path (owner: "get somewhere without hitting a limit on some input, or having a
// certain amount of an input left over at the end").

import type { Item, Journey } from "../items/items";
import { holderOf } from "./generic-items";
import { templatesAbove, valueByName } from "./template-values";

export type Range = [number, number];
export type RangeRule = "fastest" | "needed";

const NUM = "(-?\\d+(?:\\.\\d+)?)";
const RANGE = new RegExp(`^\\s*${NUM}\\s*(?:-|–|—|\\.\\.|to)\\s*${NUM}(?:\\s+[^\\d\\s-].*)?\\s*$`, "i");

// A value's range, low end first ("5-3" is 3 to 5); undefined when it isn't one.
export function rangeIn(value: string | undefined): Range | undefined {
  const m = value?.match(RANGE);
  if (!m) return undefined;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a <= b ? [a, b] : [b, a];
}

// A range read at a pace: 0 its low end, 1 its high end.
export function atPace(range: Range, pace: number): number {
  return range[0] + Math.min(1, Math.max(0, pace)) * (range[1] - range[0]);
}

// The pace a journey is read at (a copy made for one leg, withPace); none set reads the high end.
const paces = new WeakMap<Journey, number>();
export function paceOf(journey: Journey): number | undefined {
  return paces.get(journey);
}

// A copy of the journey read at this pace. `copied` lets the caller carry over what it keeps per journey.
export function withPace(journey: Journey, pace: number | undefined, copied?: (from: Journey, to: Journey) => void): Journey {
  if (pace === undefined) return journey;
  const out = { ...journey };
  paces.set(out, pace);
  copied?.(journey, out);
  return out;
}

// The traveller's value of a field, as a range, if it is one.
export function travellerRange(items: Item[], key: string | undefined, field: string): Range | undefined {
  const thing = holderOf(items, key);
  return thing ? rangeIn(valueByName(items, thing, field)) : undefined;
}

// The traveller's fields written as a range: name, range.
export function travellerRanges(items: Item[], key: string | undefined): { field: string; range: Range }[] {
  const thing = holderOf(items, key);
  if (!thing) return [];
  const names = new Map<string, string>();
  for (const f of thing.fields) names.set(f.field.trim().toLowerCase(), f.field);
  for (const k of templatesAbove(items, thing)) for (const f of k.fields) if (!names.has(f.name.trim().toLowerCase())) names.set(f.name.trim().toLowerCase(), f.name);
  const out: { field: string; range: Range }[] = [];
  for (const field of names.values()) {
    const range = rangeIn(valueByName(items, thing, field));
    if (range) out.push({ field, range });
  }
  return out;
}

export function hasRanges(items: Item[], key: string | undefined): boolean {
  return travellerRanges(items, key).length > 0;
}

// Whether any value set on the journey is a range (owner, 20 Dec: "B"): the trip's, a network type's, a
// leg's, a span's, a stop's or an item type's.
export function journeyHasRanges(journey: Journey): boolean {
  const lists = [journey.values, ...(journey.networks ?? []).map((n) => n.values), ...(journey.stretches ?? []).map((x) => x.values), ...(journey.spans ?? []).map((x) => x.values), ...(journey.stops ?? []).map((x) => x.values), ...(journey.kinds ?? []).map((x) => x.values)];
  return lists.some((l) => (l ?? []).some((v) => rangeIn(v.value)));
}
