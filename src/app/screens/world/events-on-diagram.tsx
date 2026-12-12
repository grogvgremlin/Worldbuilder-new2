// Events on the Diagram (owner, 12 Dec: "on the main diagrams having an 'events' view … Add the positioning
// dots and the slider to show the evolution of all events in play"): each event's route drawn over its
// network, a dot (its own symbol and colour) where it is at the slider's time, and one slider for all.
// Positions go by stretch of the route: along a stretch by time, at a place while waiting there.
import { useEffect, useState } from "react";
import type { Item, WorldEvent } from "../../../items/items";
import { workOutJourney, type JourneyResult } from "../../../world/journeys";
import { JourneyDot } from "./EventScreens";

export type EventRun = { event: WorldEvent; result: JourneyResult; places: string[] };
type Point = { x: number; y: number };

// Each event shown, worked out.
export function eventRuns(items: Item[], keys: string[]): EventRun[] {
  return items.filter((i): i is WorldEvent => i.kind === "event" && keys.includes(i.key) && !!i.journey).map((event) => ({ event, result: workOutJourney(items, event.journey!), places: event.journey!.places }));
}

// Every place on the events' routes.
export function placesOfRuns(runs: EventRun[]): Set<string> {
  return new Set(runs.flatMap((r) => r.places));
}

// When the last of them arrives (or the last time known).
export function lastTime(runs: EventRun[]): number {
  const ends = runs.flatMap((r) => [r.result.end, ...r.result.legs.map((l) => l.end)]).filter((t): t is number => t !== undefined && Number.isFinite(t));
  return Math.max(1, ...ends);
}

// Where an event is at time t, as a point between its route's places (undefined: a place isn't drawn).
export function pointAt(run: EventRun, t: number, centreOf: (place: string) => Point | undefined): Point | undefined {
  const { places, result } = run;
  if (places.length === 0) return undefined;
  for (let n = 0; n < places.length - 1; n++) {
    const legs = result.legs.filter((l) => l.route === n);
    const start = legs[0]?.start;
    const end = legs.at(-1)?.end;
    if (start === undefined || end === undefined) return centreOf(places[n]); // not known past here
    if (t < start) return centreOf(places[n]); // setting off or waiting at this place
    if (t < end) {
      const a = centreOf(places[n]);
      const b = centreOf(places[n + 1]);
      if (!a || !b) return a ?? b;
      const share = (t - start) / Math.max(1e-9, end - start);
      return { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
    }
  }
  return centreOf(places[places.length - 1]);
}

// The routes and the dots, drawn inside the diagram's own coordinates.
export function EventDots({ runs, t, centreOf, onOpen }: { runs: EventRun[]; t: number; centreOf: (place: string) => Point | undefined; onOpen: (event: string) => void }) {
  return (
    <g className="event-dots">
      {runs.map((run) => {
        const points = run.places.map(centreOf).filter((p): p is Point => !!p);
        const colour = run.event.journey?.dot?.colour ?? "#f2c200";
        return points.length > 1 ? <path key={`${run.event.key}|route`} className="event-route" style={{ stroke: colour }} d={points.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ")} /> : null;
      })}
      {runs.map((run) => {
        const at = pointAt(run, t, centreOf);
        if (!at) return null;
        return (
          <g key={run.event.key} className="event-dot" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => (e.stopPropagation(), onOpen(run.event.key))}>
            <title>{run.event.name}</title>
            <JourneyDot x={at.x} y={at.y} dot={run.event.journey?.dot} r={10} />
          </g>
        );
      })}
    </g>
  );
}

// One slider for every event shown, with play.
export function EventsSlider({ runs, t, set }: { runs: EventRun[]; t: number; set: (t: number) => void }) {
  const end = lastTime(runs);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const step = end / 150;
    const id = setInterval(() => set(Math.min(end, t + step)), 60);
    if (t >= end) setPlaying(false);
    return () => clearInterval(id);
  }, [playing, t, end, set]);
  if (runs.length === 0) return <p className="hint events-slider">No events chosen: tick them in the list above.</p>;
  return (
    <div className="events-slider">
      <button className="tool" aria-label={playing ? "Pause" : "Play"} onClick={() => (t >= end && set(0), setPlaying(!playing))}>{playing ? "❚❚" : "▶"}</button>
      <input type="range" min={0} max={end} step={end / 300} value={Math.min(t, end)} aria-label="Time" onChange={(e) => (setPlaying(false), set(Number(e.target.value)))} />
      <span className="sub">time {Math.round(t * 100) / 100} of {Math.round(end * 100) / 100} · {runs.length} event{runs.length === 1 ? "" : "s"}</span>
    </div>
  );
}
