// Positions along a road or a stretch, and the values derived from them (owner, 1 Dec).
//
// A place sits on a road (a link container) or on one stretch (a link made a world item) by an ordinary
// link to it with `measuredFrom` set: the item it's measured from (an end, a place on it, or another
// item sitting on it). How far is in the link's own fields. Nothing is named in code: any field kept
// the same both ways is measured along, matched by its exact name on the stretches ("distance" on the
// sitting link lines up with "distance" on the stretches). A field with the same name on the road item
// (or on a stretch's item) states its length, so a missing stretch can be triangulated.
//
// Derived each time, never stored:
//   - each point's place along the road, from where it reads (Reads from), per field;
//   - the road's length, when every stretch has one; one missing stretch from a stated length;
//   - where a sitting item is: which stretch, how far in, how far from the stretch's other end. A
//     position exactly where two stretches meet is on the earlier one, at its end (owner: "round down");
//   - from another item on it, or from either end: measured away from that end (the far end counts
//     back); from a point in the middle, in the road's reading direction.
// Flags (levels as `flagsIn`, kinds.ts): past the end, or lengths that disagree (yellow); a position
// that can't be placed for want of lengths, or a value that isn't a number (information).
// Each-way fields (speed up and down) aren't used here yet (owner, 1 Dec).
// Design: design/world-structure.md §4 (measured positions; linear referencing; non-specific over
// distance). The fair-share rule for missing lengths (order.md §4.5) is a stand-in for calculations,
// never a derived length (owner, 1 Dec).

import type { Item, Link, Thing } from "../items/items";
import { alongLinks, linkValue, type Run } from "./links";
import { linksIn } from "./world";

export type Level = "break" | "warn" | "info";
export type Flag = { level: Level; why: string; link?: Link; item?: string };

// One item sitting on a road or stretch, for one field.
export type Sitting = {
  link: Link; // the sitting link (place → road or stretch item)
  place: string;
  field: string;
  value?: number; // as stored, from measuredFrom
  at?: number; // along the whole, from where it reads
  stretch?: Link; // the stretch it's on
  into?: number; // from the stretch's earlier end (in reading order)
  left?: number; // to the stretch's later end
  start?: string; // the stretch's earlier end
  finish?: string; // the stretch's later end
  flag?: Flag;
};

// One field along one road or stretch.
export type Measure = {
  field: string;
  points: Map<string, number | undefined>; // each point along it, from where it reads
  lengths: Map<string, { value?: number; derived: boolean }>; // each stretch (link key)
  length?: number; // the whole, when it follows
  stated?: number; // the whole, as stated on its item
  sitting: Sitting[];
  flags: Flag[];
};

// --- Reading values ----------------------------------------------------------------------------------

// A value's leading number ("12 miles" → 12); undefined when blank; NaN when it isn't a number.
export function numberIn(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const m = value.match(/^\s*(-?\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : NaN;
}

function thingOf(items: Item[], key: string): Thing | undefined {
  return items.find((i): i is Thing => i.kind === "thing" && i.key === key);
}

function nameOf(items: Item[], key: string): string {
  return thingOf(items, key)?.name ?? key;
}

function thingValue(items: Item[], key: string, field: string): string {
  return thingOf(items, key)?.fields.find((f) => f.field === field)?.value ?? "";
}

// The links sitting on an item: links to it with `measuredFrom` set.
export function sittingLinks(items: Item[], world: string, whole: string): Link[] {
  return linksIn(items, world).filter((l) => l.to === whole && l.measuredFrom !== undefined);
}

// The links an item is sitting on from (place → road or stretch).
export function sitsOn(items: Item[], world: string, place: string): Link[] {
  return linksIn(items, world).filter((l) => l.from === place && l.measuredFrom !== undefined);
}

// The fields measured along an item: both-ways fields on its stretches and on what sits on it,
// in the order first met.
export function fieldsAlong(items: Item[], world: string, whole: string): string[] {
  const stretches = stretchesOf(items, world, whole);
  const sitting = [...sittingLinks(items, world, whole), ...stretches.flatMap((l) => (l.asThing ? sittingLinks(items, world, l.asThing) : []))];
  const names: string[] = [];
  for (const l of [...stretches, ...sitting]) for (const f of l.fields ?? []) if (!f.direction && !names.includes(f.field)) names.push(f.field);
  return names;
}

// --- The whole: a road, or one stretch --------------------------------------------------------------

// The stretches of a road, or the one link a stretch's item stands for.
function stretchesOf(items: Item[], world: string, whole: string): Link[] {
  const parts = linksIn(items, world).filter((l) => !!l.partOf?.includes(whole));
  if (parts.length) return parts;
  const stood = linksIn(items, world).find((l) => l.asThing === whole);
  return stood ? [stood] : [];
}

// Its runs, walked from where it reads: a road's pieces (only the first piece if there's a gap); a
// stretch's item: the stretch from its from end.
function runsOf(items: Item[], world: string, whole: string): { runs: Run[]; gap: boolean } {
  const parts = linksIn(items, world).filter((l) => !!l.partOf?.includes(whole));
  if (parts.length) {
    const along = alongLinks(items, world, whole);
    return { runs: along.pieces[0]?.runs ?? [], gap: along.pieces.length > 1 };
  }
  const stood = linksIn(items, world).find((l) => l.asThing === whole);
  return { runs: stood ? [{ links: [stood], points: [stood.from, stood.to] }] : [], gap: false };
}

// Whether an item is a whole things can sit on: it holds stretches, or stands for one.
export function canSitOn(items: Item[], world: string, whole: string): boolean {
  return stretchesOf(items, world, whole).length > 0;
}

// --- Deriving ----------------------------------------------------------------------------------------

// Everything derived along one road or stretch, one Measure per field.
export function measuresAlong(items: Item[], world: string, whole: string): Measure[] {
  return fieldsAlong(items, world, whole).map((field) => measureOne(items, world, whole, field));
}

function measureOne(items: Item[], world: string, whole: string, field: string): Measure {
  const { runs, gap } = runsOf(items, world, whole);
  const flags: Flag[] = [];
  const lengths = stretchLengths(items, world, whole, field, runs, gap, flags);
  const points = pointPositions(runs, lengths);
  const all = runs.flatMap((r) => r.links);
  const known = all.every((l) => lengths.get(l.key)?.value !== undefined);
  const length = !gap && all.length && known ? all.reduce((n, l) => n + lengths.get(l.key)!.value!, 0) : undefined;
  const statedRaw = numberIn(thingValue(items, whole, field));
  const stated = statedRaw !== undefined && !Number.isNaN(statedRaw) ? statedRaw : undefined;
  const wholeName = nameOf(items, whole);
  if (stated !== undefined && length !== undefined && Math.abs(stated - length) > 1e-9 && !all.some((l) => lengths.get(l.key)?.derived)) {
    flags.push({ level: "warn", item: whole, why: `${wholeName}: ${field} is ${stated}, but its stretches add up to ${length}` });
  }
  const measure: Measure = { field, points, lengths, length: length ?? stated, stated, sitting: [], flags };
  measure.sitting = sittingAlong(items, world, whole, field, runs, measure);
  for (const s of measure.sitting) if (s.flag) flags.push(s.flag);
  return measure;
}

// Each stretch's length: its own value, else its item's field of the same name; one missing stretch
// is triangulated from the whole's stated length.
function stretchLengths(items: Item[], world: string, whole: string, field: string, runs: Run[], gap: boolean, flags: Flag[]): Map<string, { value?: number; derived: boolean }> {
  const out = new Map<string, { value?: number; derived: boolean }>();
  for (const l of runs.flatMap((r) => r.links)) {
    const own = numberIn(linkValue(l, field));
    const onItem = l.asThing ? numberIn(thingValue(items, l.asThing, field)) : undefined;
    if (Number.isNaN(own) || Number.isNaN(onItem)) flags.push({ level: "info", link: l, why: `${titleOf(items, l)}: ${field} isn't a number` });
    const value = own !== undefined && !Number.isNaN(own) ? own : onItem !== undefined && !Number.isNaN(onItem) ? onItem : undefined;
    if (own !== undefined && onItem !== undefined && !Number.isNaN(own) && !Number.isNaN(onItem) && own !== onItem) {
      flags.push({ level: "warn", link: l, why: `${titleOf(items, l)}: ${field} is ${own} on the link but ${onItem} on its item` });
    }
    out.set(l.key, { value, derived: false });
  }
  const stated = numberIn(thingValue(items, whole, field));
  const missing = [...out.entries()].filter(([, v]) => v.value === undefined);
  if (!gap && stated !== undefined && !Number.isNaN(stated) && missing.length === 1 && out.size > 1) {
    const rest = [...out.values()].reduce((n, v) => n + (v.value ?? 0), 0);
    if (stated - rest >= 0) out.set(missing[0][0], { value: stated - rest, derived: true });
    else flags.push({ level: "warn", item: whole, why: `${nameOf(items, whole)}: ${field} is ${stated}, but its stretches already add up to ${rest}` });
  }
  return out;
}

// Each point's place along the runs, from the first run's start; unknown past a stretch with no length.
function pointPositions(runs: Run[], lengths: Map<string, { value?: number }>): Map<string, number | undefined> {
  const at = new Map<string, number | undefined>();
  runs.forEach((run, n) => {
    let here = n === 0 ? 0 : at.get(run.points[0]);
    if (!at.has(run.points[0])) at.set(run.points[0], here);
    run.links.forEach((l, i) => {
      const len = lengths.get(l.key)?.value;
      here = here !== undefined && len !== undefined ? here + len : undefined;
      if (!at.has(run.points[i + 1])) at.set(run.points[i + 1], here);
    });
  });
  return at;
}

// Where each item sitting on the whole (or on one of its stretches' items) is.
function sittingAlong(items: Item[], world: string, whole: string, field: string, runs: Run[], m: Measure): Sitting[] {
  const own = sittingLinks(items, world, whole);
  const out = new Map<string, Sitting>();
  const busy = new Set<string>();
  const ends = runs.length ? { first: runs[0].points[0], last: runs[0].points[runs[0].points.length - 1] } : undefined;

  // A place's position: from a point on the whole, or from another item sitting on it.
  const placeOf = (link: Link): Sitting => {
    const done = out.get(link.key);
    if (done) return done;
    const raw = numberIn(linkValue(link, field));
    const s: Sitting = { link, place: link.from, field };
    if (Number.isNaN(raw)) s.flag = { level: "info", link, why: `${nameOf(items, link.from)}: ${field} isn't a number` };
    else s.value = raw;
    const ref = link.measuredFrom ?? "";
    if (s.value !== undefined && !s.flag) {
      busy.add(link.key);
      let base: number | undefined;
      let back = false;
      if (m.points.has(ref)) {
        base = m.points.get(ref);
        back = !!ends && ref === ends.last && ref !== ends.first;
      } else {
        const other = own.find((l) => l.from === ref && !busy.has(l.key));
        base = other ? placeOf(other).at : undefined;
      }
      busy.delete(link.key);
      if (!thingOf(items, ref)) s.flag = { level: "break", link, why: `${nameOf(items, link.from)} is measured from an item that isn't there` };
      else if (!m.points.has(ref) && !own.some((l) => l.from === ref)) s.flag = { level: "warn", link, why: `${nameOf(items, link.from)} is measured from ${nameOf(items, ref)}, which isn't on ${nameOf(items, whole)}` };
      else if (base === undefined) s.flag = { level: "info", link, why: `${nameOf(items, link.from)} can't be placed on ${nameOf(items, whole)}: ${field} is missing before it` };
      else s.at = base + (back ? -s.value : s.value);
    }
    if (s.at !== undefined) placeOnStretch(items, whole, s, runs, m);
    out.set(link.key, s);
    return s;
  };
  for (const l of own) placeOf(l);

  // Items sitting on one of a road's stretches (on its own item): placed on the stretch, then along the road.
  const stretchSitters: Sitting[] = [];
  for (const run of runs) {
    run.links.forEach((l, i) => {
      if (!l.asThing || l.asThing === whole) return;
      const local = measureOne(items, world, l.asThing, field);
      for (const s of local.sitting) {
        const startAt = m.points.get(run.points[i]);
        const forwards = run.points[i] === l.from;
        const len = m.lengths.get(l.key)?.value;
        const into = s.at === undefined ? undefined : forwards ? s.at : len !== undefined ? len - s.at : undefined;
        const at = startAt !== undefined && into !== undefined ? startAt + into : undefined;
        stretchSitters.push({ ...s, at, stretch: l, start: run.points[i], finish: run.points[i + 1], into, left: len !== undefined && into !== undefined ? len - into : undefined });
      }
    });
  }
  return [...out.values(), ...stretchSitters];
}

// Which stretch a position falls on (where two meet: the earlier, at its end), and how far in.
function placeOnStretch(items: Item[], whole: string, s: Sitting, runs: Run[], m: Measure): void {
  const at = s.at!;
  const total = m.length;
  if (at < 0 || (total !== undefined && at > total + 1e-9)) {
    const length = total !== undefined ? `, but it's ${total} long` : "";
    s.flag = { level: "warn", link: s.link, why: `${nameOf(items, s.place)} is past the end of ${nameOf(items, whole)}: ${s.field} ${s.value} from ${nameOf(items, s.link.measuredFrom ?? "")}${length}` };
    return;
  }
  const ordered = [...runs].sort((a, b) => Number(b.points.includes(s.link.measuredFrom ?? "")) - Number(a.points.includes(s.link.measuredFrom ?? "")));
  for (const run of ordered) {
    for (let i = 0; i < run.links.length; i++) {
      const a = m.points.get(run.points[i]);
      const b = m.points.get(run.points[i + 1]);
      if (a === undefined) break;
      if (b === undefined) {
        // An open stretch: on it only if it's the last stretch and nothing is known past it.
        if (at > a && i === run.links.length - 1) Object.assign(s, { stretch: run.links[i], start: run.points[i], finish: run.points[i + 1], into: at - a });
        break;
      }
      if ((at > a || (at === a && i === 0)) && at <= b + 1e-9) {
        Object.assign(s, { stretch: run.links[i], start: run.points[i], finish: run.points[i + 1], into: at - a, left: b - at });
        return;
      }
    }
    if (s.stretch) return;
  }
  if (!s.stretch) s.flag = { level: "info", link: s.link, why: `${nameOf(items, s.place)} can't be placed on a stretch of ${nameOf(items, whole)}: ${s.field} is missing on the way` };
}

function titleOf(items: Item[], l: Link): string {
  return `${nameOf(items, l.from)} – ${nameOf(items, l.to)}`;
}

// --- For the world-wide flags and the Diagram -----------------------------------------------------

// Every road or stretch item in the world that has stretches and fields to measure.
function wholesIn(items: Item[], world: string): string[] {
  const links = linksIn(items, world);
  const roads = new Set(links.flatMap((l) => l.partOf ?? []));
  for (const l of links) if (l.measuredFrom !== undefined) roads.add(l.to);
  return [...roads].filter((k) => canSitOn(items, world, k));
}

// The flags from positions and lengths, and gaps in roads (information), world-wide.
export function positionFlags(items: Item[], world: string): Flag[] {
  const out: Flag[] = [];
  const seen = new Set<string>();
  for (const whole of wholesIn(items, world)) {
    if (linksIn(items, world).some((l) => l.partOf?.includes(whole)) && alongLinks(items, world, whole).pieces.length > 1) {
      out.push({ level: "info", item: whole, why: `${nameOf(items, whole)} has a gap: its stretches don't all join up` });
    }
    for (const m of measuresAlong(items, world, whole)) {
      for (const f of m.flags) {
        const id = `${f.link?.key ?? f.item}|${f.why}`;
        if (!seen.has(id)) out.push(f);
        seen.add(id);
      }
    }
  }
  for (const l of linksIn(items, world)) {
    if (l.measuredFrom === undefined || canSitOn(items, world, l.to)) continue;
    out.push({ level: "warn", link: l, why: `${nameOf(items, l.from)} is measured along ${nameOf(items, l.to)}, which has no stretches` });
  }
  return out;
}

// For the Diagram: items sitting on a stretch, each with its share of the way from the stretch's
// from end (0–1), or undefined when that can't be derived. Read from the first field that places it.
export function sittersOnStretch(items: Item[], world: string, stretch: Link): { place: string; share?: number; link: Link }[] {
  const wholes = [...(stretch.partOf ?? []), ...(stretch.asThing ? [stretch.asThing] : [])];
  const found = new Map<string, { place: string; share?: number; link: Link }>();
  for (const whole of wholes) {
    for (const m of measuresAlong(items, world, whole)) {
      for (const s of m.sitting) {
        if (s.stretch?.key !== stretch.key) continue;
        const len = m.lengths.get(stretch.key)?.value;
        const fromStart = s.into;
        const share = len && fromStart !== undefined ? (s.start === stretch.from ? fromStart / len : 1 - fromStart / len) : undefined;
        const had = found.get(s.link.key);
        if (!had || (had.share === undefined && share !== undefined)) found.set(s.link.key, { place: s.place, share, link: s.link });
      }
    }
    // On a stretch's own item with no position derived: still on this stretch.
    if (whole === stretch.asThing) for (const l of sittingLinks(items, world, whole)) if (!found.has(l.key)) found.set(l.key, { place: l.from, link: l });
  }
  return [...found.values()];
}

// For the Diagram: items on a road with no stretch derived (shown by the road's name).
export function sittersOffStretch(items: Item[], world: string, whole: string): { place: string; link: Link }[] {
  const placed = new Set<string>();
  for (const m of measuresAlong(items, world, whole)) for (const s of m.sitting) if (s.stretch) placed.add(s.link.key);
  return sittingLinks(items, world, whole).filter((l) => !placed.has(l.key)).map((l) => ({ place: l.from, link: l }));
}

// --- For the cards -----------------------------------------------------------------------------------

// What a position can be measured from: the points along the whole, in order, then items sitting on it.
export function measuringPoints(items: Item[], world: string, whole: string): string[] {
  const { runs } = runsOf(items, world, whole);
  const points = [...new Set(runs.flatMap((r) => r.points))];
  const sitters = sittingLinks(items, world, whole).map((l) => l.from).filter((k) => !points.includes(k));
  return [...points, ...sitters];
}

// The end it reads from: the first point (Reads from, or an end by name).
export function readsFrom(items: Item[], world: string, whole: string): string | undefined {
  return runsOf(items, world, whole).runs[0]?.points[0];
}

// Where one sitting link is, per field (its own whole's derivation).
export function placedLink(items: Item[], world: string, link: Link): Sitting[] {
  return measuresAlong(items, world, link.to).flatMap((m) => m.sitting.filter((s) => s.link.key === link.key));
}
