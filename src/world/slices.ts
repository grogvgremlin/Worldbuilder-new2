// Slices: how finely a stretch of a journey is worked out (by time or by distance, and how big), and where
// that was set: the event, the model, the world's settings (owner, 12 Dec), else 1/256 of a unit of time.
// Moved out of journeys.ts (clean-up, 12 Dec), word for word.


import type { Journey, Model } from "../items/items";
import type { WorldSettings } from "./world-settings";

// How finely a stretch is worked out: slices of `size` of time or of distance, and where that was set.
// `limit`: how long a stretch may take before it's given up on (the world's settings).
export type Slicing = { by: "time" | "distance"; size: number; from: "event" | "model" | "world" | "default"; limit?: number };
export const DEFAULT_SLICE = 1 / 256;

// "1/256", "0.5", "2": a slice's size; undefined if it isn't one.
export function readSlice(text: string | undefined): number | undefined {
  const t = text?.trim();
  if (!t) return undefined;
  const m = t.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  const n = m ? Number(m[1]) / Number(m[2]) : Number(t);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

// The event's slicing if it sets one, else the model's, else the world's (World → Settings: owner, 12 Dec,
// "Anything that could go to world building to core settings should move into there (eg the default
// 1/256)"), else 1/256 of a unit of time.
export function slicingFor(journey: Pick<Journey, "slice" | "sliceBy">, model: Pick<Model, "slice" | "sliceBy"> | undefined, world?: Pick<WorldSettings, "slice" | "sliceBy" | "giveUp">): Slicing {
  const fallback = readSlice(world?.slice) ?? DEFAULT_SLICE;
  const limit = Number(world?.giveUp) > 0 ? Number(world!.giveUp) : undefined;
  const out = (s: Slicing): Slicing => (limit ? { ...s, limit } : s);
  if (journey.slice || journey.sliceBy) return out({ by: journey.sliceBy ?? "time", size: readSlice(journey.slice) ?? fallback, from: "event" });
  if (model?.slice || model?.sliceBy) return out({ by: model.sliceBy ?? "time", size: readSlice(model.slice) ?? fallback, from: "model" });
  if (world) return out({ by: world.sliceBy ?? "time", size: fallback, from: "world" });
  return { by: "time", size: DEFAULT_SLICE, from: "default" };
}

// A slice in words: "1/256 of a unit of time", "0.5 of distance".
export function sliceWords(s: Slicing): string {
  const size = s.size === DEFAULT_SLICE ? "1/256" : plainNumber(s.size);
  return s.by === "time" ? `${size} of a unit of time` : `${size} of distance`;
}
function plainNumber(n: number): string {
  return String(Math.round(n * 1e6) / 1e6);
}
