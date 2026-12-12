// Events on the Diagram (owner, 12 Dec): where each event's dot sits at a time, on its connector where drawn.
// src/app/screens/world/events-on-diagram.tsx.
import { describe, expect, it } from "vitest";
import type { JourneyResult } from "../src/world/journeys";
import { lastTime, routeColour, whereAt, type EventRun, type Geometry } from "../src/app/screens/world/events-on-diagram";

// A route A → B → C: A–B from 0 to 2, a wait at B until 3, B–C from 3 to 5. B–C is drawn as a curve.
const legs = [
  { route: 0, from: "A", to: "B", start: 0, end: 2 },
  { route: 1, from: "B", to: "C", start: 3, end: 5, link: { key: "bc" }, direction: "from to" },
];
const run = {
  event: { key: "e", name: "E", kind: "event", world: "w", journey: { places: ["A", "B", "C"], links: ["ab", "bc"] } },
  places: ["A", "B", "C"],
  result: { end: 5, legs } as unknown as JourneyResult,
} as unknown as EventRun;
const centres: Record<string, { x: number; y: number }> = { A: { x: 0, y: 0 }, B: { x: 10, y: 0 }, C: { x: 10, y: 10 } };
// The drawn B–C connector bows out to the right: its midpoint is at (15, 5), not (10, 5).
const g: Geometry = {
  centreOf: (p) => centres[p],
  curveOf: (k) => (k === "bc" ? { a: { x: 10, y: 0 }, c: { x: 20, y: 5 }, b: { x: 10, y: 10 } } : undefined),
};
const at = (t: number) => whereAt(run, t, g, (k) => k);

describe("an event's dot on the Diagram", () => {
  it("goes along each stretch by time and waits at places", () => {
    expect(at(0).p).toEqual({ x: 0, y: 0 });
    expect(at(1).p).toEqual({ x: 5, y: 0 });
    expect(at(2.5).p).toEqual({ x: 10, y: 0 });
    expect(at(2.5).words).toBe("at B");
    expect(at(9).p).toEqual({ x: 10, y: 10 });
    expect(at(9).words).toBe("arrived at C");
  });

  it("follows the connector as drawn, not its own straight line", () => {
    expect(at(4).p).toEqual({ x: 15, y: 5 });
    expect(at(4).words).toBe("B → C");
  });

  it("the slider runs to the last arrival", () => {
    expect(lastTime([run])).toBe(5);
  });

  it("a route is coloured as its dot unless given its own colour", () => {
    expect(routeColour({ places: [], links: [], dot: { colour: "#123456" } } as never)).toBe("#123456");
    expect(routeColour({ places: [], links: [], dot: { colour: "#123456" }, routeColour: "#abcdef" } as never)).toBe("#abcdef");
  });
});
