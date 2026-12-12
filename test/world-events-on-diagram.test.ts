// Events on the Diagram (owner, 12 Dec): where each event's dot sits at a time. src/app/screens/world/events-on-diagram.tsx.
import { describe, expect, it } from "vitest";
import type { JourneyResult } from "../src/world/journeys";
import { lastTime, pointAt, type EventRun } from "../src/app/screens/world/events-on-diagram";

// A route A → B → C: A–B from 0 to 2, a wait at B until 3, B–C from 3 to 5.
const run = {
  event: { key: "e", name: "E", kind: "event", world: "w", journey: { places: ["A", "B", "C"], links: ["ab", "bc"] } },
  places: ["A", "B", "C"],
  result: { end: 5, legs: [{ route: 0, start: 0, end: 2 }, { route: 1, start: 3, end: 5 }] } as unknown as JourneyResult,
} as unknown as EventRun;
const centres: Record<string, { x: number; y: number }> = { A: { x: 0, y: 0 }, B: { x: 10, y: 0 }, C: { x: 10, y: 10 } };
const centreOf = (p: string) => centres[p];

describe("an event's dot on the Diagram", () => {
  it("goes along each stretch by time and waits at places", () => {
    expect(pointAt(run, 0, centreOf)).toEqual({ x: 0, y: 0 });
    expect(pointAt(run, 1, centreOf)).toEqual({ x: 5, y: 0 });
    expect(pointAt(run, 2.5, centreOf)).toEqual({ x: 10, y: 0 }); // waiting at B
    expect(pointAt(run, 4, centreOf)).toEqual({ x: 10, y: 5 });
    expect(pointAt(run, 9, centreOf)).toEqual({ x: 10, y: 10 });
  });

  it("the slider runs to the last arrival", () => {
    expect(lastTime([run])).toBe(5);
  });
});
