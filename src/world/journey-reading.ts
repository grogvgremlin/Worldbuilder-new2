// Reading a journey at a time (spec/research/propagation-first-principles.md §4: "worked out, never
// stored"): where the traveller is, and a time in words. Moved out of journeys.ts (clean-up, 12 Dec),
// word for word.


import type { Item } from "../items/items";
import { plain } from "./formula";
import type { JourneyResult, Leg } from "./journeys";
import { routeName } from "./routes";

// --- Reading it at a time ------------------------------------------------------------------------------

export type Position = {
  text: string; // "5 from Hof towards Streissen"
  leg?: number; // the stretch he's on
  share?: number; // how much of it is done
  at?: string; // the place he's at, when at one
  state: "before" | "waiting" | "on the way" | "arrived" | "unknown";
};

// Where he is at t (§4: "worked out, never stored"). Read at whole units when the model says so.
export function positionAt(items: Item[], result: JourneyResult, time: number): Position {
  const t = result.whole ? Math.floor(time + 1e-9) : time;
  const first = result.arrivals[0]?.place;
  if (!first) return { text: "No route yet.", state: "unknown" };
  if (result.legs.length === 0) return { text: `At ${routeName(items, first)}.`, at: first, state: "before" };
  for (const leg of result.legs) {
    if (leg.start === undefined || leg.end === undefined) return { text: `Not known after ${routeName(items, leg.from)}.`, leg: leg.index, state: "unknown" };
    if (t <= leg.start) return { text: `At ${routeName(items, leg.from)}${leg.index === 0 && t <= 0 ? ", setting off" : ", waiting"}.`, at: leg.from, state: leg.index === 0 && t <= 0 ? "before" : "waiting" };
    if (t < leg.end) {
      const share = leg.progressAt!(t);
      // Crossing a place with a size (owner, 13 Dec): across it, edge to edge.
      if (leg.crossing) return { text: `Crossing ${routeName(items, leg.crossing)}: ${along(leg, share).toLowerCase()} across.`, leg: leg.index, share, state: "on the way" };
      return { text: `${along(leg, share)} from ${routeName(items, leg.from)} towards ${routeName(items, leg.to)}.`, leg: leg.index, share, state: "on the way" };
    }
  }
  const last = result.legs[result.legs.length - 1];
  return { text: `At ${routeName(items, last.to)}: arrived ${timeWords(result, result.end!)}.`, at: last.to, state: "arrived" };
}

// How far along a stretch, in its length where known, else as a share.
function along(leg: Leg, share: number): string {
  if (leg.length !== undefined) return plain(leg.length * share);
  return share === 0.5 ? "Halfway" : `${Math.round(share * 100)}% of the way`;
}

// A time read out: "at time 1.5"; with whole units, the unit it falls in ("during time unit 2").
// Time is a plain count of units of time from setting off (owner, 11 Dec: "call 'day' 'unit time' …
// time as a feature of the world is something I'd want to address separately").
export function timeWords(result: JourneyResult, time: number): string {
  if (!result.whole) return `at time ${plain(time)}`;
  const whole = Math.ceil(time - 1e-9);
  return Math.abs(whole - time) < 1e-9 ? `at time ${whole}` : `during time unit ${whole}`;
}
