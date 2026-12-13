// Events on the Diagram (owner, 12 Dec: "on the main diagrams having an 'events' view … Add the positioning
// dots and the slider to show the evolution of all events in play"): each event's route drawn over its
// network, a dot (its own symbol and colour) where it is at the slider's time, and one slider for all.
// Owner, 12 Dec, later: "can they follow the actual connections they're on rather than their own line (can
// highlight the route as well per item … if multiple selected routes are over one segment then stripe it
// along the route)? … put a label for what's moving … Can we have a key? … have a 1.5x, x2, 4x speed, etc.
// … have the base tick setting somewhere? … round the point used to 2dp".
// A dot goes along its connector as drawn (the curve), by how much of the stretch is done at that time;
// while waiting it sits where the stretch starts.
import { effectiveJourney } from "../../../world/event-layers";
import { useEffect, useRef, useState } from "react";
import type { Item, Journey, WorldEvent } from "../../../items/items";
import { workOutJourney, type JourneyResult, type Leg } from "../../../world/journeys";
import { JourneyDot } from "./journey-results";
import { onCurve, type Curve } from "./link-lines";
import { IconPreview } from "./icon-look";
import { playSpeeds, playSteps, playTick, type WorldSettings } from "../../../world/world-settings";
import { useRemembered } from "./remembered";

export type EventRun = { event: WorldEvent; result: JourneyResult; places: string[] };
type Point = { x: number; y: number };
export type Geometry = { centreOf: (place: string) => Point | undefined; curveOf: (link: string) => Curve | undefined };

const DEFAULT_DOT = "#f2c200";

// Each event shown, worked out.
export function eventRuns(items: Item[], keys: string[]): EventRun[] {
  return items.filter((i): i is WorldEvent => i.kind === "event" && keys.includes(i.key) && !!i.journey).map((event) => ({ event: { ...event, journey: effectiveJourney(items, event.journey!) }, result: workOutJourney(items, event.journey!), places: event.journey!.places }));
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

// A route's colour: its own, else its dot's (owner, 12 Dec: "default == colour of the dot").
export function routeColour(journey: Journey | undefined): string {
  return journey?.routeColour ?? journey?.dot?.colour ?? DEFAULT_DOT;
}

// A point `s` of the way along a stretch, from where it set off: on its connector's curve where drawn
// (the curve runs from the link's `from` end), else straight between the places.
function along(leg: Leg, s: number, g: Geometry): Point | undefined {
  const curve = leg.link ? g.curveOf(leg.link.key) : undefined;
  if (curve) {
    const onLink = leg.direction === "to from" ? 1 - s : s;
    return onCurve(curve.a, curve.c, curve.b, Math.min(1, Math.max(0, onLink)));
  }
  const [a, b] = [g.centreOf(leg.from), g.centreOf(leg.to)];
  if (!a || !b) return a ?? b;
  const [s0, s1] = leg.share ?? [0, 1];
  const k = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}

// Where an event is at time t, and in words.
export function whereAt(run: EventRun, t: number, g: Geometry, nameOf: (key: string) => string): { p?: Point; words: string } {
  const legs = run.result.legs;
  if (legs.length === 0) return { p: g.centreOf(run.places[0]), words: run.places[0] ? `at ${nameOf(run.places[0])}` : "no route" };
  for (const leg of legs) {
    const [s0, s1] = leg.share ?? [0, 1];
    if (leg.start === undefined) return { p: along(leg, s0, g), words: `stopped at ${nameOf(leg.from)}` };
    if (t < leg.start) return { p: along(leg, s0, g), words: t <= 0 && leg === legs[0] ? `setting off from ${nameOf(leg.from)}` : `at ${nameOf(leg.from)}` };
    if (leg.end === undefined || t < leg.end) {
      const done = leg.progressAt?.(t) ?? (leg.end !== undefined ? (t - leg.start) / Math.max(1e-9, leg.end - leg.start) : 0);
      return { p: along(leg, s0 + (s1 - s0) * done, g), words: leg.crossing ? `crossing ${nameOf(leg.crossing)}` : `${nameOf(leg.from)} → ${nameOf(leg.to)}` };
    }
  }
  const last = legs[legs.length - 1];
  return { p: along(last, (last.share ?? [0, 1])[1], g), words: `arrived at ${nameOf(last.to)}` };
}

// Points along a stretch's part of its connector, for drawing its route.
function stretchPoints(leg: Leg, g: Geometry, n = 16): Point[] {
  const [s0, s1] = leg.share ?? [0, 1];
  const out: Point[] = [];
  for (let i = 0; i <= n; i++) {
    const p = along(leg, s0 + ((s1 - s0) * i) / n, g);
    if (p) out.push(p);
  }
  return out;
}

// The routes, the dots and their labels, inside the diagram's own coordinates. Where several routes run
// over one connector, each is drawn as a stripe of it (dashes taking turns).
export function EventDots({ runs, t, geometry, nameOf, onOpen }: { runs: EventRun[]; t: number; geometry: Geometry; nameOf: (key: string) => string; onOpen: (event: string) => void }) {
  const sharing = new Map<string, string[]>(); // connector → events on it, in order
  for (const run of runs) for (const leg of run.result.legs) if (leg.link) {
    const on = sharing.get(leg.link.key) ?? [];
    if (!on.includes(run.event.key)) sharing.set(leg.link.key, [...on, run.event.key]);
  }
  const DASH = 10;
  return (
    <g className="event-dots">
      {runs.map((run) => run.result.legs.map((leg, i) => {
        const points = stretchPoints(leg, geometry);
        if (points.length < 2) return null;
        const on = leg.link ? sharing.get(leg.link.key) ?? [] : [];
        const striped = on.length > 1 ? { strokeDasharray: `${DASH} ${(on.length - 1) * DASH}`, strokeDashoffset: -on.indexOf(run.event.key) * DASH } : {};
        return <path key={`${run.event.key}|${i}`} className="event-route" style={{ stroke: routeColour(run.event.journey), ...striped }} d={points.map((p, k) => `${k ? "L" : "M"}${p.x} ${p.y}`).join(" ")} />;
      }))}
      {runs.map((run) => {
        const at = whereAt(run, t, geometry, nameOf).p;
        if (!at) return null;
        const what = run.event.journey?.what;
        return (
          <g key={run.event.key} className="event-dot" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => (e.stopPropagation(), onOpen(run.event.key))}>
            <title>{run.event.name}</title>
            <JourneyDot x={at.x} y={at.y} dot={run.event.journey?.dot} r={10} />
            <text className="event-dot-label" x={at.x} y={at.y + 28} textAnchor="middle">{what ? nameOf(what) : run.event.name}</text>
          </g>
        );
      })}
    </g>
  );
}

// The key (owner, 12 Dec): each event's dot and route colour, what moves, and where it is now.
export function EventsKey({ runs, t, geometry, nameOf }: { runs: EventRun[]; t: number; geometry: Geometry; nameOf: (key: string) => string }) {
  if (runs.length === 0) return null;
  return (
    <ul className="plain events-key">
      {runs.map((run) => {
        const j = run.event.journey;
        return (
          <li key={run.event.key}>
            <span className="events-key-route" style={{ background: routeColour(j) }} />
            <IconPreview look={j?.dot} size={22} fallback="circle" fill={DEFAULT_DOT} />
            <b>{run.event.name}</b>
            {j?.what && <span className="sub"> · {nameOf(j.what)}</span>}
            <span className="sub"> · {whereAt(run, t, geometry, nameOf).words}</span>
          </li>
        );
      })}
    </ul>
  );
}

// One slider for every event shown, with play at a speed: 1× is the world's tick, in units of time a second
// (owner, 12 Dec). The speeds, the steps and the tick are the world's settings ("the values of speed
// multipliers is settings … likewise the time steps"); the speed picked is remembered on this device.
export function EventsSlider({ runs, t, set, settings }: { runs: EventRun[]; t: number; set: (t: number) => void; settings: WorldSettings }) {
  const end = lastTime(runs);
  const [playing, setPlaying] = useState(false);
  const speeds = playSpeeds(settings);
  const steps = playSteps(settings);
  const tick = playTick(settings);
  const [picked, setSpeed] = useRemembered<number>("events-speed", 1);
  const speed = speeds.includes(picked) ? picked : 1;
  const now = useRef(t);
  now.current = t;
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = 0;
    const step = (clock: number) => {
      const next = Math.min(end, now.current + ((clock - last) / 1000) * tick * speed);
      last = clock;
      set(next);
      if (next >= end) return setPlaying(false);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, end, tick, speed, set]);
  if (runs.length === 0) return <p className="hint events-slider">No events chosen: tick them in the list above.</p>;
  const r2 = (v: number) => (Math.round(v * 100) / 100).toFixed(2);
  return (
    <div className="events-slider">
      <div className="events-slider-row">
        <button className="tool" aria-label={playing ? "Pause" : "Play"} onClick={() => (t >= end && set(0), setPlaying(!playing))}>{playing ? "❚❚" : "▶"}</button>
        {/* step "any": no "nearest valid values" from the browser; shown to 2 places. */}
        <input type="range" min={0} max={end} step="any" value={Math.min(t, end)} aria-label="Time" onChange={(e) => (setPlaying(false), set(Number(e.target.value)))} />
        <span className="sub">time {r2(t)} of {r2(end)}</span>
      </div>
      <div className="events-slider-row">
        {/* Step by whole units of time (owner, 12 Dec: "fwd 1 unit, fwd 2 units etc"). */}
        <nav className="segments small" aria-label="Step">
          {[...steps].reverse().map((d) => <button key={-d} aria-label={`Back ${d}`} disabled={t <= 0} onClick={() => (setPlaying(false), set(Math.max(0, t - d)))}>−{d}</button>)}
          {steps.map((d) => <button key={d} aria-label={`Forward ${d}`} disabled={t >= end} onClick={() => (setPlaying(false), set(Math.min(end, t + d)))}>+{d}</button>)}
        </nav>
      </div>
      <div className="events-slider-row">
        <nav className="segments small" aria-label="Speed">
          {speeds.map((x) => <button key={x} className={speed === x ? "on" : ""} onClick={() => setSpeed(x)}>{x}×</button>)}
        </nav>
        <span className="sub">1× = {tick} unit{tick === 1 ? "" : "s"} of time a second (World → Settings)</span>
      </div>
    </div>
  );
}
