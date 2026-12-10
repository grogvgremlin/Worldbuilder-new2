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

import type { Item, Journey, JourneyValue, Link, Model, ModelInput, Thing, WorldEvent } from "../items/items";
import { newKey } from "./world";
import { kindLine, linkKindIs, linkKindAsRead } from "./kinds";
import { measuresAlong, numberIn, sittersOnStretch, type Level } from "./positions";
import { namesIn, plain, readBack, readFormula, workOut } from "./formula";
import { alongLinks, plainLinksBetween } from "./links";
import { featuresOf } from "./features";
import { featureLineKeys } from "./feature-flavours";
import { alongEntryOf, alongFeatureValues, alongKey, alongName, isAlongKey } from "./along";
import { valueByName } from "./template-values";

// --- Making and finding ------------------------------------------------------------------------------

export function modelsIn(items: Item[], world: string): Model[] {
  return items.filter((i): i is Model => i.kind === "model" && i.world === world);
}

export function eventsIn(items: Item[], world: string): WorldEvent[] {
  return items.filter((i): i is WorldEvent => i.kind === "event" && i.world === world);
}

// A blank name makes a draft (key ""), as for other world items: its card gives it a key once named.
export function newModel(items: Item[], world: string, name: string, extra: Partial<Model> = {}): Model {
  const key = name.trim() ? newKey(items, world, "model", name) : "";
  return { key, kind: "model", world, name: name.trim(), measure: "length", rate: "speed", inputs: [{ name: "speed", default: "10" }], ...extra };
}

export function newEvent(items: Item[], world: string, name: string, extra: Partial<WorldEvent> = {}): WorldEvent {
  const key = name.trim() ? newKey(items, world, "event", name) : "";
  return { key, kind: "event", world, name: name.trim(), ...extra };
}

// The ready-made models (§5, the owner's four, with weariness three ways): copied into the world as
// the owner's own, to change freely or copy as a start for another.
export const READY_MADE: Omit<Model, "key" | "kind" | "world">[] = [
  {
    name: "Places per unit time",
    about: "A set number of places reached each unit of time, however far apart they are.",
    measure: "places",
    rate: "places",
    inputs: [{ name: "places", about: "places reached per unit time", default: "2" }],
  },
  {
    name: "Distance per unit time",
    about: "A set distance each unit of time, read at the end of each whole unit.",
    measure: "length",
    rate: "distance",
    steps: "whole",
    inputs: [{ name: "distance", about: "distance per unit time", default: "10" }],
  },
  {
    name: "Speed",
    about: "A set speed, read from the transport, the traveller or the connector (a field called speed), else 10.",
    measure: "length",
    rate: "speed",
    inputs: [{ name: "speed", about: "distance per unit time", default: "10" }],
  },
  {
    name: "Weariness, stepped",
    about: "Slower each unit of time by a set amount, never below the lowest; the speed changes at the end of each whole unit.",
    measure: "length",
    rate: "max(lowest, start - drop * floor(t))",
    inputs: [
      { name: "start", about: "speed when setting off", default: "12" },
      { name: "drop", about: "speed lost per unit time", default: "2" },
      { name: "lowest", about: "never slower than this", default: "6" },
    ],
  },
  {
    name: "Weariness, continuous",
    about: "Slowing steadily as he goes, never below the lowest.",
    measure: "length",
    rate: "max(lowest, start - drop * t)",
    inputs: [
      { name: "start", about: "speed when setting off", default: "12" },
      { name: "drop", about: "speed lost per unit time", default: "2" },
      { name: "lowest", about: "never slower than this", default: "6" },
    ],
  },
  {
    name: "Weariness, halving",
    about: "The speed above the lowest halves every so often (exponential decay).",
    measure: "length",
    rate: "lowest + (start - lowest) * 0.5 ^ (t / half)",
    inputs: [
      { name: "start", about: "speed when setting off", default: "12" },
      { name: "lowest", about: "never slower than this", default: "6" },
      { name: "half", about: "time for the speed above the lowest to halve", default: "2" },
    ],
  },
];

// The ready-made wait model (owner, 10 Dec: a node's wait from "different fields on different features,
// effectively a model of its own"): as long as the place's rest adds up to, its own and its features'.
READY_MADE.push({
  name: "Rest at stops",
  about: "Waits at a place on the way as long as its rest adds up to: its own rest field and its features' (a rest house's), else none.",
  measure: "wait",
  rate: "rest",
  inputs: [{ name: "rest", about: "time spent there", default: "0" }],
});

// The ready-made models not in the world yet (by name), added.
// Ready-made models added before 11 Dec, under their earlier names: already there, not added again.
const EARLIER_NAMES: Record<string, string> = { "Places per day": "Places per unit time", "Distance per day": "Distance per unit time" };

export function addReadyMadeModels(items: Item[], world: string): Item[] {
  const have = new Set(modelsIn(items, world).map((m) => EARLIER_NAMES[m.name] ?? m.name));
  const out = [...items];
  for (const m of READY_MADE) if (!have.has(m.name)) out.push({ ...structuredClone(m), key: newKey(out, world, "model", m.name), kind: "model", world });
  return out;
}

// --- A model's own checks ----------------------------------------------------------------------------

// Names every formula can read without an input: t (time since setting off, in units of time) and
// length (this stretch's length).
export const BUILT_IN: { name: string; about: string }[] = [
  { name: "t", about: "time since setting off" },
  { name: "length", about: "this stretch's length" },
];

// What's wrong with a model: a formula that can't be read, a name it reads that isn't an input, an
// input name that isn't a plain word.
export function modelProblems(model: Model): string[] {
  const out: string[] = [];
  const read = readFormula(model.rate);
  if (read.problem) out.push(`The formula: ${read.problem}.`);
  const known = new Set([...BUILT_IN.map((b) => b.name), ...model.inputs.map((i) => i.name)]);
  for (const name of read.formula ? namesIn(read.formula) : []) if (!known.has(name)) out.push(`The formula reads ${name}, which isn't an input: add it below.`);
  for (const i of model.inputs) if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(i.name)) out.push(`"${i.name}" can't be used in a formula: one word, letters, digits and _.`);
  return out;
}

// --- Working a journey out ---------------------------------------------------------------------------

// Where a value came from (§7's order: the first found wins; the card says which).
export type Source = "stretch" | "network" | "trip" | "transport" | "moved" | "connector" | "node" | "kind" | "place" | "default";
export const SOURCE_WORDS: Record<Source, string> = {
  stretch: "this stretch, on the journey",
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
export type InputValue = { input: string; value: number; from: Source; field?: string; holder?: string; parts?: string };
export type JourneyFlag = { level: Level; why: string; leg?: number };

// One section: a stretch of the route, from one place to the next.
export type Leg = {
  index: number; // its place in the legs
  route: number; // the route's stretch it's (part of): links[route]
  part?: number; // when that stretch is split at what sits on it: which part, from 0
  from: string; // place keys
  to: string;
  link?: Link;
  direction?: "from to" | "to from"; // travelling along the link's way, or against it
  model?: Model;
  length?: number; // in the connector's measure, if known
  wait: number; // time spent at `from` before setting off on it
  start?: number; // time set off on it
  end?: number; // time it's reached; absent: unknown
  inputs: InputValue[];
  rateText: string; // the formula read back with its values
  rate?: (t: number) => number; // how fast at t, as a share of the stretch per unit
  progressAt?: (t: number) => number; // how much of it is done at t (0 to 1)
};

export type JourneyResult = {
  legs: Leg[];
  arrivals: { place: string; time?: number }[]; // the first place at 0, then each place reached
  nodes: NodeWait[]; // each place set off from, with its wait and how it came
  end?: number; // when it reaches the last place
  flags: JourneyFlag[];
  unit: string; // always "unit time" (owner, 11 Dec: time in the world is for later; everything is per unit time)
  whole: boolean; // read at whole units (the trip model's steps)
};

const STEP = 1 / 256; // the slice of time a rate is worked out over (a power of two, so whole units fall on it)
const LIMIT = 10000; // units: a section not done by then never ends (a rate of 0)

export function workOutJourney(items: Item[], journey: Journey): JourneyResult {
  const flags: JourneyFlag[] = [];
  const tripModel = modelOf(items, journey.model);
  const unit = UNIT_TIME;
  const result: JourneyResult = { legs: [], arrivals: [], nodes: [], flags, unit, whole: tripModel?.steps === "whole" };
  if (journey.places.length < 2) {
    flags.push({ level: "info", why: journey.places.length ? "The route has one place: add where he goes next." : "No route yet." });
    if (journey.places[0]) result.arrivals.push({ place: journey.places[0], time: 0 });
    return result;
  }
  let now = 0;
  let known = true;
  result.arrivals.push({ place: journey.places[0], time: 0 });
  const sections = sectionsOf(items, journey, flags);
  sections.forEach((section, n) => {
    const leg = workOutLeg(items, journey, section, n, flags);
    const node = nodeWait(items, journey, section.from, n === 0, known ? now : undefined, flags, n);
    result.nodes.push(node);
    leg.wait = node.wait;
    if (known && leg.progressAt !== undefined) {
      leg.start = now + leg.wait;
      const took = timeToFinish(leg, leg.start);
      if (took === undefined) {
        flags.push({ level: "break", leg: n, why: `${nameOf(items, leg.from)} to ${nameOf(items, leg.to)}: never reached (the rate stays at 0 or below).` });
        known = false;
      } else {
        leg.end = took;
        now = took;
      }
    } else known = false;
    result.legs.push(leg);
    result.arrivals.push({ place: leg.to, time: known ? leg.end : undefined });
  });
  if (known) result.end = now;
  return result;
}

// --- Sections: the route's stretches, each split at what sits on it where asked (owner, 10 Dec) -------

// One section worked out: from one node to the next along links[route], over the share of the
// connector from `a` to `b` (0 to 1 in the way travelled); `skip`: what sits on it that's a node here.
export type Section = { route: number; part?: number; from: string; to: string; linkKey: string; a: number; b: number; skip: string[] };

export function sectionsOf(items: Item[], journey: Journey, flags: JourneyFlag[] = []): Section[] {
  const out: Section[] = [];
  for (let i = 0; i < journey.places.length - 1; i++) {
    const from = journey.places[i];
    const to = journey.places[i + 1];
    const linkKey = journey.links[i] ?? "";
    const link = items.find((x): x is Link => x.kind === "link" && x.key === linkKey);
    const split = link && (journey.splitAll || stretchOf(journey, link)?.split) ? splitPoints(items, link, from, flags) : [];
    if (split.length === 0) {
      out.push({ route: i, from, to, linkKey, a: 0, b: 1, skip: [] });
      continue;
    }
    const skip = split.map((p) => p.place);
    const marks = [{ place: from, at: 0 }, ...split, { place: to, at: 1 }];
    for (let k = 0; k < marks.length - 1; k++) out.push({ route: i, part: k, from: marks[k].place, to: marks[k + 1].place, linkKey, a: marks[k].at, b: marks[k + 1].at, skip });
  }
  return out;
}

// What sits on a connector with a known place on it, in the order met travelling from `from`.
export function splitPoints(items: Item[], link: Link, from: string, flags: JourneyFlag[] = []): { place: string; at: number }[] {
  const out: { place: string; at: number }[] = [];
  for (const s of sittersOnStretch(items, link.world, link)) {
    if (s.share === undefined) {
      flags.push({ level: "info", why: `${nameOf(items, s.place)} sits on ${nameOf(items, link.from)} – ${nameOf(items, link.to)}, but where on it isn't known: not split there.` });
      continue;
    }
    const at = link.from === from ? s.share : 1 - s.share;
    if (at > 0 && at < 1 && !out.some((o) => o.place === s.place)) out.push({ place: s.place, at });
  }
  return out.sort((x, y) => x.at - y.at);
}

// One section: its connector, model and inputs, and how its progress goes; flags for what's missing.
function workOutLeg(items: Item[], journey: Journey, section: Section, i: number, flags: JourneyFlag[]): Leg {
  const { from, to, linkKey } = section;
  const leg: Leg = { index: i, route: section.route, ...(section.part !== undefined ? { part: section.part } : {}), from, to, wait: 0, inputs: [], rateText: "" };
  const where = `${nameOf(items, from)} to ${nameOf(items, to)}`;
  const link = items.find((x): x is Link => x.kind === "link" && x.key === linkKey);
  if (!link) {
    flags.push({ level: "break", leg: i, why: `${where}: no connector chosen (a gap). He stops at ${nameOf(items, from)}.` });
    return leg;
  }
  leg.link = link;
  const ends = [journey.places[section.route], journey.places[section.route + 1]];
  if (!((link.from === ends[0] && link.to === ends[1]) || (link.from === ends[1] && link.to === ends[0]))) {
    flags.push({ level: "break", leg: i, why: `${where}: the connector chosen doesn't join them.` });
    return leg;
  }
  leg.direction = link.from === ends[0] ? "from to" : "to from";
  if (leg.direction === "to from" && linkKindAsRead(items, link.linkKind)?.direction === "one-way") {
    flags.push({ level: "warn", leg: i, why: `${where}: goes against the way the ${linkKindAsRead(items, link.linkKind)?.name ?? "connector"} runs.` });
  }
  const model = modelOf(items, stretchOf(journey, link)?.model ?? networkOf(items, journey, link)?.model ?? journey.model);
  if (!model) {
    flags.push({ level: "break", leg: i, why: `${where}: no model chosen.` });
    return leg;
  }
  if (model.measure === "wait") {
    flags.push({ level: "break", leg: i, why: `${where}: ${model.name} is a wait model (for stops), not one for travelling.` });
    return leg;
  }
  leg.model = model;
  const read = readFormula(model.rate);
  if (!read.formula) {
    flags.push({ level: "break", leg: i, why: `${where}: ${model.name}'s formula can't be read (${read.problem}).` });
    return leg;
  }
  // Length: given on the journey, else the connector's measuring field; a part of a split connector,
  // its share of it.
  const whole = lengthOf(items, journey, link);
  const share = section.b - section.a;
  const length = whole && share < 1 ? { ...whole, value: whole.value * share, parts: `${plain(whole.value)} × ${plain(share)} (this part of it)` } : whole;
  if (length) leg.inputs.push(length);
  leg.length = length?.value;
  if (model.measure === "length" && !length) {
    const has = characteristicNames(items, link);
    flags.push({ level: "break", leg: i, why: `${where}: no length. Fill in the connector's length (or tick the field that measures it on its network type), or give one on the journey for this stretch.${has.length ? ` The connector has: ${has.join(", ")}.` : " The connector has no fields filled in."}` });
    return leg;
  }
  for (const input of model.inputs) {
    const found = inputValue(items, journey, link, leg.direction, input, section.skip);
    if (found) leg.inputs.push(found);
    else if (namesIn(read.formula).includes(input.name)) {
      flags.push({ level: "break", leg: i, why: `${where}: no value for ${input.name} (give one on the journey, the transport, what's moved or the connector; or a default on ${model.name}).` });
      return leg;
    } else flags.push({ level: "info", leg: i, why: `${where}: no value for ${input.name} (not read by the formula).` });
  }
  for (const v of leg.inputs) if (v.from === "default") flags.push({ level: "info", leg: i, why: `${where}: ${v.input} ${plain(v.value)} assumed (${model.name}'s default).` });
  const values = Object.fromEntries(leg.inputs.map((v) => [v.input, v.value]));
  leg.rateText = readBack(model.rate, values);
  const need = model.measure === "length" ? leg.length! : 1;
  const formula = read.formula;
  const rate = (t: number) => workOut(formula, { ...values, t }) / need; // a share of the stretch per unit
  leg.progressAt = (t: number) => (leg.start === undefined || t <= leg.start ? 0 : Math.min(1, covered(rate, leg.start, t)));
  leg.rate = rate;
  return leg;
}

// When a stretch set off on at `start` is done (1 of it covered); undefined if never.
function timeToFinish(leg: Leg, start: number): number | undefined {
  const rate = leg.rate;
  if (!rate) return undefined;
  let t = start;
  let done = 0;
  while (t < start + LIMIT) {
    const next = nextStep(t);
    const r = Math.max(0, rate((t + next) / 2));
    if (Number.isNaN(r)) return undefined;
    if (done + r * (next - t) >= 1 - 1e-12) return t + (r > 0 ? (1 - done) / r : 0);
    done += r * (next - t);
    t = next;
  }
  return undefined;
}

// How much is covered between two times at this rate (a share per unit).
function covered(rate: (t: number) => number, from: number, to: number): number {
  let t = from;
  let done = 0;
  while (t < to) {
    const next = Math.min(to, nextStep(t));
    done += Math.max(0, rate((t + next) / 2)) * (next - t);
    t = next;
  }
  return done;
}

// The next slice boundary after t, so slices line up with whole units wherever a section starts.
function nextStep(t: number): number {
  return (Math.floor(t / STEP + 1e-9) + 1) * STEP;
}

// --- Where each value comes from (§7) -------------------------------------------------------------------

function modelOf(items: Item[], key: string | undefined): Model | undefined {
  return key ? items.find((i): i is Model => i.kind === "model" && i.key === key) : undefined;
}

function stretchOf(journey: Journey, link: Link) {
  return (journey.stretches ?? []).find((s) => s.link === link.key);
}

// The journey's settings for the network type of this connector (or a type it's a flavour of).
function networkOf(items: Item[], journey: Journey, link: Link) {
  return (journey.networks ?? []).find((n) => linkKindIs(items, link.linkKind, n.networkType));
}

function given(values: JourneyValue[] | undefined, input: string): number | undefined {
  const v = (values ?? []).find((x) => x.input === input);
  const n = v ? numberIn(v.value) : undefined;
  return n === undefined || Number.isNaN(n) ? undefined : n;
}

// A number on an item, by its field's name: its own value, else its preset's or template's
// (template-values.ts, owner 10 Dec).
function thingNumber(items: Item[], key: string | undefined, field: string): number | undefined {
  const thing = key ? items.find((i): i is Thing => i.kind === "thing" && i.key === key) : undefined;
  const v = thing ? valueByName(items, thing, field) : undefined;
  const n = v === undefined ? undefined : numberIn(v);
  return n === undefined || Number.isNaN(n) ? undefined : n;
}

// Field names match whatever their case or spacing ("Length" is length).
function same(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

// The transport for one stretch: its own, else its network type's, else the trip's (owner, 9 Dec: "each
// leg may have its own as well").
export function transportFor(items: Item[], journey: Journey, link: Link): string | undefined {
  return stretchOf(journey, link)?.transport || networkOf(items, journey, link)?.transport || journey.transport;
}

// --- A connector's characteristics (owner, 9 Dec: "feature fields FEED characteristics - if they don't
// exist they create them, else assume for now that they're additive if numeric. They aren't in and of
// themselves feeding the model") ------------------------------------------------------------------------

// A feature that feeds a stretch: one on the connector, or sitting along it (an entry or an item, on
// the connector or on a road it's a stretch of). `id` is what a stretch or node switches off; `key`,
// the feature, what a network type or item type switches off (owner, 10 Dec). `offBy`: where it was
// switched off.
export type StretchFeature = { id: string; key: string; name: string; where: string; values: { field: string; value: string }[]; off: boolean; offBy?: OffBy };
export type OffBy = "here" | "all here" | "network type" | "all on the network type" | "item type" | "all on the item type";

// What's switched off for one stretch or node: by id (here), by feature key (its network or item type),
// or all; `skip`: what sits on it that's a node of its own (a split), left out altogether.
export type FeaturesOff = { ids?: string[]; allHere?: boolean; keys?: string[]; allAbove?: boolean; above?: "network type" | "item type"; skip?: string[] };

// `keys`: the feature and what it's a flavour of (walls off takes a gatehouse with it).
function offReason(off: FeaturesOff, id: string, keys: string[]): OffBy | undefined {
  if (off.allHere) return "all here";
  if (off.ids?.includes(id)) return "here";
  const above = off.above ?? "network type";
  if (off.allAbove) return above === "network type" ? "all on the network type" : "all on the item type";
  if (keys.some((k) => off.keys?.includes(k))) return above;
  return undefined;
}

function asOff(off: FeaturesOff | string[]): FeaturesOff {
  return Array.isArray(off) ? { ids: off } : off;
}

export function featuresOnStretch(items: Item[], link: Link, offHere: FeaturesOff | string[] = []): StretchFeature[] {
  const off = asOff(offHere);
  const out: StretchFeature[] = [];
  const add = (id: string, key: string, name: string, where: string, values: { field: string; value: string }[]) => {
    if (out.some((f) => f.id === id)) return;
    const offBy = offReason(off, id, featureLineKeys(items, key));
    out.push({ id, key, name, where, values: values.filter((v) => v.value.trim() !== ""), off: !!offBy, ...(offBy ? { offBy } : {}) });
  };
  const fromHolder = (holder: string, where: string) => {
    for (const r of featuresOf(items, holder)) if (!r.off) add(`${holder}|${r.id}`, r.feature.key, r.name || r.copy || r.feature.name, where, r.values);
  };
  fromHolder(link.key, "on the connector");
  // What sits along it: entries and items on the connector itself, or placed on this stretch of a road.
  const sitters = new Set<string>();
  for (const e of link.along ?? []) sitters.add(alongKey(link.key, e.id));
  for (const whole of [...(link.partOf ?? []), ...(link.asThing ? [link.asThing] : [])]) {
    for (const m of measuresAlong(items, link.world, whole)) for (const sat of m.sitting) if (!sat.stretch || sat.stretch.key === link.key) if (sat.stretch || whole === link.asThing) sitters.add(sat.place);
  }
  for (const key of sitters) {
    if (off.skip?.includes(key)) continue; // a node of its own here
    if (isAlongKey(key)) {
      const entry = alongEntryOf(items, key);
      if (entry?.feature) add(key, entry.feature, alongName(items, key), "along it", alongFeatureValues(items, entry));
    } else fromHolder(key, `along it, at ${nameOf(items, key)}`);
  }
  return out;
}

// The features at a node (owner, 10 Dec: "each node should have the same treatment as each
// connection"): an item's, or the feature of an entry along a connector.
export function featuresAtNode(items: Item[], place: string, offHere: FeaturesOff | string[] = []): StretchFeature[] {
  const off = { above: "item type" as const, ...asOff(offHere) };
  const make = (id: string, key: string, name: string, where: string, values: { field: string; value: string }[]): StretchFeature => {
    const offBy = offReason(off, id, featureLineKeys(items, key));
    return { id, key, name, where, values: values.filter((v) => v.value.trim() !== ""), off: !!offBy, ...(offBy ? { offBy } : {}) };
  };
  if (isAlongKey(place)) {
    const entry = alongEntryOf(items, place);
    return entry?.feature ? [make(place, entry.feature, alongName(items, place), "here", alongFeatureValues(items, entry))] : [];
  }
  return featuresOf(items, place).filter((r) => !r.off).map((r) => make(`${place}|${r.id}`, r.feature.key, r.name || r.copy || r.feature.name, "here", r.values));
}

// One characteristic of a connector, as the journey reads it: its own value (or its item's), with what
// each feature feeding it adds (or the value it creates).
export type Characteristic = { name: string; value: string; number?: number; parts: { from: string; value: string }[] };

export function characteristicsOf(items: Item[], link: Link, direction: "from to" | "to from", offHere: FeaturesOff | string[] = []): Characteristic[] {
  const out: Characteristic[] = [];
  const base = baseAdder(out);
  const fields = link.fields ?? [];
  for (const f of fields.filter((x) => x.direction === direction)) base(f.field, f.value, "the connector");
  for (const f of fields.filter((x) => !x.direction)) base(f.field, f.value, "the connector");
  const item = link.asThing ? items.find((i): i is Thing => i.kind === "thing" && i.key === link.asThing) : undefined;
  for (const f of item?.fields ?? []) if (!f.of && !f.copy) base(f.field, f.value, "the connector's item");
  addFeatures(out, featuresOnStretch(items, link, offHere));
  return out;
}

// A node's characteristics (owner, 10 Dec: "features in general may be read"): its own fields (and its
// templates' and presets' values), with its features' fields feeding them as on a connector.
export function nodeCharacteristics(items: Item[], place: string, offHere: FeaturesOff | string[] = []): Characteristic[] {
  const out: Characteristic[] = [];
  const base = baseAdder(out);
  const thing = items.find((i): i is Thing => i.kind === "thing" && i.key === place);
  if (thing) {
    const features = new Set(items.filter((i) => i.kind === "feature").map((i) => i.key));
    for (const f of thing.fields) if (!f.copy && !(f.of && features.has(f.of))) base(f.field, f.value, "the place");
    for (const k of thing.kinds.flatMap((k) => kindLine(items, thing.world, k))) for (const f of k.fields) base(f.name, valueByName(items, thing, f.name) ?? "", "the place");
  }
  addFeatures(out, featuresAtNode(items, place, offHere));
  return out;
}

function baseAdder(out: Characteristic[]) {
  return (name: string, value: string, from: string) => {
    if (!value.trim() || out.some((c) => same(c.name, name))) return;
    const n = numberIn(value);
    out.push({ name, value, ...(n !== undefined && !Number.isNaN(n) ? { number: n } : {}), parts: [{ from, value }] });
  };
}

// Features feed characteristics: a field not there yet is made; a number adds to a number.
function addFeatures(out: Characteristic[], features: StretchFeature[]): void {
  for (const feature of features) {
    if (feature.off) continue;
    for (const v of feature.values) {
      const there = out.find((c) => same(c.name, v.field));
      const n = numberIn(v.value);
      const isNumber = n !== undefined && !Number.isNaN(n);
      if (!there) out.push({ name: v.field, value: v.value, ...(isNumber ? { number: n } : {}), parts: [{ from: feature.name, value: v.value }] });
      else if (isNumber && there.number !== undefined) {
        there.number += n;
        there.value = plain(there.number);
        there.parts.push({ from: feature.name, value: v.value });
      }
    }
  }
}

// How a characteristic was made, in words: "10 (the connector) + 2 (Rest house)".
export function partsWords(c: Characteristic): string {
  return c.parts.map((p) => `${p.value} (${p.from})`).join(" + ");
}

// What's switched off on one stretch for this journey: its own, and its network type's (owner, 10 Dec).
export function offOnStretch(items: Item[], journey: Journey, link: Link, skip: string[] = []): FeaturesOff {
  const own = stretchOf(journey, link);
  const network = networkOf(items, journey, link);
  return { ids: own?.featuresOff ?? [], allHere: !!own?.allOff, keys: network?.featuresOff ?? [], allAbove: !!network?.allOff, above: "network type", skip };
}

function connectorNumber(items: Item[], journey: Journey, link: Link, direction: "from to" | "to from", field: string, skip: string[] = []): { value: number; parts: string } | undefined {
  const c = characteristicsOf(items, link, direction, offOnStretch(items, journey, link, skip)).find((x) => same(x.name, field));
  return c?.number === undefined ? undefined : { value: c.number, parts: partsWords(c) };
}

// One input's value for one stretch: the first found of the stretch, its network type, the trip, the
// transport (this stretch's), what's moved, the connector's characteristics (this way first), the
// model's default.
export function inputValue(items: Item[], journey: Journey, link: Link, direction: "from to" | "to from", input: ModelInput, skip: string[] = []): InputValue | undefined {
  const fields = readsOf(input);
  const transport = transportFor(items, journey, link);
  let parts: string | undefined;
  let field = fields[0];
  // The first of the fields it reads found on this holder (owner, 10 Dec: "Moving pace and walking pace").
  const firstOf = (read: (f: string) => number | undefined): number | undefined => {
    for (const f of fields) {
      const n = read(f);
      if (n !== undefined) return (field = f), n;
    }
    return undefined;
  };
  const levels: [Source, () => number | undefined][] = [
    ["stretch", () => given(stretchOf(journey, link)?.values, input.name)],
    ["network", () => given(networkOf(items, journey, link)?.values, input.name)],
    ["trip", () => given(journey.values, input.name)],
    ["transport", () => firstOf((f) => thingNumber(items, transport, f))],
    ["moved", () => firstOf((f) => thingNumber(items, journey.what, f))],
    ["connector", () => firstOf((f) => {
      const c = connectorNumber(items, journey, link, direction, f, skip);
      parts = c?.parts;
      return c?.value;
    })],
    ["default", () => (input.default === undefined ? undefined : numberOrUndefined(input.default))],
  ];
  for (const [from, read] of levels) {
    const value = read();
    if (value === undefined) continue;
    const holder = from === "transport" ? transport : from === "moved" ? journey.what : undefined;
    return { input: input.name, value, from, ...(from === "transport" || from === "moved" || from === "connector" ? { field } : {}), ...(holder ? { holder } : {}), ...(from === "connector" && parts ? { parts } : {}) };
  }
  return undefined;
}

// The fields an input reads, in order: those named, else a field of its own name.
export function readsOf(input: ModelInput): string[] {
  const named = readsNamed(input);
  return named.length ? named : [input.name];
}

// The field names typed in an input's reads box. A model saved before reads took several (10 Dec) has one
// name as plain text: read as a list of one (saved items aren't upgraded as they load).
export function readsNamed(input: ModelInput): string[] {
  const stored: unknown = input.reads;
  const list = typeof stored === "string" ? [stored] : Array.isArray(stored) ? stored : [];
  return list.filter((r): r is string => typeof r === "string").map((r) => r.trim()).filter(Boolean);
}

function numberOrUndefined(text: string): number | undefined {
  const n = numberIn(text);
  return n === undefined || Number.isNaN(n) ? undefined : n;
}

// A stretch's length: given on the journey (this stretch, its network type), else the connector's
// characteristic ticked "measures position" on its network type, else one called length, distance or
// miles (any case); else its length worked out along a road it's a stretch of.
function lengthOf(items: Item[], journey: Journey, link: Link): InputValue | undefined {
  for (const [from, values] of [["stretch", stretchOf(journey, link)?.values], ["network", networkOf(items, journey, link)?.values]] as const) {
    const n = given(values, "length");
    if (n !== undefined) return { input: "length", value: n, from };
  }
  const ticked = (linkKindAsRead(items, link.linkKind)?.fields ?? []).filter((f) => f.measures).map((f) => f.name);
  for (const field of [...ticked, "length", "distance", "miles"]) {
    const c = connectorNumber(items, journey, link, "from to", field);
    if (c) return { input: "length", value: c.value, from: "connector", field, parts: c.parts };
  }
  for (const road of link.partOf ?? []) {
    for (const m of measuresAlong(items, link.world, road)) {
      const v = m.lengths.get(link.key)?.value;
      if (v !== undefined) return { input: "length", value: v, from: "connector", field: m.field, parts: `${plain(v)} (worked out along ${nameOf(items, road)})` };
    }
  }
  return undefined;
}

// What a connector has, for a flag saying no length was found.
export function characteristicNames(items: Item[], link: Link): string[] {
  return characteristicsOf(items, link, "from to").map((c) => c.name);
}

// --- Nodes: each place set off from, with its wait (owner, 10 Dec) -------------------------------------
// "an overall wait (overrides), [else the] sum of waits from components (may be different fields on
// different features, effectively may be a model of its own), features in general may be read": a
// wait given on the node (or its item type) wins; else a wait model, reading the node's characteristics.
// Not at the last place (nothing sets off from it); a wait model not at the first (setting off).

export type NodeWait = {
  place: string;
  index: number; // the leg that sets off from it
  wait: number;
  how: "given here" | "given on its item type" | "worked out" | "none";
  model?: Model;
  inputs: InputValue[];
  rateText: string;
};

// The journey's settings for a node's item type: the first of its templates (or the templates they're
// flavours of, nearest first) that has some.
export function kindSettingsFor(items: Item[], journey: Journey, place: string) {
  const thing = items.find((i): i is Thing => i.kind === "thing" && i.key === place);
  if (!thing) return undefined;
  for (const k of thing.kinds.flatMap((k) => kindLine(items, thing.world, k))) {
    const own = (journey.kinds ?? []).find((x) => x.kind === k.key);
    if (own) return own;
  }
  return undefined;
}

// What's switched off at one node: its own, and its item type's.
export function offAtNode(items: Item[], journey: Journey, place: string): FeaturesOff {
  const own = (journey.stops ?? []).find((s) => s.place === place);
  const kind = kindSettingsFor(items, journey, place);
  return { ids: own?.featuresOff ?? [], allHere: !!own?.allOff, keys: kind?.featuresOff ?? [], allAbove: !!kind?.allOff, above: "item type" };
}

function nodeWait(items: Item[], journey: Journey, place: string, first: boolean, arrived: number | undefined, flags: JourneyFlag[], index: number): NodeWait {
  const out: NodeWait = { place, index, wait: 0, how: "none", inputs: [], rateText: "" };
  const own = (journey.stops ?? []).find((s) => s.place === place);
  const kind = kindSettingsFor(items, journey, place);
  for (const [text, how] of [[own?.wait, "given here"], [kind?.wait, "given on its item type"]] as const) {
    if (!text?.trim()) continue;
    const n = numberIn(text);
    if (n === undefined || Number.isNaN(n) || n < 0) {
      flags.push({ level: "warn", leg: index, why: `${nameOf(items, place)}: a wait of "${text}" isn't a number: taken as none.` });
      return out;
    }
    return { ...out, wait: n, how };
  }
  if (first) return out;
  const model = modelOf(items, own?.model ?? kind?.model ?? journey.waitModel);
  if (!model) return out;
  out.model = model;
  const read = readFormula(model.rate);
  if (!read.formula) {
    flags.push({ level: "warn", leg: index, why: `${nameOf(items, place)}: ${model.name}'s formula can't be read (${read.problem}): no wait taken.` });
    return out;
  }
  const off = offAtNode(items, journey, place);
  for (const input of model.inputs) {
    const found = nodeInput(items, journey, place, off, input);
    if (found) out.inputs.push(found);
    else if (namesIn(read.formula).includes(input.name)) {
      flags.push({ level: "warn", leg: index, why: `${nameOf(items, place)}: no value for ${input.name} (give one on the journey, the place or its features; or a default on ${model.name}): no wait taken.` });
      return out;
    }
  }
  const values = Object.fromEntries(out.inputs.map((v) => [v.input, v.value]));
  out.rateText = readBack(model.rate, values);
  if (arrived === undefined) return out;
  const wait = workOut(read.formula, { ...values, t: arrived, length: 0 });
  if (!Number.isFinite(wait) || wait < 0) {
    flags.push({ level: "warn", leg: index, why: `${nameOf(items, place)}: ${model.name} gives a wait of ${plain(wait)}: taken as none.` });
    return out;
  }
  return { ...out, wait, how: "worked out" };
}

// One input of a wait model at a node: the node, its item type, the trip, the transport, what's moved,
// the place's characteristics (its own fields and its features'), the model's default.
function nodeInput(items: Item[], journey: Journey, place: string, off: FeaturesOff, input: ModelInput): InputValue | undefined {
  const fields = readsOf(input);
  const own = (journey.stops ?? []).find((s) => s.place === place);
  const kind = kindSettingsFor(items, journey, place);
  for (const [from, values] of [["node", own?.values], ["kind", kind?.values], ["trip", journey.values]] as const) {
    const n = given(values, input.name);
    if (n !== undefined) return { input: input.name, value: n, from };
  }
  for (const [from, holder] of [["transport", journey.transport], ["moved", journey.what]] as const) {
    for (const f of fields) {
      const n = thingNumber(items, holder, f);
      if (n !== undefined) return { input: input.name, value: n, from, field: f, holder: holder! };
    }
  }
  const chars = nodeCharacteristics(items, place, off);
  for (const f of fields) {
    const c = chars.find((x) => same(x.name, f));
    if (c?.number !== undefined) return { input: input.name, value: c.number, from: "place", field: f, ...(c.parts.length > 1 ? { parts: partsWords(c) } : {}) };
  }
  const d = input.default === undefined ? undefined : numberOrUndefined(input.default);
  return d === undefined ? undefined : { input: input.name, value: d, from: "default" };
}

function nameOf(items: Item[], key: string): string {
  return routeName(items, key);
}

// A node's name: an item's, or an entry along a connector's (The Bell).
export function routeName(items: Item[], key: string): string {
  if (isAlongKey(key)) return alongName(items, key);
  return items.find((i) => i.key === key)?.name ?? key;
}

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
  if (result.legs.length === 0) return { text: `At ${nameOf(items, first)}.`, at: first, state: "before" };
  for (const leg of result.legs) {
    if (leg.start === undefined || leg.end === undefined) return { text: `Not known after ${nameOf(items, leg.from)}.`, leg: leg.index, state: "unknown" };
    if (t <= leg.start) return { text: `At ${nameOf(items, leg.from)}${leg.index === 0 && t <= 0 ? ", setting off" : ", waiting"}.`, at: leg.from, state: leg.index === 0 && t <= 0 ? "before" : "waiting" };
    if (t < leg.end) {
      const share = leg.progressAt!(t);
      return { text: `${along(leg, share)} from ${nameOf(items, leg.from)} towards ${nameOf(items, leg.to)}.`, leg: leg.index, share, state: "on the way" };
    }
  }
  const last = result.legs[result.legs.length - 1];
  return { text: `At ${nameOf(items, last.to)}: arrived ${timeWords(result, result.end!)}.`, at: last.to, state: "arrived" };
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
export const UNIT_TIME = "unit time";

// --- Building a route (owner, 9 Dec: "selected on a diagram showing the networks … built from
// diagrams. The route is nodes plus edges.") ----------------------------------------------------------

// The connectors joining two places (any network type, or only these), either way round.
export function connectorsBetween(items: Item[], world: string, a: string, b: string, kinds?: string[]): Link[] {
  return plainLinksBetween(items, world, a, b).filter((l) => !kinds || kinds.includes(l.linkKind));
}

// A route through places in order (tapped on the Diagram): between each two, the connector joining
// them (of the network types shown, if any is), else none (a gap, flagged).
export function routeFromPlaces(items: Item[], world: string, places: string[], kinds?: string[]): { places: string[]; links: string[] } {
  const links = places.slice(1).map((to, i) => {
    const between = connectorsBetween(items, world, places[i], to, kinds);
    return (between[0] ?? connectorsBetween(items, world, places[i], to)[0])?.key ?? "";
  });
  return { places, links };
}

// A route along connectors in order (tapped on the Diagram, or a road's stretches): the places are
// read off their ends. Where two in a row don't meet, a gap is left between them.
export function routeFromLinks(items: Item[], linkKeys: string[], start?: string): { places: string[]; links: string[] } {
  const links = linkKeys.map((k) => items.find((i): i is Link => i.kind === "link" && i.key === k)).filter((l): l is Link => !!l);
  if (links.length === 0) return { places: start ? [start] : [], links: [] };
  const meets = (l: Link, k: string) => l.from === k || l.to === k;
  // Where it starts: the given place, else the first connector's end that the second doesn't touch.
  const first = links[0];
  let at = start && meets(first, start) ? start : links[1] && meets(links[1], first.from) && !meets(links[1], first.to) ? first.to : first.from;
  const places = [at];
  const keys: string[] = [];
  for (const l of links) {
    if (!meets(l, at)) {
      // A gap: jump to this connector's nearer end (the one the next touches stays the far end).
      const next = links[links.indexOf(l) + 1];
      const near = next && meets(next, l.from) && !meets(next, l.to) ? l.to : l.from;
      places.push(near);
      keys.push("");
      at = near;
    }
    at = l.from === at ? l.to : l.from;
    places.push(at);
    keys.push(l.key);
  }
  return { places, links: keys };
}

// A route along a road (a link container): its stretches end to end, as the road reads.
export function routeFromRoad(items: Item[], world: string, road: string): { places: string[]; links: string[] } {
  const run = alongLinks(items, world, road).pieces[0]?.runs[0];
  return run ? { places: run.points, links: run.links.map((l) => l.key) } : { places: [], links: [] };
}

// The same route walked the other way.
export function reversedRoute(route: { places: string[]; links: string[] }): { places: string[]; links: string[] } {
  return { places: [...route.places].reverse(), links: [...route.links].reverse() };
}
