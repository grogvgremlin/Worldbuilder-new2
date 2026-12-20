// Journeys: one traveller on a set route, worked out from a model (owner, 9 Dec: the first slice of
// propagation). Research: spec/research/propagation-first-principles.md (WorldBuilder, branch
// propagation-first-principles): §4 the route, §5 the simple models, §6 the structure (a model, an
// event, a propagation item on the event, settings cascading), §7 where each input comes from, §9 what
// the item must show.
//
// The route is nodes plus edges (owner, 9 Dec): places[i] to places[i + 1] by links[i]. Sections are
// worked out in route order, carrying time forward (§6, "a slip": not summed independently); each
// yields the time it took, so a section can use a different model from the next.
// Time is a count of units (days) from setting off: no dates, turns or commits yet (§8 comes later).
// Nothing worked out here is stored.
// Around it (moved out, clean-up 12 Dec): models.ts (making models and events, the ready-made ones,
// a model's checks), slices.ts (how finely), journey-inputs.ts (where each value comes from),
// routes.ts (building a route) and journey-reading.ts (reading it at a time).

import type { Item, Journey, Link, Model, ModelInput } from "../items/items";
import { kindLine, linkKindAsRead } from "./kinds";
import { numberIn, numberOf, sittersOnStretch, sitsAsRange, sitsBeside, type Level } from "./positions";
import { crossingsOf, withCrossings } from "./crossings";
import { formulaWords, namesIn, plain, readBack, readFormula, workOut } from "./formula";
import { withTravellerModels } from "./traveller-models";
import { carriedFormulas, levelWiring, totalsByName, totalsFor, wiringFor, type CarriedPlan, type CarriedValues, type Wiring } from "./carried";
import { amountName, HOW_FAST, neededWires, outputOf, variablesRead, variableWords, WAIT, type Wire } from "./journey-models";
import { levelLiveSetup, slotsIn, type SlotContext } from "./model-setup";
import { effectiveJourney } from "./event-layers";
import { hasRanges, journeyHasRanges, withPace, type RangeRule } from "./ranges";
import { withWorldVariables, worldSettings } from "./world-settings";
import { linkOf, thingOf, modelOf, rememberedFor } from "./lookups";
import { BUILT_IN } from "./models";
import { DEFAULT_SLICE, readSlice, type Slicing, slicingFor } from "./slices";
import { DONE, SPAN_D, SPAN_T, shadowOf } from "./modifiers";
import { amountOf, featuresActingAll, type StretchFeature, spansOn, type Part, characteristicNames, effectsAt, flatWithModifiers, type Effects, inputValue, kindSettingsFor, lengthOf, networkOf, nodeInput, offAtNode, offOnStretch, outputAdjuster, outputWords, stretchOf, transportFor, type ReadAt } from "./journey-inputs";
import { routeName } from "./routes";
import { insideAt, insideTravel, planInside } from "./feature-models";
import { answersAt, worldQuestions, type WhereIs } from "./what-it-is";
import { anyBlocks, openWhenOf, spanHasBlock } from "./blocks";
import { cutAtSpans, renumber, spanHasSettings, spanJourney, spanSettingOf, spansShown } from "./span-sections";

// --- Working a journey out ---------------------------------------------------------------------------

// Where a value came from (§7's order: the first found wins; the card says which).
export type Source = "stretch" | "network" | "setup" | "trip" | "transport" | "moved" | "connector" | "node" | "kind" | "place" | "default" | "world";
export const SOURCE_WORDS: Record<Source, string> = {
  setup: "set flat on the journey's model",
  world: "the world's settings",
  stretch: "this leg, on the journey",
  network: "this network type, on the journey",
  trip: "the journey",
  transport: "the transport",
  moved: "what's moved",
  connector: "the connector",
  node: "this place, on the journey",
  kind: "this item type, on the journey",
  place: "the place",
  default: "the model's default",
};

// `holder`: the transport or moved item read; `parts`: how a connector's characteristic was made.
// `rework`: the value again part way along a stretch (time and distance since it began) over the running
// values so far (owner, 13 Dec: per time or distance, persisting changes); absent: always `value`.
// `varies`: it changes along the stretch (a change per time or distance), so it's always worked out again.
export type InputValue = { input: string; value: number; from: Source; field?: string; holder?: string; parts?: string; fixed?: boolean; varies?: boolean; range?: [number, number]; notRange?: string; rework?: (since: number, along: number, state: CarriedValues) => number | undefined };
export type JourneyFlag = { level: Level; why: string; leg?: number };

// One section: a stretch of the route, from one place to the next.
export type Leg = {
  index: number; // its place in the legs
  route: number; // the route's stretch it's (part of): links[route]
  part?: number; // when that stretch is split at what sits on it: which part, from 0
  span?: string; // inside a span with settings of its own: the span (span-sections.ts)
  crossing?: string; // crossing a place with a size (crossings.ts): the place; it follows links[route]
  share?: [number, number]; // the part of the connector it covers, as shares from where it set off (0 to 1)
  from: string; // place keys
  to: string;
  link?: Link;
  direction?: "from to" | "to from"; // travelling along the link's way, or against it
  model?: Model;
  length?: number; // the amount it covers, if known: its length, or the field its model is a rate of
  // Owner, 14 Dec ("how would one know this?"): `length` always means length. For a model that's a rate of
  // another field, its own length (if the connector has one), and that field's name, read as the amount.
  measures?: Record<string, number>;
  wait: number; // time spent at `from` before setting off on it
  start?: number; // time set off on it
  end?: number; // time it's reached; absent: unknown
  inputs: InputValue[];
  rateText: string; // the formula read back with its values
  // How fast at t, as a share of the stretch per unit, given the running totals at the end of the
  // previous slice (carried.ts).
  // `done`: the share of the stretch done (for changes per distance, owner 13 Dec).
  rate?: (t: number, carried: CarriedValues, done?: number) => number;
  progressAt?: (t: number) => number; // how much of it is done at t (0 to 1)
  track?: TrackPoint[]; // how it went: at each slice, how much was done and the running totals
  slicing?: Slicing; // how finely it was worked out
  // Every name its formula reads at t (its inputs, what feeds it, t and length), for the breakdown.
  envAt?: (t: number, carried: CarriedValues, done?: number, gave?: Record<string, number>) => Record<string, number>;
  inside?: string; // inside a feature with a travel model of its own (owner, 15 Dec): its name
  block?: Block; // a feature closed where it sets off, waited for (owner, 20 Dec: blocks.ts)
  // What the features here do to the running values (owner, 13 Dec): journey-inputs.ts effectsAt.
  effects?: Effects;
  // What the slice gives at t, by name (owner, 13 Dec: "a running total can read the slice's output - I
  // don't want to limit this to speed"): the travel model's output, by its name, and the values it reads
  // that aren't its own inputs.
  outputsAt?: (t: number, carried: CarriedValues, done?: number) => Record<string, number>;
};

// One point of a stretch as worked out: the time, the share done, and what was carried then.
type TrackPoint = { t: number; done: number; carried: CarriedValues };

// One stretch broken down by unit of time (owner, 12 Dec: "pop into a breakdown of an individual calc - ie
// the generated values at the end of each calc leg/unit time"): a row on setting off, at the end of each
// whole unit on the way, and on arriving: the time, how far along (and the share), how far in that row's
// unit, how fast then, and each running total.
// (owner, 12 Dec: "all the inputs by time slice as well as the result"): `env`, every name the formula
// read then; rows at each whole unit, or at every slice (at most MAX_ROWS).
type BreakdownRow = { t: number; done: number; along?: number; gone?: number; speed?: number; carried: CarriedValues; env?: Record<string, number> };
export const MAX_ROWS = 400;

export function legBreakdown(leg: Leg, every: "unit" | "slice" = "unit"): BreakdownRow[] {
  const track = leg.track ?? [];
  if (leg.start === undefined || track.length === 0) return [];
  const end = leg.end ?? track[track.length - 1].t;
  const slack = leg.slicing?.by === "time" ? Math.min(leg.slicing.size, 0.5) : DEFAULT_SLICE;
  const times = [leg.start];
  if (every === "slice") for (const p of track.slice(1, MAX_ROWS)) { if (p.t < end - 1e-9) times.push(p.t); }
  else for (let u = Math.floor(leg.start + slack) + 1; u < end - slack; u++) times.push(u); // not within a slice of either end
  if (end > leg.start) times.push(end);
  const at = (t: number): TrackPoint => track.reduce((best, p) => (Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best), track[0]);
  const rows: BreakdownRow[] = [];
  for (const t of times) {
    const p = at(t);
    const done = Math.min(1, p.done);
    const along = leg.length !== undefined ? done * leg.length : undefined;
    const before = rows[rows.length - 1];
    const share = leg.rate ? leg.rate(Math.min(t, end - 1e-9), p.carried) : undefined;
    rows.push({
      t,
      done,
      along,
      gone: before && along !== undefined && before.along !== undefined ? along - before.along : undefined,
      speed: share !== undefined && Number.isFinite(share) ? (leg.model?.measure === "length" ? share * (leg.length ?? 0) : share) : undefined,
      carried: p.carried,
      env: leg.envAt?.(Math.min(t, end - 1e-9), p.carried),
    });
  }
  return rows;
}

// The running totals at each place (owner, 11 Dec): as reached, and as left after any wait.
type CarriedAt = { place: string; index: number; arrived?: CarriedValues; left?: CarriedValues };
export type CarriedResult = { plan: CarriedPlan[]; at: CarriedAt[]; end?: CarriedValues };

export type JourneyResult = {
  legs: Leg[];
  arrivals: { place: string; time?: number }[]; // the first place at 0, then each place reached
  nodes: NodeWait[]; // each place set off from, with its wait and how it came
  end?: number; // when it reaches the last place
  flags: JourneyFlag[];
  unit: string; // always "unit time" (owner, 11 Dec: time in the world is for later; everything is per unit time)
  whole: boolean; // read at whole units (the trip model's steps)
  carried: CarriedResult; // the values carried (none when no model reads one)
  endBlock?: Block; // the last place's features closed on arriving, waited for (owner, 20 Dec)
  wires: Wire[]; // which model gives each reader each variable (journey-models.ts)
  // Where the traveller's values are ranges (owner, 20 Dec): the pace each leg was taken at (0 the low end,
  // 1 the high end), the rule, and the ends at all fastest and all slowest, to compare.
  ranges?: { paces: number[]; rule: RangeRule; compare: { fastest?: number; slowest?: number } };
};

const STEP = DEFAULT_SLICE; // the slice of time a rate is worked out over unless set (a power of two, so whole units fall on it)
const UNIT_TIME = "unit time";
const LIMIT = 10000; // units: a section not done by then never ends (a rate of 0)

// Within the traveller's ranges (ranges.ts, owner 20 Dec: "A, but fastest and slowest resolvable for
// comparison"): worked out at both ends of every range; each leg's fast end is whichever made it shorter
// (the high end on a tie). As fast as it can: every leg at its fast end. No faster than it needs: leg by
// leg from the first, each slowed as far as it can be (halving in) while the journey still ends no later.
export function workOutJourney(items: Item[], journey: Journey): JourneyResult {
  const eff = effectiveJourney(items, journey);
  if (!hasRanges(items, eff.what) && !journeyHasRanges(eff)) return workOutAt(items, journey);
  const top = workOutAt(items, journey, () => 1);
  const low = workOutAt(items, journey, () => 0);
  const took = (r: JourneyResult, n: number) => (r.legs[n]?.end !== undefined && r.legs[n]?.start !== undefined ? r.legs[n].end! - r.legs[n].start! : Infinity);
  const fastEnd = top.legs.map((_, n) => (took(low, n) < took(top, n) - 1e-9 ? 0 : 1));
  const fastest = fastEnd.every((p) => p === 1) ? top : workOutAt(items, journey, (n) => fastEnd[n]);
  const slowest = fastEnd.every((p) => p === 1) ? low : workOutAt(items, journey, (n) => 1 - fastEnd[n]);
  const compare = { ...(fastest.end !== undefined ? { fastest: fastest.end } : {}), ...(slowest.end !== undefined ? { slowest: slowest.end } : {}) };
  const rule: RangeRule = eff.rangeRule ?? "fastest";
  if (rule === "fastest" || fastest.end === undefined) return { ...fastest, ranges: { paces: fastEnd, rule, compare } };
  // How slow, for each leg: 0 its fast end, 1 its slow end.
  const slow = fastEnd.map(() => 0);
  const paceAt = (n: number) => fastEnd[n] + (1 - 2 * fastEnd[n]) * slow[n];
  const inTime = (r: JourneyResult) => r.end !== undefined && r.end <= fastest.end! + 1e-6;
  let best = fastest;
  for (let n = 0; n < slow.length; n++) {
    slow[n] = 1;
    const all = workOutAt(items, journey, paceAt);
    if (inTime(all)) { best = all; continue; }
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 10; k++) {
      slow[n] = (lo + hi) / 2;
      const r = workOutAt(items, journey, paceAt);
      if (inTime(r)) { lo = slow[n]; best = r; } else hi = slow[n];
    }
    slow[n] = lo;
    if (lo === 0) best = workOutAt(items, journey, paceAt);
  }
  return { ...best, ranges: { paces: slow.map((_, n) => paceAt(n)), rule, compare } };
}

// A range written where it isn't read as one (owner, 20 Dec: "flag outside these"), said once.
function notRangeFlag(items: Item[], v: InputValue, where: string, leg: number, flags: JourneyFlag[]): void {
  if (!v.notRange) return;
  const of = v.holder ? `${SOURCE_WORDS[v.from]}, ${thingOf(items, v.holder)?.name ?? v.holder}` : SOURCE_WORDS[v.from];
  const why = `${where}: ${v.input} "${v.notRange}" (${of}) is read as ${plain(v.value)}: only what moves and the values set on the journey can be ranges.`;
  if (!flags.some((f) => f.why === why)) flags.push({ level: "warn", leg, why });
}

// At a pace for each leg (by section), when the traveller has ranges.
function workOutAt(items: Item[], journey: Journey, paceFor?: (n: number) => number): JourneyResult {
  // The set-up as its models and package are now (owner, 12 Dec: no resetting every event).
  // Every layer merged (event-layers.ts: its template and package, owner 12 Dec), the set-up as it is now.
  const own = journey;
  journey = effectiveJourney(items, journey);
  // The traveller's models (owner, 15 Dec): over the package and template, under the event's own choice.
  journey = withTravellerModels(items, journey, own, journeyWorld(items, journey));
  // The places it crosses, read as connectors are (crossings.ts).
  items = withCrossings(items, journey);
  // The world's variables read as inputs of the models that read them (world-settings.ts).
  items = withWorldVariables(items, journeyWorld(items, journey));
  const flags: JourneyFlag[] = [];
  const wiring = wiringFor(items, journeyWorld(items, journey), journey);
  const tripModel = wiring.howFast;
  const unit = UNIT_TIME;
  const plan = wiring.plan;
  for (const p of plan) for (const why of carriedFormulas(p.model).problems) flags.push({ level: "warn", why: `${p.model.name}: ${why}` });
  // With a set-up, what each slot reads that nothing in it gives (owner, 12 Dec: weariness was modelled
  // but flagged as not); else the list's wiring, as before.
  if (journey.setup) {
    // What a travel model in the set-up gives, which a running total reads slice by slice (owner, 13 Dec).
    const slices = new Set([...slotsIn(journey.setup).values()].map((s) => modelOf(items, s.model)).filter((m) => m?.measure === "length" || m?.measure === "places").map((m) => outputOf(m!)));
    for (const slot of slotsIn(journey.setup).values()) {
      const model = modelOf(items, slot.model);
      for (const v of model ? variablesRead(model) : []) if (!wiring.gives(slot.id, v) && !(model!.measure === "carried" && slices.has(v))) flags.push({ level: "warn", why: `${model!.name} reads ${v}, which nothing in its set-up gives: choose a model for it.` });
    }
  } else for (const w of neededWires(wiring.wires)) if (w.variable !== "how fast") flags.push({ level: "warn", why: `${w.readerName} reads ${variableWords(w.variable)}, which no model on the journey gives${w.potential.length ? ` (${w.potential.map((m) => m.name).join(", ")} could: add one)` : ""}.` });
  const result: JourneyResult = { legs: [], arrivals: [], nodes: [], flags, unit, whole: tripModel?.steps === "whole", carried: { plan, at: [] }, wires: wiring.wires };
  if (journey.places.length < 2) {
    flags.push({ level: "info", why: journey.places.length ? "The route has one place: add where he goes next." : "No route yet." });
    if (journey.places[0]) result.arrivals.push({ place: journey.places[0], time: 0 });
    return result;
  }
  let now = 0;
  let known = true;
  result.arrivals.push({ place: journey.places[0], time: 0 });
  // The running totals, worked forward with time (owner, 11 Dec): set off with their start values;
  // changed on arriving at a place, while waiting there and while moving.
  const sections = sectionsOf(items, journey, flags);
  // At a place, the transport it sets off with (owner, 20 Dec: "Use the next leg's transport").
  leaving.set(journey, (n) => {
    const link = sections[n] && linkOf(items, sections[n].linkKey);
    return link ? transportFor(items, journey, link) : journey.transport;
  });
  let carried = startValues(items, journey, wiring, journey.places[0], flags);
  // And what the first place's features change that persists (owner, 13 Dec).
  carried = effectsAt(items, { place: journey.places[0], off: offAtNode(items, journey, journey.places[0]) }, wiring.plan, journey).entry(carried);
  // Spans with settings of their own, on a leg whose spans aren't shown (owner, 15 Dec: "Unticked settings
  // do apply, flag a yellow … so things aren't entirely silent").
  journey.links.forEach((link, route) => {
    if (!link || spansShown(journey, link)) return;
    if (!(journey.spans ?? []).some((s) => s.link === link && spanHasSettings(s))) return;
    const leg = sections.findIndex((s) => s.route === route && !s.crossing);
    flags.push({ level: "warn", leg, why: `${routeName(items, journey.places[route])} to ${routeName(items, journey.places[route + 1])}: its spans have settings of their own: tick Show spans to see them.` });
  });
  const base = journey;
  // A leg's pace (and its place's, set off from), as a copy of the journey that keeps what's kept per journey.
  const keep = (from: Journey, to: Journey) => {
    const f = leaving.get(from);
    if (f) leaving.set(to, f);
  };
  const paced = (j: Journey, n: number) => (paceFor ? withPace(j, paceFor(n), keep) : j);
  sections.forEach((section, n) => {
    const journey = paced(base, n);
    // Inside a span with settings of its own: read with them over its leg's (span-sections.ts).
    const j = section.span ? paced(spanJourney(base, section.linkKey, section.span), n) : journey;
    const leg = workOutLeg(items, j, section, n, flags, wiring);
    if (section.span) leg.span = section.span;
    // Setting off again after crossing a place: it was arrived at, and waited at, before the crossing.
    const crossed = n > 0 && sections[n - 1].crossing === section.from;
    if (crossed) {
      result.nodes.push({ ...result.nodes[n - 1], index: n });
      if (known) result.carried.at.push({ place: section.from, index: n, left: carried });
    } else if (section.cutFrom) {
      // Where a span starts or ends: not a stop, unless the span says so (owner, 15 Dec: "The parts don't
      // add stops, arrivals or waits - unless set").
      const node = spanStop(items, journey, section, n, flags);
      result.nodes.push(node);
      leg.wait = node.wait;
      // Its set wait runs the waiting models, as any wait does (owner, 20 Dec).
      if (known && node.wait > 0) carried = waitWith(carried, changeAtNode(items, journey, wiring, section.from, node.wait, flags, n), now, now + node.wait, waitStep(items, journey));
      const until = section.stopFrom ? spanSettingOf(journey, section.linkKey, section.cutFrom!)?.until : undefined;
      if (known && until?.trim()) {
        const waited = waitUntil(items, journey, wiring, section.from, until, now + node.wait, carried, flags, n, node.wait);
        if (waited) {
          node.until = waited.until;
          node.wait += waited.until.waited;
          leg.wait = node.wait;
          carried = waited.carried;
          if (!waited.until.met) known = false;
        }
      }
    }
    else {
      // Its features' Open when, on arriving (owner, 20 Dec: "Check it when arriving"): waited for at the gate.
      const gate = known && n > 0 && !passesBy(journey, section.from) ? blockArriving(items, journey, wiring, section.from, n, now, carried, flags) : undefined;
      if (gate) {
        carried = gate.carried;
        if (!gate.block.until.met) known = false;
      }
      const at = now + (gate?.block.until.waited ?? 0); // in, after any wait at the gate
      if (known && n > 0) carried = arriving(items, journey, wiring, section.from, at, carried, flags, n);
      const arrived = known ? carried : undefined;
      const node = nodeWait(items, journey, section.from, n === 0, known ? at : undefined, flags, n, carried, wiring);
      result.nodes.push(node);
      if (known && node.wait > 0) carried = waitWith(carried, changeAtNode(items, journey, wiring, section.from, node.wait, flags, n), at, at + node.wait, waitStep(items, journey));
      // Then until its condition holds (owner, 20 Dec: "the wait first, then until").
      const until = node.how === "passed by" ? undefined : untilAt(items, journey, section.from);
      if (known && until) {
        const waited = waitUntil(items, journey, wiring, section.from, until, at + node.wait, carried, flags, n, node.wait);
        if (waited) {
          node.until = waited.until;
          node.wait += waited.until.waited;
          carried = waited.carried;
          if (!waited.until.met) known = false;
        }
      }
      // All waited there, the gate included.
      if (gate) node.block = gate.block;
      node.wait += gate?.block.until.waited ?? 0;
      leg.wait = node.wait;
      // Leaving: the place's whilst-here changes undone (owner, 15 Dec: "drop the boost after exiting").
      if (known) carried = effectsAt(items, { place: section.from, off: offAtNode(items, journey, section.from) }, wiring.plan, journey).exit(carried);
      result.carried.at.push({ place: section.from, index: n, ...(arrived ? { arrived, left: carried } : {}) });
    }
    // A block where it sets off (owner, 20 Dec): it waits there until it's open, or stops for good.
    if (known && leg.rate !== undefined) {
      const blocked = blocksSettingOff(items, j, wiring, section, sections[n - 1], leg, now + leg.wait, carried, flags, n);
      if (blocked) {
        leg.block = blocked.block;
        leg.wait += blocked.block.until.waited;
        carried = blocked.carried;
        if (!blocked.block.until.met) known = false;
      }
    }
    if (known && leg.rate !== undefined) {
      leg.start = now + leg.wait;
      // What this stretch's features change that persists, on setting off along it (owner, 13 Dec).
      if (leg.effects) carried = leg.effects.entry(carried);
      const went = travel(leg, leg.start, carried, changeOnLeg(items, j, wiring, section, leg, flags, n));
      leg.track = went.track;
      if (went.end === undefined) {
        flags.push({ level: "break", leg: n, why: `${routeName(items, leg.from)} to ${routeName(items, leg.to)}: never reached (the rate stays at 0 or below).` });
        known = false;
      } else {
        leg.end = went.end;
        now = went.end;
        carried = leg.effects ? leg.effects.exit(went.carried) : went.carried; // its whilst-here changes undone
      }
    } else known = false;
    result.legs.push(leg);
    if (!section.crossing && (!section.cutTo || section.stopTo)) result.arrivals.push({ place: leg.to, time: known ? leg.end : undefined });
  });
  journey = paced(base, sections.length - 1);
  const last = journey.places[journey.places.length - 1];
  // The last place's features too (owner, 20 Dec): a gate that never opens and it isn't reached.
  const gate = known && !passesBy(journey, last) ? blockArriving(items, journey, wiring, last, sections.length, now, carried, flags) : undefined;
  if (gate) {
    result.endBlock = gate.block;
    now += gate.block.until.waited;
    carried = gate.carried;
    if (!gate.block.until.met) {
      known = false;
      const end = result.arrivals.at(-1);
      if (end) end.time = undefined;
    }
  }
  if (known) {
    result.end = now;
    carried = arriving(items, journey, wiring, last, now, carried, flags, sections.length);
    result.carried.at.push({ place: last, index: sections.length, arrived: carried });
    result.carried.end = carried;
  }
  return result;
}

// --- Points with an Open when (owner, 20 Dec: block at the point itself) -----------------------------------
// What sits at a point on a connector (not a range, not beside it, not a stop of its own here) with a feature
// that has an Open when: the leg is cut where it sits, so the traveller waits there, part way along. Not a
// stop: no arrival, no wait of its own; the connector's other features read as before.

function blockPointsOn(items: Item[], journey: Journey, link: Link, route: number, skip: string[]): string[] {
  if (!anyBlocks(items)) return [];
  return splitPoints(items, link, journey.places[route]).filter((p) => !skip.includes(p.place) && spanHasBlock(items, p.place)).map((p) => p.place);
}

function cutAtBlockPoints(items: Item[], journey: Journey, sections: Section[]): Section[] {
  if (!anyBlocks(items)) return sections;
  const out: Section[] = [];
  for (const section of sections) {
    const link = section.crossing ? undefined : linkOf(items, section.linkKey);
    const points = link ? splitPoints(items, link, journey.places[section.route]).filter((p) => !section.skip.includes(p.place) && p.at > section.a + 1e-9 && p.at < section.b - 1e-9 && spanHasBlock(items, p.place)) : [];
    if (!points.length) {
      out.push(section);
      continue;
    }
    let piece: Section = section;
    for (const p of points) {
      const { cutTo: _to, stopTo: _stop, ...head } = piece;
      out.push({ ...head, b: p.at, to: p.place, cutTo: p.place });
      const { cutFrom: _from, stopFrom: _s, blockAt: _b, ...rest } = piece;
      piece = { ...rest, a: p.at, from: p.place, cutFrom: p.place, blockAt: p.place };
    }
    out.push(piece);
  }
  return renumber(out);
}

// The world a journey is in: its places'.
function journeyWorld(items: Item[], journey: Journey): string {
  const first = thingOf(items, journey.places[0]);
  return first?.world ?? "";
}

// --- Sections: the route's stretches, each split at what sits on it where asked (owner, 10 Dec) -------

// One section worked out: from one node to the next along links[route], over the share of the
// connector from `a` to `b` (0 to 1 in the way travelled); `skip`: what sits on it that's a node here.
// `span`: the span whose own settings it's read with; `cutFrom`/`cutTo`: an end that's where a span starts or
// ends rather than a node (no stop there unless `stopFrom`/`stopTo`). span-sections.ts.
export type Section = { route: number; part?: number; crossing?: string; from: string; to: string; linkKey: string; a: number; b: number; skip: string[]; span?: string; cutFrom?: string; cutTo?: string; stopFrom?: true; stopTo?: true; blockAt?: string }; // blockAt: a point with an Open when it starts at (blocks.ts)

export function sectionsOf(items: Item[], journey: Journey, flags: JourneyFlag[] = []): Section[] {
  const out: Section[] = [];
  const crossings = crossingsOf(items, journey);
  for (let i = 0; i < journey.places.length - 1; i++) {
    // A place with a size passed through (owner, 13 Dec): crossed, edge to edge, before setting off again.
    const across = crossings.get(i);
    if (across) out.push({ route: i - 1, crossing: across.from, from: across.from, to: across.from, linkKey: across.key, a: 0, b: 1, skip: [] });
    const from = journey.places[i];
    const to = journey.places[i + 1];
    const linkKey = journey.links[i] ?? "";
    const link = linkOf(items, linkKey);
    const split = link ? splitPoints(items, link, from, flags).filter((p) => splitsAt(items, journey, link, p.place)) : [];
    if (split.length === 0) {
      out.push({ route: i, from, to, linkKey, a: 0, b: 1, skip: [] });
      continue;
    }
    const skip = split.map((p) => p.place);
    const marks = [{ place: from, at: 0 }, ...split, { place: to, at: 1 }];
    for (let k = 0; k < marks.length - 1; k++) out.push({ route: i, part: k, from: marks[k].place, to: marks[k + 1].place, linkKey, a: marks[k].at, b: marks[k + 1].at, skip });
  }
  // Cut again where a span with settings of its own starts and ends (owner, 15 Dec).
  return cutAtBlockPoints(items, journey, cutAtSpans(items, journey, out));
}

// Whether a stretch is split at one thing sitting on it (owner, 12 Dec: "Split at what sits on it should be
// per feature … with the top level of that being all for a connector, and a setting at the various levels"):
// that point left out on the stretch; else the stretch's own yes or no; else the sitter's item type's; else
// its network type's; else the journey's (every connector).
export function splitsAt(items: Item[], journey: Journey, link: Link, place: string): boolean {
  // The place's own first (owner, 12 Dec: "same at each node").
  const atNode = (journey.stops ?? []).find((s) => s.place === place)?.interact;
  if (atNode) return atNode === "yes";
  const own = stretchOf(journey, link);
  if (own?.noSplitAt?.includes(place)) return false;
  if (own?.split === "yes") return true;
  if (own?.split === "no") return false;
  const sitter = thingOf(items, place);
  const lines = sitter ? sitter.kinds.map((k) => kindLine(items, sitter.world, k).map((x) => x.key)) : [];
  const byKind = (journey.kinds ?? []).find((k) => k.split && lines.some((line) => line.includes(k.kind)))?.split;
  if (byKind) return byKind === "yes";
  const byNetwork = networkOf(items, journey, link)?.split;
  if (byNetwork) return byNetwork === "yes";
  return !!journey.splitAll;
}

// What sits on a connector with a known place on it, in the order met travelling from `from`.
export function splitPoints(items: Item[], link: Link, from: string, flags: JourneyFlag[] = []): { place: string; at: number }[] {
  const out: { place: string; at: number }[] = [];
  for (const s of sittersOnStretch(items, link.world, link)) {
    // A range is never a stop (owner, 13 Dec: "if it has range it doesn't split - it's just in the background").
    if (sitsAsRange(items, s.link)) continue;
    if (sitsBeside(items, s.link)) continue; // beside it, not on it (owner, 13 Dec): never a stop
    if (s.share === undefined) {
      flags.push({ level: "info", why: `${routeName(items, s.place)} sits on ${routeName(items, link.from)} – ${routeName(items, link.to)}, but where on it isn't known: not split there.` });
      continue;
    }
    const at = link.from === from ? s.share : 1 - s.share;
    if (at > 0 && at < 1 && !out.some((o) => o.place === s.place)) out.push({ place: s.place, at });
  }
  return out.sort((x, y) => x.at - y.at);
}

// One section: its connector, model and inputs, and how its progress goes; flags for what's missing.
function workOutLeg(items: Item[], journey: Journey, section: Section, i: number, flags: JourneyFlag[], wiring: Wiring): Leg {
  const { from, to, linkKey } = section;
  const leg: Leg = { index: i, route: section.route, ...(section.part !== undefined ? { part: section.part } : {}), ...(section.crossing ? { crossing: section.crossing } : {}), share: [section.a, section.b], from, to, wait: 0, inputs: [], rateText: "" };
  const where = section.crossing ? `across ${routeName(items, from)}` : `${routeName(items, from)} to ${routeName(items, to)}`;
  const link = linkOf(items, linkKey);
  if (!link) {
    flags.push({ level: "break", leg: i, why: `${where}: no connector chosen (a gap). He stops at ${routeName(items, from)}.` });
    return leg;
  }
  leg.link = link;
  const ends = [journey.places[section.route], journey.places[section.route + 1]];
  if (!section.crossing && !((link.from === ends[0] && link.to === ends[1]) || (link.from === ends[1] && link.to === ends[0]))) {
    flags.push({ level: "break", leg: i, why: `${where}: the connector chosen doesn't join them.` });
    return leg;
  }
  leg.direction = section.crossing || link.from === ends[0] ? "from to" : "to from";
  if (leg.direction === "to from" && linkKindAsRead(items, link.linkKind)?.direction === "one-way") {
    flags.push({ level: "warn", leg: i, why: `${where}: goes against the way the ${linkKindAsRead(items, link.linkKind)?.name ?? "connector"} runs.` });
  }
  // A stretch's or network type's own set-up (owner, 12 Dec: "Each connector should be able to set the
  // model like at the top level"): its top model, read through its own wiring; else a model chosen there,
  // else the journey's.
  const ownStored = stretchOf(journey, link)?.setup ?? (stretchOf(journey, link)?.model ? undefined : networkOf(items, journey, link)?.setup);
  const ownSetup = ownStored ? levelLiveSetup(items, journey, ownStored) : undefined;
  if (ownSetup) wiring = levelWiring(items, wiring, ownSetup);
  const model = ownSetup ? modelOf(items, ownSetup.model) : modelOf(items, stretchOf(journey, link)?.model ?? networkOf(items, journey, link)?.model) ?? wiring.howFast;
  if (!model) {
    flags.push({ level: "break", leg: i, why: `${where}: no model chosen.` });
    return leg;
  }
  if (model.measure === "wait" || model.measure === "carried") {
    flags.push({ level: "break", leg: i, why: `${where}: ${model.name} is ${model.measure === "wait" ? "a wait model (for stops)" : "a running total"}, not one for travelling.` });
    return leg;
  }
  leg.model = model;
  // Read as its instance in the set-up (the top's, or a model chosen for this stretch read as its first).
  const reader = model === wiring.howFast && wiring.topKey ? wiring.topKey : wiring.readerOf(model);
  const read = readFormula(model.rate);
  if (!read.formula) {
    flags.push({ level: "break", leg: i, why: `${where}: ${model.name}'s formula can't be read (${read.problem}).` });
    return leg;
  }
  // Length: given on the journey, else the connector's measuring field; a part of a split connector,
  // its share of it. A model that's a rate of another field (owner, 13 Dec): that field's amount instead.
  const of = amountName(model) ?? "length";
  const whole = of === "length" ? lengthOf(items, journey, link) : amountOf(items, journey, link, of);
  const share = section.b - section.a;
  const length = whole && share < 1 ? { ...whole, value: whole.value * share, parts: `${plain(whole.value)} × ${plain(share)} (this part of it)` } : whole;
  if (length) leg.inputs.push(length);
  leg.length = length?.value;
  // What a formula reads as length, and as the field's own name (owner, 14 Dec).
  const realLength = of === "length" ? length : lengthOf(items, journey, link);
  const ownLength = realLength && of !== "length" && share < 1 ? realLength.value * share : realLength?.value;
  leg.measures = { length: ownLength ?? NaN, ...(of !== "length" && length ? { [of]: length.value } : {}) };
  if (model.measure === "length" && !length) {
    const has = characteristicNames(items, link);
    const fill = of === "length" ? "Fill in the connector's length (or tick the field that measures it on its network type)" : `${model.name} is a rate of ${of}: fill in the connector's ${of}`;
    flags.push({ level: "break", leg: i, why: `${where}: no ${of}. ${fill}, or give one on the journey for this leg.${has.length ? ` The connector has: ${has.join(", ")}.` : " The connector has no fields filled in."}` });
    return leg;
  }
  // Where this stretch's values are read, for the features' modifiers (owner, 13 Dec); its part of the
  // connector, for the spans along it.
  const part = partOf(section, leg.direction);
  const at: ReadAt = { link, off: offOnStretch(items, journey, link, section.skip), part };
  const adjust = outputAdjuster(items, journey, at, (why) => flags.push({ level: "info", leg: i, why }));
  for (const input of model.inputs) {
    // A flat value in the set-up is the trip's: a stretch's or network type's own still wins.
    const flat = wiring.flat?.(reader, input.name);
    const found = inputValue(items, journey, link, leg.direction, input, section.skip, part);
    if (flat !== undefined && !(found && (found.from === "stretch" || found.from === "network"))) leg.inputs.push(flatWithModifiers(items, at, input, flat.value, flat.fixed));
    else if (found) leg.inputs.push(found);
    else if (wiring.gives(reader, input.name)) continue; // given by its set-up (a flat value or a model)
    else if (namesIn(read.formula).includes(input.name)) {
      flags.push({ level: "break", leg: i, why: `${where}: no value for ${input.name} (give one on the journey, the transport, what's moved or the connector; or a default on ${model.name}).` });
      return leg;
    } else flags.push({ level: "info", leg: i, why: `${where}: no value for ${input.name} (not read by the formula).` });
  }
  for (const v of leg.inputs) if (v.from === "default") flags.push({ level: "info", leg: i, why: `${where}: ${v.input} ${plain(v.value)} assumed (${model.name}'s default).` });
  for (const v of leg.inputs) notRangeFlag(items, v, where, i, flags);
  const unknown = namesIn(read.formula).filter((name) => !BUILT_IN.some((b) => b.name === name) && name !== of && !model.inputs.some((x) => x.name === name) && !wiring.gives(reader, name));
  if (unknown.length) {
    // Say where it's set up (owner, 12 Dec: "even when a model is selected"): a stretch or network type
    // with a set-up of its own doesn't take the journey's.
    const level = stretchOf(journey, link)?.setup ? " (this leg has a set-up of its own: choose it there)" : ownSetup ? ` (its ${routeName(items, link.linkKind)} has a set-up of its own: choose it there)` : "";
    flags.push({ level: "break", leg: i, why: `${where}: ${model.name} reads ${unknown.join(", ")}, which isn't an input, and no model on the journey gives it${level}.` });
    return leg;
  }
  // `length` means length (owner, 14 Dec): a model that's a rate of another field reads it only where the
  // connector has one.
  const measures = leg.measures!;
  if (!Number.isFinite(measures.length) && namesIn(read.formula).includes("length")) {
    flags.push({ level: "break", leg: i, why: `${where}: ${model.name} reads length, which this connector hasn't got (it's a rate of ${of}: read that as ${of}). Fill in the connector's length, or give one on the journey for this leg.` });
    return leg;
  }
  // What it is there (owner, 20 Dec): the traveller, this leg's transport, the place crossed or the connector.
  const answers = answersHere(items, journey, { link, crossing: section.crossing, transport: transportFor(items, journey, link) });
  const values = { ...answers, ...Object.fromEntries(leg.inputs.map((v) => [v.input, v.value])) };
  leg.rateText = readBack(model.rate, values, { proper: properName(items) });
  leg.effects = effectsAt(items, at, wiring.plan, journey);
  // Each leg counts one, in parts (owner, 15 Dec: "can we treat them as 1/nth of a node? … things at the same
  // position combine? So a connection with 3 things at 35% would have 0, 0.35, 1"): a connection split at
  // what sits on it counts 1 in all, each part its share of it.
  const need = model.measure === "length" ? leg.length! : section.crossing ? 1 : section.b - section.a;
  const formula = read.formula;
  const dir = leg.direction;
  const find = (input: ModelInput) => inputValue(items, journey, link, dir, input, section.skip, part);
  const total = leg.length ?? 0;
  const varying = leg.inputs.filter((v) => v.varies);
  // With spans along it, how far along goes in with the running values (modifiers.ts DONE).
  const spanned = spansOn(items, at);
  const withDone = (carried: CarriedValues, done: number) => (spanned ? { ...carried, [DONE]: done } : carried);
  // Every value read part way along (owner, 13 Dec: changes per time or distance): its inputs that vary
  // worked out again.
  leg.envAt = (t: number, carried: CarriedValues, done = 0, gave?: Record<string, number>) => {
    const since = t - (leg.start ?? t);
    const gone = done * total;
    const st = withDone(carried, done);
    const own: Record<string, number> = { ...values };
    for (const v of varying) own[v.input] = v.rework?.(since, gone, st) ?? v.value;
    const ctx: SlotContext = { find, t, length: measures.length, since, along: gone, carried: st, gave, answers, adjust: (m, v) => adjust(m, v, since, gone, st), flat: (input, n, fixed) => reworked(flatWithModifiers(items, at, input, n, fixed), since, gone, st) };
    return { ...own, ...wiring.env(reader, carried, ctx), t, ...measures };
  };
  // What the model gives, then the modifiers on it where it's ticked to apply them (owner, 13 Dec).
  const ownRate = (t: number, carried: CarriedValues, done = 0) => {
    const since = t - (leg.start ?? t);
    return adjust(model, workOut(formula, leg.envAt!(t, carried, done)), since, done * total, withDone(carried, done)) / need; // a share of the stretch per unit
  };
  leg.rate = ownRate;
  // What the slice gives, for the running totals to read: the values the model reads that aren't its own
  // inputs (or t, length), each feeder's output by its own name (pace, where it feeds base_speed), then what
  // it gives, by its name, in its own measure (not a share of the stretch).
  const own = new Set([...model.inputs.map((i) => i.name), ...Object.keys(measures), "t", ...Object.keys(answers)]);
  const gives = outputOf(model);
  leg.outputsAt = (t: number, carried: CarriedValues, done = 0) => {
    const out: Record<string, number> = {};
    const gave: Record<string, number> = {};
    for (const [name, v] of Object.entries(leg.envAt!(t, carried, done, gave))) if (!own.has(name)) out[name] = v;
    for (const [name, v] of Object.entries(gave)) if (!(name in out) && !own.has(name)) out[name] = v;
    if (gives) out[gives] = ownRate(t, carried, done) * need;
    return out;
  };
  const after = outputWords(items, journey, at, model);
  if (after) leg.rateText += ` then ${after}`;
  adjust(model, 1); // says once, in the flags, when modifiers are there but not applied
  // Inside a feature naming a travel model (owner, 15 Dec): that model, reading what the leg's own gives.
  const inside = insideAt(items, at).get(HOW_FAST);
  if (inside) insideTravel(leg, inside, { find, measures, need, plan: wiring.plan, where, flags, index: i, answers });
  leg.slicing = slicingFor(journey, model, worldSettings(items, journeyWorld(items, journey)));
  leg.progressAt = (t: number) => doneAt(leg.track ?? [], t);
  return leg;
}

// A stretch set off on at `start`, slice by slice: each slice's rate reads t at its middle and the carried
// values as they stood at its start (the end of the previous slice), and the running totals change by
// `change` over it. `end`: when it's done (1 of it covered); undefined if never.
function travel(leg: Leg, start: number, carried: CarriedValues, change: Change): { end?: number; carried: CarriedValues; track: TrackPoint[] } {
  const track: TrackPoint[] = [{ t: start, done: 0, carried }];
  const rate = leg.rate;
  if (!rate) return { carried, track };
  let [t, done, now] = [start, 0, carried];
  const slicing = leg.slicing ?? { by: "time", size: STEP, from: "default" };
  if (slicing.by === "distance") return travelByDistance(leg, start, carried, change, slicing.size);
  const limit = slicing.limit ?? LIMIT;
  while (t < start + limit) {
    const next = nextStep(t, slicing.size);
    const r = Math.max(0, rate((t + next) / 2, now, done));
    if (Number.isNaN(r)) return { carried: now, track };
    const speed = r * (leg.length ?? 0);
    const outputs = sliceOutputs(leg, (t + next) / 2, now, done);
    if (done + r * (next - t) >= 1 - 1e-12) {
      const end = t + (r > 0 ? (1 - done) / r : 0);
      now = crossing(leg, advance(now, change, t, end - t, speed, done, outputs), done, 1, t, end);
      track.push({ t: end, done: 1, carried: now });
      return { end, carried: now, track };
    }
    now = crossing(leg, advance(now, change, t, next - t, speed, done, outputs), done, done + r * (next - t), t, next);
    done += r * (next - t);
    t = next;
    track.push({ t, done, carried: now });
  }
  return { carried: now, track };
}

// Sliced by distance: each slice a set distance (for a model by places, a share of the stretch); its time is
// the distance over the speed read at the slice's middle (first guessed from its start).
function travelByDistance(leg: Leg, start: number, carried: CarriedValues, change: Change, size: number): { end?: number; carried: CarriedValues; track: TrackPoint[] } {
  const track: TrackPoint[] = [{ t: start, done: 0, carried }];
  const rate = leg.rate!;
  const share = leg.model?.measure === "length" && leg.length ? size / leg.length : size; // of the stretch
  let [t, done, now] = [start, 0, carried];
  const limit = leg.slicing?.limit ?? LIMIT;
  for (let n = 0; done < 1 - 1e-12 && t < start + limit && n < 1e6; n++) {
    const d = Math.min(share, 1 - done);
    const first = Math.max(0, rate(t, now, done));
    if (!(first > 0)) return { carried: now, track }; // stopped: never there
    const mid = Math.max(0, rate(t + d / first / 2, now, done + d / 2));
    if (!(mid > 0)) return { carried: now, track };
    const dt = d / mid;
    now = crossing(leg, advance(now, change, t, dt, mid * (leg.length ?? 0), done, sliceOutputs(leg, t + dt / 2, now, done + d / 2)), done, done + d, t, t + dt);
    t += dt;
    done += d;
    track.push({ t, done: Math.min(1, done), carried: now });
  }
  return done >= 1 - 1e-12 ? { end: t, carried: now, track } : { carried: now, track };
}

// Crossing into a span over a slice (from `d0` to `d1` of the section, between times t0 and t1): what
// persists from it is made then, and when and how far along it was entered is kept, for its changes per
// time or distance (owner, 13 Dec).
function crossing(leg: Leg, carried: CarriedValues, d0: number, d1: number, t0: number, t1: number): CarriedValues {
  const list = leg.effects?.crossings ?? [];
  const exits = leg.effects?.exits ?? [];
  if (!list.length && !exits.length) return carried;
  let out = carried;
  for (const c of list) {
    if (!(c.at > d0 && c.at <= d1 + 1e-12)) continue;
    const t = t0 + ((t1 - t0) * (c.at - d0)) / (d1 - d0 || 1);
    out = { ...c.entry(out), [SPAN_T + c.key]: t - (leg.start ?? t0), [SPAN_D + c.key]: c.at * (leg.length ?? 0) };
  }
  // Leaving a span part way along: its whilst-here changes undone (owner, 15 Dec).
  for (const x of exits) if (x.at > d0 && x.at <= d1 + 1e-12) out = x.exit(out);
  return out;
}

// A section's part of its connector and which way it's travelled, for the spans along it.
function partOf(section: Section, direction: "from to" | "to from"): Part {
  return { a: section.a, b: section.b, forward: direction === "from to" };
}

// How much of a stretch was done at t, from its track (straight between slices).
function doneAt(track: TrackPoint[], t: number): number {
  if (track.length === 0 || t <= track[0].t) return 0;
  for (let i = 1; i < track.length; i++) {
    const [a, b] = [track[i - 1], track[i]];
    if (t <= b.t) return a.done + ((b.done - a.done) * (t - a.t)) / (b.t - a.t || 1);
  }
  return track[track.length - 1].done;
}

// A value worked out again with the running values (persisting changes) and how far along it is.
function reworked(v: InputValue, since: number, along: number, state: CarriedValues): number {
  return v.rework?.(since, along, state) ?? v.value;
}

// The modifiers where a value is read, for a set-up's feeders and flat values (owner, 13 Dec), with the
// running values as they stand.
function nodeAdjust(items: Item[], journey: Journey, place: string, state: CarriedValues = {}, index = 0): Pick<SlotContext, "adjust" | "flat" | "carried" | "answers"> {
  const at: ReadAt = { place, off: offAtNode(items, journey, place) };
  const adjust = outputAdjuster(items, journey, at);
  return { carried: state, answers: answersHere(items, journey, { place, transport: transportLeaving(journey, index) }), adjust: (m, v) => adjust(m, v, 0, 0, state), flat: (input, value, fixed) => reworked(flatWithModifiers(items, at, input, value, fixed), 0, 0, state) };
}

// What it is where a value is read (what-it-is.ts): every "who is what" the world's models ask, answered.
// The transport at a place: that of the leg set off on from it (`index`), else the trip's (the last place).
const leaving = new WeakMap<Journey, (index: number) => string | undefined>();
function transportLeaving(journey: Journey, index: number): string | undefined {
  return leaving.get(journey)?.(index) ?? journey.transport;
}

// Remembered per list of items (read slice by slice while waiting).
function answersHere(items: Item[], journey: Journey, where: WhereIs): Record<string, number> {
  const questions = worldQuestions(items);
  if (!questions.length) return {};
  const id = `answers|${journey.what ?? ""}|${where.place ?? ""}|${where.link?.key ?? ""}|${where.crossing ?? ""}|${where.transport ?? ""}`;
  return rememberedFor(items, id, () => answersAt(items, journey, where, questions));
}

// Whether a name, read back after "is", is an item's own (said without "a": "the traveller is Bob").
function properName(items: Item[]): (name: string) => boolean {
  return (name) => items.some((i) => i.kind === "thing" && i.name.trim().toLowerCase() === name.trim().toLowerCase());
}

// --- Running totals over time (carried.ts) ------------------------------------------------------------

// How each running total changes per unit time at t, given the values at the start of the slice; `speed`:
// distance per unit time then (for changes per distance, owner 13 Dec).
// `done`: how far along a section (for spans, owner 13 Dec).
// `outputs`: what the slice gives (worked out only if asked for).
type Change = (t: number, carried: CarriedValues, speed?: number, done?: number, outputs?: () => Record<string, number>) => CarriedValues;

// What a slice gives, read at its middle with the values at its start; worked out once, when first asked.
function sliceOutputs(leg: Leg, t: number, carried: CarriedValues, done: number): () => Record<string, number> {
  let got: Record<string, number> | undefined;
  return () => (got ??= leg.outputsAt?.(t, carried, done) ?? {});
}

// The running totals a slice later: each changed by its rate over the slice (read at its start).
function advance(carried: CarriedValues, change: Change, t: number, dt: number, speed = 0, done?: number, outputs?: () => Record<string, number>): CarriedValues {
  if (dt <= 0) return carried;
  const by = change(t, carried, speed, done, outputs);
  const out = { ...carried };
  for (const [name, d] of Object.entries(by)) if (Number.isFinite(d)) out[name] = (out[name] ?? 0) + d * dt;
  return out;
}

// The slice of time a wait is worked out in (owner, 12 Dec: the 1/256 belongs in World → Settings): the
// event's (or its template's or package's) slice where it slices by time, else the world's slice.
function waitStep(items: Item[], journey: Journey): number {
  const world = worldSettings(items, journeyWorld(items, journey));
  if ((journey.slice || journey.sliceBy) && (journey.sliceBy ?? "time") === "time") return readSlice(journey.slice) ?? readSlice(world.slice) ?? STEP;
  return readSlice(world.slice) ?? STEP;
}

// The running totals over a wait, slice by slice.
function waitWith(carried: CarriedValues, change: Change, from: number, to: number, step = STEP): CarriedValues {
  let [t, now] = [from, carried];
  while (t < to - 1e-12) {
    const next = Math.min(to, nextStep(t, step));
    now = advance(now, change, t, next - t);
    t = next;
  }
  return now;
}

// One carried model's inputs in one place, found as any model's are; a formula reading one not found
// is flagged and that part left out there.
function carriedInputs(p: CarriedPlan, find: (input: ModelInput) => InputValue | undefined, where: string, flags: JourneyFlag[], leg: number, wiring?: Wiring): Record<string, number> | undefined {
  const values: Record<string, number> = {};
  for (const input of p.model.inputs) {
    const found = find(input);
    if (found) values[input.name] = found.value;
  }
  const read = Object.values(p.formulas).flatMap((f) => (f ? namesIn(f) : []));
  const missing = p.model.inputs.filter((x) => values[x.name] === undefined && read.includes(x.name) && !wiring?.gives(p.key, x.name)).map((x) => x.name);
  if (missing.length === 0) return values;
  flags.push({ level: "warn", leg, why: `${where}: no value for ${missing.join(", ")} (${p.model.name}): ${p.name} left as it is there.` });
  return undefined;
}

// What a formula comes to, or undefined (flagged) when it can't be worked out.
function carriedFormula(p: CarriedPlan, part: string, value: number, where: string, flags: JourneyFlag[], leg: number): number | undefined {
  if (Number.isFinite(value)) return value;
  flags.push({ level: "warn", leg, why: `${where}: ${p.model.name}'s ${part} comes to ${plain(value)} (does it read a name it doesn't have?): ${p.name} left as it is there.` });
  return undefined;
}

// Setting off: each value's start (a formula, read at the first place), else 0.
function startValues(items: Item[], journey: Journey, wiring: Wiring, place: string, flags: JourneyFlag[]): CarriedValues {
  const out: CarriedValues = {};
  const off = offAtNode(items, journey, place);
  const here = nodeAdjust(items, journey, place);
  for (const p of wiring.plan) {
    out[p.key] = 0;
    if (!p.formulas.start) continue;
    const find = (input: ModelInput) => nodeInput(items, journey, place, off, input);
    const inputs = carriedInputs(p, find, `Setting off (${p.name})`, flags, 0, wiring);
    if (!inputs) continue;
    const v = carriedFormula(p, "start", workOut(p.formulas.start, { ...here.answers, ...inputs, ...wiring.env(p.key, {}, { find, t: 0, length: 0, ...here }), t: 0 }), `Setting off (${p.name})`, flags, 0);
    if (v !== undefined) out[p.key] = v;
  }
  return out;
}

// A place on the route the journey goes straight past (owner, 12 Dec: "a traveller bypassing the town").
function passesBy(journey: Journey, place: string): boolean {
  return (journey.stops ?? []).find((s) => s.place === place)?.interact === "no";
}

// Reaching a place: each value's arriving formula, then any value set for that place on the journey.
function arriving(items: Item[], journey: Journey, wiring: Wiring, place: string, t: number, carried: CarriedValues, flags: JourneyFlag[], leg: number): CarriedValues {
  const plan = wiring.plan;
  if (passesBy(journey, place)) return carried;
  let out = { ...carried };
  const off = offAtNode(items, journey, place);
  const arrivingPlan = planInside(plan, insideAt(items, { place, off }));
  const here = nodeAdjust(items, journey, place, carried, leg);
  const where = `${routeName(items, place)}`;
  for (const p of arrivingPlan) {
    if (!p.formulas.arriving) continue;
    const find = (input: ModelInput) => nodeInput(items, journey, place, off, input);
    const inputs = carriedInputs(p, find, where, flags, leg, wiring);
    if (!inputs) continue;
    const v = carriedFormula(p, "arriving value", workOut(p.formulas.arriving, { ...here.answers, ...inputs, ...totalsFor(wiring, p, carried, { find, t, length: 0, ...here }), t, length: 0 }), where, flags, leg);
    if (v !== undefined) out[p.key] = v;
  }
  // Then what the place's features change that persists (owner, 13 Dec: an inn's weariness fix(0)); a
  // value set for the place on the journey is set last.
  out = effectsAt(items, { place, off }, plan, journey).entry(out);
  for (const set of (journey.stops ?? []).find((s) => s.place === place)?.carried ?? []) {
    const n = numberOf(set.value);
    // Set by its model's key, or (as first written) by its name where one model carries it.
    const p = plan.find((x) => x.key === set.input) ?? (plan.filter((x) => x.name === set.input).length === 1 ? plan.find((x) => x.name === set.input) : undefined);
    if (n !== undefined && p) out[p.key] = n;
  }
  return out;
}

// While waiting at a place: each value's waiting rate, reading the place (`wait`: how long the stop is).
function changeAtNode(items: Item[], journey: Journey, wiring: Wiring, place: string, wait: number, flags: JourneyFlag[], leg: number): Change {
  const off = offAtNode(items, journey, place);
  const effects = effectsAt(items, { place, off }, wiring.plan, journey);
  const find = (input: ModelInput) => nodeInput(items, journey, place, off, input);
  const parts = planInside(wiring.plan, insideAt(items, { place, off })).flatMap((p) => {
    if (!p.formulas.waiting) return [];
    const inputs = carriedInputs(p, find, routeName(items, place), flags, leg, wiring);
    return inputs ? [{ p, inputs, formula: p.formulas.waiting }] : [];
  });
  // Standing still, what the travel model gives reads 0 (no speed while waiting).
  const gives = wiring.howFast ? outputOf(wiring.howFast) : "";
  const still: Record<string, number> = gives ? { [gives]: 0 } : {};
  // With what the place's features change per unit of time while waiting (owner, 13 Dec).
  const rates = (t: number, carried: CarriedValues, whilst = true) => {
    const here = nodeAdjust(items, journey, place, carried, leg);
    const out = effects.rate(carried, 0, whilst);
    for (const { p, inputs, formula } of parts) out[p.key] = (out[p.key] ?? 0) + workOut(formula, { ...here.answers, ...still, ...inputs, ...totalsFor(wiring, p, carried, { find, t, wait, length: 0, ...here }), t, wait, length: 0 });
    return out;
  };
  return (t, carried) => withShadows(rates(t, carried), carried, (c) => rates(t, c, false));
}

// While moving along a section: each value's moving rate, reading the stretch as a travel model does.
function changeOnLeg(items: Item[], journey: Journey, wiring: Wiring, section: Section, leg: Leg, flags: JourneyFlag[], n: number): Change {
  if (!leg.link || !leg.direction) return () => ({});
  const [link, direction] = [leg.link, leg.direction];
  const where = `${routeName(items, leg.from)} to ${routeName(items, leg.to)}`;
  const part = partOf(section, direction);
  const find = (input: ModelInput) => inputValue(items, journey, link, direction, input, section.skip, part);
  const at: ReadAt = { link, off: offOnStretch(items, journey, link, section.skip), part };
  const adjust = outputAdjuster(items, journey, at);
  const spanned = spansOn(items, at);
  const effects = leg.effects ?? effectsAt(items, at, wiring.plan, journey);
  const parts = planInside(wiring.plan, insideAt(items, at)).flatMap((p) => {
    if (!p.formulas.rate) return [];
    const inputs = carriedInputs(p, find, where, flags, n, wiring);
    return inputs ? [{ p, inputs, formula: p.formulas.rate }] : [];
  });
  const length = leg.length ?? 0;
  const measures = leg.measures ?? { length };
  // A connector with no length of its own, read as length by a running total (owner, 14 Dec): said so.
  for (const { p, formula } of parts) if (!Number.isFinite(measures.length) && namesIn(formula).includes("length")) flags.push({ level: "warn", leg: n, why: `${where}: ${p.model.name} reads length, which this connector hasn't got (the journey's model is a rate of something else): ${p.name} left as it is there.` });
  // With what the stretch's features change per unit of time or distance (owner, 13 Dec).
  // Names a formula reads that aren't its inputs or built in: looked for in what the slice gives.
  const asks = parts.some(({ inputs, formula }) => namesIn(formula).some((name) => !(name in inputs) && name !== "t" && !(name in measures)));
  const answers = answersHere(items, journey, { link, crossing: section.crossing, transport: transportFor(items, journey, link) });
  return (t, carried, speed = 0, done = 0, outputs) => {
    const slice = asks ? outputs?.() ?? {} : {};
    const since = t - (leg.start ?? t);
    const gone = done * length;
    const st = spanned ? { ...carried, [DONE]: done } : carried;
    const here: SlotContext = { find, t, length, since, along: gone, carried: st, answers, adjust: (m, v) => adjust(m, v, since, gone, st), flat: (input, n, fixed) => reworked(flatWithModifiers(items, at, input, n, fixed), since, gone, st) };
    const rates = (c: CarriedValues, whilst = true) => {
      const out = effects.rate({ ...st, ...c }, speed, whilst);
      for (const { p, inputs, formula } of parts) out[p.key] = (out[p.key] ?? 0) + workOut(formula, { ...answers, ...slice, ...inputs, ...totalsFor(wiring, p, c, here), t, ...measures });
      return out;
    };
    return withShadows(rates(carried), carried, (c) => rates(c, false));
  };
}

// With each shadow total's change (owner, 15 Dec: a whilst-here change undone by "what's left of it"): the
// total's own change, worked out from the shadow's value instead, leaving out the whilst-here changes.
function withShadows(out: CarriedValues, carried: CarriedValues, without: (c: CarriedValues) => CarriedValues): CarriedValues {
  for (const k in carried) {
    const total = shadowOf(k);
    if (total === undefined) continue;
    out[k] = without({ ...carried, [total]: carried[k] })[total] ?? 0;
  }
  return out;
}

// The running totals at a time, read from what was worked out: between places as the stretch's track
// has them; at a place, as reached until the wait is over, then as left.
export function carriedAtTime(result: JourneyResult, time: number): CarriedValues | undefined {
  if (result.carried.plan.length === 0) return undefined;
  let last: CarriedValues | undefined = result.carried.at[0]?.left;
  for (const leg of result.legs) {
    const at = result.carried.at.find((a) => a.index === leg.index);
    if (leg.start === undefined || !leg.track) return last;
    if (time < leg.start) return at?.arrived ?? at?.left ?? last; // waiting: as reached
    for (const point of leg.track) {
      if (point.t > time) return last;
      last = point.carried;
    }
  }
  return result.carried.end ?? last;
}

// The next slice boundary after t, so slices line up with whole units wherever a section starts.
function nextStep(t: number, step = STEP): number {
  return (Math.floor(t / step + 1e-9) + 1) * step;
}

// --- Waits until (owner, 20 Dec; build log "20 Dec: waits until, blocks, and conditions on what something
// is", point 1) ------------------------------------------------------------------------------------------
// After any wait, on until a condition holds: checked slice by slice, the waiting models running, and found
// to within a slice's end by halving it (a time of day comes out exact). It reads the running totals by
// name, t, wait (all waited there so far), what it is (here: the place), the place's own values (its fields,
// its features, set on the journey) and the world's variables. Never so: given up after the limit, said.

export type Until = { text: string; words: string; waited: number; met: boolean };

// The condition at a place: its own on the journey, else its item type's.
function untilAt(items: Item[], journey: Journey, place: string): string | undefined {
  const own = (journey.stops ?? []).find((s) => s.place === place)?.until;
  const text = own?.trim() ? own : kindSettingsFor(items, journey, place)?.until;
  return text?.trim() ? text : undefined;
}

// `read`: where its names are read, when not the place itself (a block on a connector: the connector, this
// leg's transport); `never`: what's said when it never holds, else "waited until …, which never came".
type ReadThere = { where: WhereIs; find: (name: string) => number | undefined; label: string };
function waitUntil(items: Item[], journey: Journey, wiring: Wiring, place: string, text: string, from: number, carried: CarriedValues, flags: JourneyFlag[], index: number, waitedBefore = 0, there?: ReadThere, never?: (why: string) => string): { until: Until; carried: CarriedValues } | undefined {
  const where = there?.label ?? routeName(items, place);
  const read = readFormula(text);
  if (!read.formula) {
    flags.push({ level: "warn", leg: index, why: `${where}: ${there ? "open when" : "waits until"} "${text}", which can't be read (${read.problem}): not waited for.` });
    return undefined;
  }
  const formula = read.formula;
  const off = offAtNode(items, journey, place);
  const world = worldSettings(items, journeyWorld(items, journey));
  const answers = answersAt(items, journey, there?.where ?? { place, transport: transportLeaving(journey, index) }, worldQuestions(items, [text]));
  // The place's own values for the other names, found once (they don't change while waiting).
  const fixed: Record<string, number> = { ...answers };
  for (const v of world.variables) {
    const n = numberOf(v.value);
    if (n !== undefined) fixed[v.name] = n;
  }
  const totals = new Set(wiring.plan.map((p) => p.name));
  const missing: string[] = [];
  for (const name of namesIn(formula)) {
    if (totals.has(name) || name === "t" || name === "wait" || name in fixed) continue;
    const found = there ? there.find(name) : nodeInput(items, journey, place, off, { name })?.value;
    if (found !== undefined) fixed[name] = found;
    else missing.push(name);
  }
  if (missing.length) {
    flags.push({ level: "warn", leg: index, why: `${where}: ${there ? "open when" : "waits until"} ${text}, but ${missing.join(", ")} ${missing.length > 1 ? "aren't" : "isn't"} found there: not waited for.` });
    return undefined;
  }
  const holds = (t: number, c: CarriedValues) => workOut(formula, { ...fixed, ...totalsByName(wiring.plan, c), t, wait: waitedBefore + (t - from) }) !== 0;
  const words = formulaWords(text, {}, { proper: properName(items) });
  if (holds(from, carried)) return { until: { text, words, waited: 0, met: true }, carried };
  const change = changeAtNode(items, journey, wiring, place, waitedBefore, flags, index);
  const step = waitStep(items, journey);
  const names = namesIn(formula);
  const readsTotals = names.some((n) => totals.has(n));
  const readsTime = names.includes("t") || names.includes("wait");
  let [t, now] = [from, carried];
  while (t < from + LIMIT) {
    const next = nextStep(t, step);
    // Only time read: the totals worked out once it's found.
    const after = readsTotals ? advance(now, change, t, next - t) : now;
    // Only the totals read, and none of them changing while waiting: it never will.
    if (!readsTime && Object.keys(after).every((k) => Math.abs((after[k] ?? 0) - (now[k] ?? 0)) < 1e-12)) break;
    if (holds(next, after)) {
      // Within the slice: halved until close, the totals taken as changing evenly over it.
      let [lo, hi] = [t, next];
      for (let k = 0; k < 40 && hi - lo > 1e-9; k++) {
        const mid = (lo + hi) / 2;
        if (holds(mid, between(now, after, (mid - t) / (next - t)))) hi = mid;
        else lo = mid;
      }
      const left = readsTotals ? between(now, after, (hi - t) / (next - t)) : waitWith(carried, change, from, hi, step);
      return { until: { text, words, waited: hi - from, met: true }, carried: left };
    }
    [t, now] = [next, after];
  }
  const why = t < from + LIMIT ? "nothing it reads changes while waiting" : `given up after ${plain(LIMIT)}`;
  flags.push({ level: "break", leg: index, why: never ? never(why) : `${where}: waited until ${text}, which never came (${why}).` });
  return { until: { text, words, waited: t - from, met: false }, carried: now };
}

// --- Blocks (owner, 20 Dec; blocks.ts) ---------------------------------------------------------------------
// Setting off on a section: the place's features with an Open when (where it sets off from a place), then
// those it comes to on the connector (all of them on its first section, else those that start here: a
// range). Waited for as Waits until is (the place's for the place's; the connector, this leg's transport for
// the connector's). Never open: the journey stops there.

export type Block = { features: string[]; until: Until };

function closingOf(items: Item[], list: StretchFeature[]): { name: string; text: string }[] {
  return list.map((f) => ({ name: f.name, text: openWhenOf(items, f.key) })).filter((f): f is { name: string; text: string } => !!f.text);
}

// Arriving at a place (owner, 20 Dec: "Check it when arriving"): its features' Open when, waited for at the
// gate, before it's arrived at (its arriving values, its wait). Read with the transport it came by.
function blockArriving(items: Item[], journey: Journey, wiring: Wiring, place: string, index: number, from: number, carried: CarriedValues, flags: JourneyFlag[]): { block: Block; carried: CarriedValues } | undefined {
  if (!anyBlocks(items)) return undefined;
  const off = offAtNode(items, journey, place);
  const features = closingOf(items, featuresActingAll(items, { place, off }));
  if (!features.length) return undefined;
  const there: ReadThere = { where: { place, transport: transportLeaving(journey, index - 1) }, find: (name) => nodeInput(items, journey, place, off, { name })?.value, label: routeName(items, place) };
  return waitForFeatures(items, journey, wiring, place, features, there, from, carried, flags, index);
}

function blocksSettingOff(items: Item[], journey: Journey, wiring: Wiring, section: Section, before: Section | undefined, leg: Leg, from: number, carried: CarriedValues, flags: JourneyFlag[], index: number): { block: Block; carried: CarriedValues } | undefined {
  if (!anyBlocks(items)) return undefined;
  const place = section.from;
  const closing = (list: StretchFeature[]) => closingOf(items, list);
  const parts: { features: { name: string; text: string }[]; there: ReadThere }[] = [];
  if (leg.link && leg.direction) {
    const [link, direction] = [leg.link, leg.direction];
    const atOf = (s: Section): ReadAt => ({ link, off: offOnStretch(items, journey, link, s.skip), part: partOf(s, direction) });
    // A point with an Open when is come to where it sits (a section starts there), not with the connector.
    const points = blockPointsOn(items, journey, link, section.route, section.skip);
    const ofPoint = (f: StretchFeature, p: string) => f.id === p || f.id.startsWith(`${p}|`);
    const acting = featuresActingAll(items, atOf(section)).filter((f) => !points.some((p) => ofPoint(f, p)));
    const was = before && !before.crossing && !section.crossing && before.route === section.route && before.linkKey === section.linkKey ? featuresActingAll(items, atOf(before)).map((f) => f.id) : [];
    const transport = transportFor(items, journey, link);
    const there: ReadThere = {
      where: { link, crossing: section.crossing, transport },
      find: (name) => inputValue(items, journey, link, direction, { name }, section.skip, partOf(section, direction))?.value,
      label: `${routeName(items, leg.from)} to ${routeName(items, leg.to)}`,
    };
    parts.push({ features: closing(acting.filter((f) => !was.includes(f.id))), there });
    const at = section.blockAt;
    if (at) parts.push({ features: closing(featuresActingAll(items, atOf(section)).filter((f) => ofPoint(f, at))), there: { ...there, label: `${routeName(items, at)}, ${there.label}` } });
  }
  let out: { block: Block; carried: CarriedValues } | undefined;
  let [t, now] = [from, carried];
  for (const { features, there } of parts) {
    if (!features.length) continue;
    const waited = waitForFeatures(items, journey, wiring, place, features, there, t, now, flags, index);
    if (!waited) continue;
    const total = (out?.block.until.waited ?? 0) + waited.block.until.waited;
    out = { block: { features: [...(out?.block.features ?? []), ...waited.block.features], until: { ...waited.block.until, waited: total } }, carried: waited.carried };
    [t, now] = [t + waited.block.until.waited, waited.carried];
    if (!waited.block.until.met) break;
  }
  return out;
}

// Features closed where the traveller is, waited for together (all open at once); said if never.
function waitForFeatures(items: Item[], journey: Journey, wiring: Wiring, place: string, features: { name: string; text: string }[], there: ReadThere, from: number, carried: CarriedValues, flags: JourneyFlag[], index: number): { block: Block; carried: CarriedValues } | undefined {
  const text = features.length === 1 ? features[0].text : features.map((f) => `(${f.text})`).join(" and ");
  const names = features.map((f) => f.name);
  const label = `${names.join(", ")} (${there.label})`;
  const reads = (who: string) => new RegExp(`\\b${who}\\s+is\\b`).test(text);
  const advice = reads("transport") ? " Choose another transport for this stretch." : reads("traveller") ? " Closed to this traveller." : "";
  const never = (why: string) => `${label}: closed, open when ${formulaWords(text, {}, { proper: properName(items) })} (${why}).${advice}`;
  const waited = waitUntil(items, journey, wiring, place, text, from, carried, flags, index, 0, there, never);
  if (!waited || (waited.until.waited === 0 && waited.until.met)) return undefined;
  return { block: { features: names, until: waited.until }, carried: waited.carried };
}

// Running totals part way from one set of values to the next.
function between(a: CarriedValues, b: CarriedValues, share: number): CarriedValues {
  const out: CarriedValues = { ...a };
  for (const k in b) out[k] = (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * share;
  return out;
}

// --- Nodes: each place set off from, with its wait (owner, 10 Dec) -------------------------------------
// "an overall wait (overrides), [else the] sum of waits from components (may be different fields on
// different features, effectively may be a model of its own), features in general may be read": a
// wait given on the node (or its item type) wins; else a wait model, reading the node's characteristics.
// Not at the last place (nothing sets off from it); a wait model not at the first (setting off).

// Where a span starts or ends on a leg: a wait only where the span sets one (its start).
function spanStop(items: Item[], journey: Journey, section: Section, index: number, flags: JourneyFlag[]): NodeWait {
  const out: NodeWait = { place: section.from, index, wait: 0, how: "none", inputs: [], rateText: "" };
  const text = section.stopFrom ? spanSettingOf(journey, section.linkKey, section.cutFrom!)?.wait : undefined;
  if (!text?.trim()) return out;
  const n = numberIn(text);
  if (n === undefined || Number.isNaN(n) || n < 0) {
    flags.push({ level: "warn", leg: index, why: `${routeName(items, section.from)}: a wait of "${text}" isn't a number: taken as none.` });
    return out;
  }
  return { ...out, wait: n, how: "given here" };
}

export type NodeWait = {
  place: string;
  index: number; // the leg that sets off from it
  wait: number; // all of it: any set or worked-out wait, then any until
  until?: Until;
  block?: Block; // its features closed on arriving, waited for at the gate (in `wait`; owner, 20 Dec)
  how: "given here" | "given on its item type" | "worked out" | "none" | "passed by";
  model?: Model;
  inputs: InputValue[];
  rateText: string;
};

function nodeWait(items: Item[], journey: Journey, place: string, first: boolean, arrived: number | undefined, flags: JourneyFlag[], index: number, carried: CarriedValues, wiring: Wiring): NodeWait {
  const out: NodeWait = { place, index, wait: 0, how: "none", inputs: [], rateText: "" };
  if (!first && passesBy(journey, place)) return { ...out, how: "passed by" };
  const own = (journey.stops ?? []).find((s) => s.place === place);
  const kind = kindSettingsFor(items, journey, place);
  for (const [text, how] of [[own?.wait, "given here"], [kind?.wait, "given on its item type"]] as const) {
    if (!text?.trim()) continue;
    const n = numberIn(text);
    if (n === undefined || Number.isNaN(n) || n < 0) {
      flags.push({ level: "warn", leg: index, why: `${routeName(items, place)}: a wait of "${text}" isn't a number: taken as none.` });
      return out;
    }
    return { ...out, wait: n, how };
  }
  if (first) return out;
  const off = offAtNode(items, journey, place);
  // A feature here naming a wait model (owner, 15 Dec: used whilst inside), over the place's own settings.
  const inside = insideAt(items, { place, off }).get(WAIT)?.model;
  const model = inside ?? modelOf(items, own?.model ?? kind?.model) ?? wiring.wait;
  if (!model) return out;
  out.model = model;
  const read = readFormula(model.rate);
  if (!read.formula) {
    flags.push({ level: "warn", leg: index, why: `${routeName(items, place)}: ${model.name}'s formula can't be read (${read.problem}): no wait taken.` });
    return out;
  }
  for (const input of model.inputs) {
    const found = nodeInput(items, journey, place, off, input);
    if (found) notRangeFlag(items, found, routeName(items, place), index, flags);
    if (found) out.inputs.push(found);
    else if (namesIn(read.formula).includes(input.name)) {
      flags.push({ level: "warn", leg: index, why: `${routeName(items, place)}: no value for ${input.name} (give one on the journey, the place or its features; or a default on ${model.name}): no wait taken.` });
      return out;
    }
  }
  const answers = answersHere(items, journey, { place, transport: transportLeaving(journey, index) });
  const values = { ...answers, ...Object.fromEntries(out.inputs.map((v) => [v.input, v.value])) };
  out.rateText = readBack(model.rate, values, { proper: properName(items) });
  if (arrived === undefined) return out;
  // What the wait model gives, then the modifiers on it where it's ticked to apply them (owner, 13 Dec).
  const at: ReadAt = { place, off };
  const adjust = outputAdjuster(items, journey, at, (why) => flags.push({ level: "info", leg: index, why }));
  const after = outputWords(items, journey, at, model);
  if (after) out.rateText += ` then ${after}`;
  const here = { adjust, flat: (input: ModelInput, value: number, fixed?: boolean) => flatWithModifiers(items, at, input, value, fixed).value };
  const wait = adjust(model, workOut(read.formula, { ...values, ...wiring.env(wiring.readerOf(model), carried, { find: (input) => nodeInput(items, journey, place, off, input), t: arrived, length: 0, ...here }), t: arrived, length: 0 }));
  if (!Number.isFinite(wait) || wait < 0) {
    flags.push({ level: "warn", leg: index, why: `${routeName(items, place)}: ${model.name} gives a wait of ${plain(wait)}: taken as none.` });
    return out;
  }
  return { ...out, wait, how: "worked out" };
}

