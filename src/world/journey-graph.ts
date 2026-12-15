// The graph on "How it adds up" (owner, 12 Dec: "can you add a graph tab showing each (toggleable)
// model/input"): every name the stretches' formulas read, what each worked out, how far along, and the
// values carried, each against time since setting off. One line per name, in pieces (one per stretch;
// a wait at a place is a gap). Read from the same rows as the breakdown table (legBreakdown, each slice).
import { isRunningKey } from "./modifiers";
import { legBreakdown, type JourneyResult } from "./journeys";
import { outputOf } from "./journey-models";

type GraphPoint = { t: number; v: number };
export type GraphSeries = {
  key: string; // "in:weariness", "out:speed", "carried:weariness", "along"
  label: string;
  what: "input" | "result" | "carried" | "along";
  pieces: GraphPoint[][]; // one per stretch
};

export function journeyGraph(result: JourneyResult): GraphSeries[] {
  const byKey = new Map<string, GraphSeries>();
  const piece = (key: string, label: string, what: GraphSeries["what"], leg: number): GraphPoint[] => {
    let s = byKey.get(key);
    if (!s) byKey.set(key, (s = { key, label, what, pieces: [] }));
    while (s.pieces.length <= leg) s.pieces.push([]);
    return s.pieces[leg];
  };
  result.legs.forEach((leg, n) => {
    const out = leg.model ? outputOf(leg.model) || "speed" : "speed";
    for (const r of legBreakdown(leg, "slice")) {
      for (const [name, v] of Object.entries(r.env ?? {})) {
        if (name === "t" || name === "length" || !Number.isFinite(v)) continue;
        piece(`in:${name}`, name, "input", n).push({ t: r.t, v });
      }
      if (r.speed !== undefined) piece(`out:${out}`, `= ${out}`, "result", n).push({ t: r.t, v: r.speed });
      if (r.along !== undefined) piece("along", "along", "along", n).push({ t: r.t, v: r.along });
      // Running totals are kept by their model's place in the set-up: drawn by name, unless read by name already.
      for (const [key, v] of Object.entries(r.carried ?? {})) {
        const name = result.carried?.plan.find((p) => p.key === key)?.name ?? key;
        if (!Number.isFinite(v) || name in (r.env ?? {}) || isRunningKey(key)) continue; // not what persists from changes
        piece(`carried:${key}`, `${name} (carried)`, "carried", n).push({ t: r.t, v });
      }
    }
  });
  const order = { result: 0, input: 1, carried: 2, along: 3 };
  return [...byKey.values()]
    .map((s) => ({ ...s, pieces: s.pieces.filter((p) => p.length > 0) }))
    .filter((s) => s.pieces.length > 0)
    .sort((a, b) => order[a.what] - order[b.what]);
}

// A line that never changes over the journey (a flat value: base_speed 12.5): owner, 12 Dec, "toggle for
// all fixed vars to switch them all off at the same time".
export function isFixed(s: GraphSeries): boolean {
  const vs = s.pieces.flat().map((p) => p.v);
  return vs.length > 0 && vs.every((v) => Math.abs(v - vs[0]) < 1e-9);
}

// A line's value at time t: between its points, straight; undefined where it isn't drawn (a wait).
export function valueAt(s: GraphSeries, t: number): number | undefined {
  for (const piece of s.pieces) {
    if (piece.length === 0 || t < piece[0].t - 1e-9 || t > piece[piece.length - 1].t + 1e-9) continue;
    for (let i = 0; i < piece.length; i++) {
      const a = piece[i], b = piece[i + 1];
      if (!b || t <= a.t) return a.v;
      if (t <= b.t) return a.v + ((b.v - a.v) * (t - a.t)) / Math.max(1e-12, b.t - a.t);
    }
  }
  return undefined;
}

// The range a set of lines covers, padded a little so a flat line isn't on the edge.
export function graphRange(series: GraphSeries[]): { t0: number; t1: number; v0: number; v1: number } {
  const pts = series.flatMap((s) => s.pieces.flat());
  if (pts.length === 0) return { t0: 0, t1: 1, v0: 0, v1: 1 };
  const ts = pts.map((p) => p.t), vs = pts.map((p) => p.v);
  let v0 = Math.min(0, ...vs), v1 = Math.max(...vs);
  if (v1 - v0 < 1e-9) v1 = v0 + 1;
  v1 += (v1 - v0) * 0.05;
  return { t0: Math.min(...ts), t1: Math.max(Math.min(...ts) + 1e-9, ...ts), v0, v1 };
}
