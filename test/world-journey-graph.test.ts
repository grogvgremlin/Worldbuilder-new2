// The graph on "How it adds up" (owner, 12 Dec): a line per name read, the result, along and carried values.
// src/world/journey-graph.ts.
import { describe, expect, it } from "vitest";
import type { JourneyResult, Leg } from "../src/world/journeys";
import { graphRange, journeyGraph } from "../src/world/journey-graph";

// Two stretches, a wait between: speed = base_speed - weariness, weariness rising by 1 a unit of time.
function leg(start: number, end: number): Leg {
  return {
    start, end, length: 10, model: { key: "m", name: "M", kind: "model", measure: "length", formula: "speed = base_speed - weariness", inputs: [] },
    track: [0, 0.5, 1].map((d) => ({ t: start + d * (end - start), done: d, carried: { weariness: start + d } })),
    rate: (t: number) => (4 - t) / 10,
    envAt: (t: number) => ({ base_speed: 4, weariness: t, t, length: 10 }),
  } as unknown as Leg;
}
const result = { legs: [leg(0, 2), leg(3, 5)] } as unknown as JourneyResult;

describe("the graph of how it adds up", () => {
  const series = journeyGraph(result);
  it("draws the result first, then each name read, then how far along; not t or length", () => {
    expect(series.map((s) => s.label)).toEqual(["= speed", "base_speed", "weariness", "along"]);
  });
  it("one piece per stretch, so a wait is a gap", () => {
    const w = series.find((s) => s.key === "in:weariness")!;
    expect(w.pieces.length).toBe(2);
    expect(w.pieces[1][0]).toEqual({ t: 3, v: 3 });
  });
  it("a carried value already read by name isn't drawn twice", () => {
    expect(series.some((s) => s.what === "carried")).toBe(false);
  });
  it("its range starts at 0 and covers every point", () => {
    const r = graphRange(series);
    expect(r.t0).toBe(0);
    expect(r.t1).toBe(5);
    expect(r.v0).toBeLessThanOrEqual(0); // speed falls below 0 at the very end here
    expect(r.v1).toBeGreaterThanOrEqual(10);
  });
});

// Owner, 12 Dec: a toggle for every fixed value at once; values at the moving marker.
describe("fixed lines and values at a time", async () => {
  const { isFixed, valueAt } = await import("../src/world/journey-graph");
  const series = journeyGraph(result);
  it("a line that never changes is fixed; one that does isn't", () => {
    expect(isFixed(series.find((s) => s.key === "in:base_speed")!)).toBe(true);
    expect(isFixed(series.find((s) => s.key === "in:weariness")!)).toBe(false);
  });
  it("reads between points, and nothing during a wait", () => {
    const w = series.find((s) => s.key === "in:weariness")!;
    expect(valueAt(w, 0.5)).toBeCloseTo(0.5, 6);
    expect(valueAt(w, 2.5)).toBeUndefined();
    expect(valueAt(w, 4)).toBeCloseTo(4, 6);
  });
});
