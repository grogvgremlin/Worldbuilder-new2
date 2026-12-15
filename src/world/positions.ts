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
// What sits along a connector without being an item (along.ts; owner, 7 Dec) is read here as a stand-in
// sitting link, so it's placed, flagged and drawn as an item sitting there would be. A single connection
// can be sat on too: its whole is the link's own key, one stretch long.
// Design: design/world-structure.md §4 (measured positions; linear referencing; non-specific over
// distance). The fair-share rule for missing lengths (order.md §4.5) is a stand-in for calculations,
// never a derived length (owner, 1 Dec).

import type { AlongEnd, Item, Link } from "../items/items";
import { alongLinks, linkValue, makeLinkAThing, type Run } from "./links";
import { linksIn } from "./world";
import { alongEntryOf, alongHolder, alongKey, alongName, alongOf, endOf, isAlongKey, isRange, NEXT } from "./along";
import { linkKindAsRead } from "./kinds";
import { thingOf, linkOf, rememberedFor } from "./lookups";

export type Level = "break" | "warn" | "info";
export type Flag = { level: Level; why: string; link?: Link; item?: string; similar?: string[] }; // similar: identical items, all of them

// One item sitting on a road or stretch, for one field.
export type Sitting = {
  link: Link; // the sitting link (place → road or stretch item)
  place: string;
  field: string;
  value?: number; // as stored, from measuredFrom: a distance
  share?: number; // or a share of the way (0.5), from measuredFrom to `toward`
  toward?: string; // the item it's measured towards (as stored, or the default end)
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
  spans: SpanEnd[]; // where each span along it ends
  flags: Flag[];
};

// Where a range along a whole ends (owner, 13 Dec). `at`: along the whole, from where it reads; `share`: a
// share of the way from `ref` towards `toward` (no lengths known); `to`: the anchor it's at, when it's at
// one; `kept`: an anchor was taken away, so it's where it last was.
export type SpanEnd = { key: string; field: string; to?: string; ref?: string; at?: number; share?: number; toward?: string; kept?: boolean; flag?: Flag };

// --- Reading values ----------------------------------------------------------------------------------

// A position's value (owner, 1 Dec): "50%" and "1/2" are always a share of the way; a plain number is
// a distance, or a share when the position's fraction box is ticked. Blank: undefined; else NaN.
function positionValue(value: string, fraction: boolean): { distance?: number; share?: number } | undefined {
  if (!value.trim()) return undefined;
  const percent = value.match(/^\s*(\d+(?:\.\d+)?)\s*%/);
  if (percent) return { share: Number(percent[1]) / 100 };
  const ratio = value.match(/^\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
  if (ratio && Number(ratio[2]) > 0) return { share: Number(ratio[1]) / Number(ratio[2]) };
  const n = numberIn(value);
  if (n === undefined) return undefined;
  if (Number.isNaN(n)) return { distance: NaN };
  return fraction ? { share: n } : { distance: n };
}

// The same, for reading a value as a number: undefined both when blank and when it isn't a number.
export function numberOf(value: string | undefined): number | undefined {
  const n = value === undefined ? undefined : numberIn(value);
  return n === undefined || Number.isNaN(n) ? undefined : n;
}

// A value's leading number ("12 miles" → 12); undefined when blank; NaN when it isn't a number.
export function numberIn(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const m = value.match(/^\s*(-?\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : NaN;
}

function nameOf(items: Item[], key: string): string {
  if (isAlongKey(key)) return alongName(items, key);
  const link = linkOf(items, key);
  if (link) return titleOf(items, link); // a single connection as a whole (owner's screenshot, 7 Dec)
  return thingOf(items, key)?.name ?? key;
}

function thingValue(items: Item[], key: string, field: string): string {
  return thingOf(items, key)?.fields.find((f) => f.field === field)?.value ?? "";
}

// The links sitting on an item: links to it with `measuredFrom` set.
export function sittingLinks(items: Item[], world: string, whole: string): Link[] {
  return [...linksIn(items, world).filter((l) => l.to === whole && l.measuredFrom !== undefined), ...standIns(items, world, whole)];
}

// The entries along a whole, each as a sitting link from its own key (along.ts). One with no point to
// measure from is measured from where the whole reads from.
function standIns(items: Item[], world: string, whole: string): Link[] {
  const entries = alongOf(items, whole);
  if (!entries.length) return [];
  const holder = alongHolder(items, whole);
  const start = runsOf(items, world, whole).runs[0]?.points[0];
  return entries.map((e) => {
    const key = alongKey(holder, e.id);
    // A range with nothing at its start (no anchor, no distance) is centred on the middle (sittingAlong);
    // anything else blank is measured from the first end.
    const free = !e.measuredFrom && isRange(items, e) && !(e.fields ?? []).some((v) => v.value.trim());
    const link = { key, kind: "link", world, linkKind: "", from: key, to: whole, ...(free ? {} : { measuredFrom: e.measuredFrom ?? start ?? "" }) } as Link;
    if (e.towards) link.towards = e.towards;
    if (e.fraction) link.fraction = true;
    if (e.lost) (link as Link & { lost?: string }).lost = e.lost;
    if (e.fields?.length) link.fields = e.fields;
    return link;
  });
}

// A single connection as a whole (owner, 7 Dec): its own key.
function linkWhole(items: Item[], world: string, whole: string): Link | undefined {
  return linksIn(items, world).find((l) => l.key === whole);
}

// The links an item is sitting on from (place → road or stretch).
export function sitsOn(items: Item[], world: string, place: string): Link[] {
  return linksIn(items, world).filter((l) => l.from === place && l.measuredFrom !== undefined);
}

// The fields measured along an item: those its stretches' network types tick as measuring a position
// (owner, 7 Dec), in order; with none ticked, any field kept the same both ways on its stretches and on
// what sits on it, in the order first met (1 Dec).
export function fieldsAlong(items: Item[], world: string, whole: string): string[] {
  const stretches = stretchesOf(items, world, whole);
  const ticked = measuringFields(items, stretches);
  if (ticked.length) return ticked;
  const sitting = [...sittingLinks(items, world, whole), ...stretches.flatMap((l) => (l.asThing ? sittingLinks(items, world, l.asThing) : []))];
  const names: string[] = [];
  for (const l of [...stretches, ...sitting]) for (const f of l.fields ?? []) if (!f.direction && !names.includes(f.field)) names.push(f.field);
  return names;
}

// The fields ticked "measures position" on the network types of these stretches (flavours read their
// parents'), each once.
function measuringFields(items: Item[], stretches: Link[]): string[] {
  const names: string[] = [];
  for (const kind of new Set(stretches.map((l) => l.linkKind))) {
    for (const f of linkKindAsRead(items, kind)?.fields ?? []) if (f.measures && !f.byDirection && !names.includes(f.name)) names.push(f.name);
  }
  return names;
}

// --- The whole: a road, or one stretch --------------------------------------------------------------

// The stretches of a road, or the one link a stretch's item stands for.
function stretchesOf(items: Item[], world: string, whole: string): Link[] {
  const single = linkWhole(items, world, whole);
  if (single) return [single];
  const parts = linksIn(items, world).filter((l) => !!l.partOf?.includes(whole));
  if (parts.length) return parts;
  const stood = linksIn(items, world).find((l) => l.asThing === whole);
  return stood ? [stood] : [];
}

// Its runs, walked from where it reads: a road's pieces (only the first piece if there's a gap); a
// stretch's item: the stretch from its from end.
function runsOf(items: Item[], world: string, whole: string): { runs: Run[]; gap: boolean } {
  const single = linkWhole(items, world, whole);
  if (single) return { runs: [{ links: [single], points: [single.from, single.to] }], gap: false };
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
  // Once per list of items (large worlds, 13 Dec).
  return rememberedFor(items, `measures along|${world}|${whole}`, () => Object.freeze(measuresWorkedOut(items, world, whole)) as Measure[]);
}

function measuresWorkedOut(items: Item[], world: string, whole: string): Measure[] {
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
  const stated = numberOf(thingValue(items, whole, field));
  const wholeName = nameOf(items, whole);
  if (stated !== undefined && length !== undefined && Math.abs(stated - length) > 1e-9 && !all.some((l) => lengths.get(l.key)?.derived)) {
    flags.push({ level: "warn", item: whole, why: `${wholeName}: ${field} is ${stated}, but its stretches add up to ${length}` });
  }
  const measure: Measure = { field, points, lengths, length: length ?? stated, stated, sitting: [], spans: [], flags };
  measure.sitting = sittingAlong(items, world, whole, field, runs, measure);
  for (const s of measure.sitting) if (s.flag) flags.push(s.flag);
  for (const s of measure.spans) if (s.flag) flags.push(s.flag);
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

  // A place's position: from a point on the whole, or from another item sitting on it; towards another
  // item on it (or, blank, inward from an end, else the reading direction); a distance or a share.
  const positionOf = (key: string): number | undefined => {
    if (m.points.has(key)) return m.points.get(key);
    const other = own.find((l) => l.from === key && !busy.has(l.key));
    return other ? placeOf(other).at : undefined;
  };
  const isOn = (key: string) => m.points.has(key) || own.some((l) => l.from === key);
  const order = [...m.points.keys()];
  // The next point along after one, in the way the whole reads (owner, 13 Dec: "rel to the next node").
  const nextPoint = (key: string): string | undefined => {
    const here = positionOf(key);
    if (here !== undefined) {
      let best: [string, number] | undefined;
      for (const [k, v] of m.points) if (v !== undefined && v > here + 1e-9 && (!best || v < best[1])) best = [k, v];
      if (best) return best[0];
    }
    const i = order.indexOf(key);
    return i >= 0 ? order[i + 1] : undefined;
  };
  // A range that can't be placed acts over the whole connection it starts on: yellow, so it isn't silent
  // (owner, 15 Dec: "Agreed, yellow flag, whole connection"). A point that can't be placed is information.
  const unplaced = (link: Link, why: string): Flag =>
    sitsAsRange(items, link) ? { level: "warn", link, why: `${why}: it acts over the whole connection it starts on` } : { level: "info", link, why };
  // A range whose start has no anchor sits centred on the middle of the whole (owner, 15 Dec: "If there's no
  // anchor then arrange around the middle of the connection"): 4 miles on a 10-mile road runs 3 to 7, a
  // share likewise of the whole. Its length is its end's, measured from its own start; with its end
  // anchored elsewhere, it starts at the middle. Undefined when the whole's length isn't known.
  const centred = (link: Link): { start: number; length: number } | undefined => {
    const stored = rangeEndOf(items, link);
    if (!stored || !ends) return undefined;
    const [a, b] = [positionOf(ends.first), positionOf(ends.last)];
    if (a === undefined || b === undefined) return undefined;
    const mid = (a + b) / 2;
    if (stored.from && stored.from !== link.from) return { start: mid, length: 0 };
    const v = positionValue((stored.fields ?? []).find((x) => x.field === field && !x.direction)?.value ?? "", !!stored.fraction);
    const length = v?.distance !== undefined ? v.distance : v?.share !== undefined ? v.share * Math.abs(b - a) : 0;
    if (!Number.isFinite(length)) return undefined;
    return { start: mid - length / 2, length };
  };
  const placeOf = (link: Link): Sitting => {
    const done = out.get(link.key);
    if (done) return done;
    const s: Sitting = { link, place: link.from, field };
    if (!link.measuredFrom && sitsAsRange(items, link)) {
      const c = centred(link);
      if (c) {
        s.at = c.start;
        placeOnStretch(items, whole, s, runs, m);
      } else s.flag = unplaced(link, `${nameOf(items, link.from)} has no anchor, and where the middle of ${nameOf(items, whole)} is isn't known by ${field}`);
      out.set(link.key, s);
      return s;
    }
    const parsed = positionValue(linkValue(link, field), !!link.fraction);
    const ref = link.measuredFrom ?? "";
    const back = !!ends && ref === ends.last && ref !== ends.first;
    const toward = link.towards ?? (back ? ends?.first : ends?.last);
    s.toward = toward;
    if (parsed && Number.isNaN(parsed.distance)) s.flag = { level: "info", link, why: `${nameOf(items, link.from)}: ${field} isn't a number` };
    else if (parsed) {
      s.value = parsed.distance;
      s.share = parsed.share;
      busy.add(link.key);
      const base = positionOf(ref);
      const target = toward && toward !== ref ? positionOf(toward) : undefined;
      busy.delete(link.key);
      // Which way: towards the item; with numbers unknown, by the order of the points.
      const ahead = toward === undefined || toward === ref ? !back : target !== undefined && base !== undefined ? target >= base : order.indexOf(toward) >= order.indexOf(ref);
      const who = nameOf(items, link.from);
      if (!thingOf(items, ref) && !isAlongKey(ref)) s.flag = { level: "break", link, why: `${who} is measured from an item that isn't there` };
      else if (!isOn(ref)) s.flag = { level: "warn", link, why: `${who} is measured from ${nameOf(items, ref)}, which isn't on ${nameOf(items, whole)}` };
      else if (link.towards && !isOn(link.towards)) s.flag = { level: "warn", link, why: `${who} is measured towards ${nameOf(items, link.towards)}, which isn't on ${nameOf(items, whole)}` };
      else if (s.share !== undefined) {
        if (base !== undefined && target !== undefined) s.at = base + s.share * (target - base);
        else if (shareOnOneStretch(s, ref, toward, runs)) {
          // between the two ends of one stretch: on it, that share of the way, whatever its length
          // (owner, 1 Dec: "halfway … is halfway, whatever the miles"; 7 Dec: 35% with no length)
        } else s.flag = unplaced(link, `${who} can't be placed on ${nameOf(items, whole)} by ${field}: lengths are missing between ${nameOf(items, ref)} and ${nameOf(items, toward ?? "")}`);
      } else if (base === undefined) s.flag = unplaced(link, `${who} can't be placed on ${nameOf(items, whole)}: ${field} is missing before it`);
      else s.at = base + (ahead ? s.value! : -s.value!);
      // Away from it instead (a range's end, owner 13 Dec: "the same distance from the bridge as it is from the node").
      if ((link as Link & { away?: boolean }).away && s.at !== undefined && base !== undefined) s.at = 2 * base - s.at;
    }
    if (s.at !== undefined) placeOnStretch(items, whole, s, runs, m);
    // Its anchor gone with nothing to re-anchor it by (owner, 15 Dec: "past where the ford was, flagged").
    const lost = (link as Link & { lost?: string }).lost;
    if (lost) s.flag = { level: "warn", link, why: `${nameOf(items, link.from)} is ${lost}: choose what it's measured from (or give the lengths), and it's placed again` };
    out.set(link.key, s);
    return s;
  };
  for (const l of own) placeOf(l);

  // Where each range ends (owner, 13 Dec): placed as a point is, from an anchor (blank: its own start),
  // towards or away from another (or the next point along), by a distance or a share (blank: at the
  // anchor). It follows its anchors; one taken away, it's where it last was (kept), flagged.
  // An item's range is on its sitting link (keyed by it); an entry's on its stand-in.
  for (const start of own) {
    const stored = rangeEndOf(items, start);
    if (!stored) continue;
    const key = start.key;
    const self = start.from;
    const who = nameOf(items, self);
    const end: SpanEnd = { key, field };
    const from = stored.from || self;
    const towards = stored.towards === NEXT ? nextPoint(from) : stored.towards;
    const gone = [stored.from, stored.towards === NEXT ? undefined : stored.towards].find((a) => a && !isOn(a));
    if (gone) {
      const kept = numberOf(stored.kept?.find((v) => v.field === field)?.value);
      end.at = kept;
      end.kept = true;
      end.flag = { level: "warn", link: start, why: `${who}'s end was measured ${stored.from === gone ? "from" : "towards"} something that isn't on ${nameOf(items, whole)} any more: it ends ${kept === undefined ? "nowhere known" : "where it was"} (choose what it's measured from again)` };
    } else if (!start.measuredFrom && (!stored.from || stored.from === self)) {
      // Centred on the middle (no anchor at its start): it ends its length on from its start.
      const c = centred(start);
      const at = c ? c.start + c.length : undefined;
      if (at !== undefined) end.at = at;
      end.ref = self;
    } else if (!(stored.fields ?? []).some((v) => v.field === field && !v.direction && v.value.trim())) {
      // At the anchor itself.
      end.to = from === self ? undefined : from;
      end.ref = from;
      busy.add(key);
      end.at = positionOf(from);
      busy.delete(key);
      if (from !== self && end.at === undefined) end.flag = { level: "info", link: start, why: `${who} runs to ${nameOf(items, from)}, but where that is isn't known by ${field}` };
    } else {
      const at = { ...start, key: `${key}|to`, measuredFrom: from, towards, fields: stored.fields, fraction: stored.fraction, away: stored.away } as Link;
      if (!towards) delete at.towards;
      if (!stored.fraction) delete at.fraction;
      const placed = placeOf(at);
      out.delete(at.key);
      Object.assign(end, { at: placed.at, share: placed.share, toward: placed.toward, ref: from });
      if (placed.flag) end.flag = { ...placed.flag, link: start, why: `${placed.flag.why} (where it ends)` };
    }
    m.spans.push(end);
  }

  // Items sitting on one of a road's stretches (on its own item): placed on the stretch, then along the road.
  const stretchSitters: Sitting[] = [];
  for (const run of runs) {
    run.links.forEach((l, i) => {
      // a stretch's item, or a plain stretch with things along it (owner, 7 Dec)
      const sub = l.asThing ?? (alongOf(items, l.key).length ? l.key : undefined);
      if (!sub || sub === whole || l.key === whole) return;
      const local = measureOne(items, world, sub, field);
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

// A share of the way between the two ends of one stretch, with no lengths known: on that stretch, its
// ends in reading order. True when it is.
function shareOnOneStretch(s: Sitting, ref: string, toward: string | undefined, runs: Run[]): boolean {
  for (const run of runs) {
    for (let i = 0; i < run.links.length; i++) {
      const [a, b] = [run.points[i], run.points[i + 1]];
      if ((ref === a && toward === b) || (ref === b && toward === a)) {
        Object.assign(s, { stretch: run.links[i], start: a, finish: b });
        return true;
      }
    }
  }
  return false;
}

// Which stretch a position falls on (where two meet: the earlier, at its end), and how far in.
function placeOnStretch(items: Item[], whole: string, s: Sitting, runs: Run[], m: Measure): void {
  const at = s.at!;
  const total = m.length;
  if (at < 0 || (total !== undefined && at > total + 1e-9)) {
    const length = total !== undefined ? `, but it's ${total} long` : "";
    s.flag = { level: "warn", link: s.link, why: `${nameOf(items, s.place)} is past the end of ${nameOf(items, whole)}: ${s.field} ${linkValue(s.link, s.field)} from ${nameOf(items, s.link.measuredFrom ?? "")}${length}` };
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
  for (const l of links) if (l.along?.length) roads.add(l.asThing ?? l.key);
  for (const i of items) if (i.kind === "thing" && i.world === world && i.along?.length) roads.add(i.key);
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
  const own = stretch.asThing ?? (stretch.along?.length ? stretch.key : undefined); // its item, or itself with things along it
  const wholes = [...(stretch.partOf ?? []), ...(own ? [own] : [])];
  const found = new Map<string, { place: string; share?: number; link: Link }>();
  for (const whole of wholes) {
    for (const m of measuresAlong(items, world, whole)) {
      for (const s of m.sitting) {
        if (s.stretch?.key !== stretch.key) continue;
        const len = m.lengths.get(stretch.key)?.value;
        const fromStart = s.into;
        const byLength = len && fromStart !== undefined ? (s.start === stretch.from ? fromStart / len : 1 - fromStart / len) : undefined;
        const byShare = fromStart === undefined && s.share !== undefined ? (s.link.measuredFrom === stretch.from ? s.share : 1 - s.share) : undefined;
        const share = byLength ?? byShare;
        const had = found.get(s.link.key);
        if (!had || (had.share === undefined && share !== undefined)) found.set(s.link.key, { place: s.place, share, link: s.link });
      }
      // A share of the way between this stretch's two ends places it with no lengths known (owner, 1 Dec:
      // halfway between the mill and Heideck is halfway, whatever the miles).
      for (const s of m.sitting) {
        if (s.stretch || s.share === undefined || found.has(s.link.key)) continue;
        const ends = [s.link.measuredFrom, s.toward];
        if (ends[0] === stretch.from && ends[1] === stretch.to) found.set(s.link.key, { place: s.place, share: s.share, link: s.link });
        else if (ends[0] === stretch.to && ends[1] === stretch.from) found.set(s.link.key, { place: s.place, share: 1 - s.share, link: s.link });
      }
    }
    // On a stretch's own item with no position derived: still on this stretch.
    if (whole === own) for (const l of sittingLinks(items, world, whole)) if (!found.has(l.key)) found.set(l.key, { place: l.from, link: l });
  }
  return [...found.values()];
}

// The part of one stretch a span covers (owner, 13 Dec), as shares from the stretch's from end (0 to 1):
// null when it doesn't reach this stretch (or isn't a span); undefined when where it runs isn't known.
// `back`: it runs from the stretch's far end towards its near one (to the Diagram: which side "beside" is).
export function spanOnStretch(items: Item[], world: string, stretch: Link, key: string): { from: number; to: number; back?: true } | null | undefined {
  let unknown = false;
  for (const whole of [stretch.asThing ?? stretch.key, ...(stretch.partOf ?? [])]) {
    if (!canSitOn(items, world, whole)) continue;
    for (const m of measuresAlong(items, world, whole)) {
      const end = m.spans.find((x) => x.key === key);
      const start = end && m.sitting.find((x) => x.link.key === key);
      if (!end || !start) continue;
      const [pa, pb] = [m.points.get(stretch.from), m.points.get(stretch.to)];
      let shares: [number, number] | undefined;
      if (start.at !== undefined && end.at !== undefined && pa !== undefined && pb !== undefined && pa !== pb) {
        shares = [(start.at - pa) / (pb - pa), (end.at - pa) / (pb - pa)];
      } else if (start.share !== undefined) {
        // No lengths: a share of the way between this stretch's two ends, its end the same way or at an end.
        const ref = start.link.measuredFrom;
        const back = ref === stretch.to && start.toward === stretch.from;
        if (back || (ref === stretch.from && start.toward === stretch.to)) {
          const e = end.share !== undefined && end.ref === ref && end.toward === start.toward ? end.share : end.to === start.toward ? 1 : end.to === ref ? 0 : undefined;
          if (e !== undefined) shares = back ? [1 - start.share, 1 - e] : [start.share, e];
        }
      }
      if (!shares) {
        unknown = true;
        continue;
      }
      const [lo, hi] = [Math.min(...shares), Math.max(...shares)];
      if (hi <= 1e-9 || lo >= 1 - 1e-9 || hi - lo < 1e-12) return null;
      return { from: Math.max(0, lo), to: Math.min(1, hi), ...(shares[0] > shares[1] ? { back: true as const } : {}) };
    }
  }
  return unknown ? undefined : null;
}

// The ranges to draw on these connections: by connection, each range's part of it. One
// whose ends aren't known isn't drawn (owner, 13 Dec: "If it's over the whole connection then don't draw
// it"), nor one that covers the whole of every connection it's on ("The related case is the same - don't
// draw"). One with an end somewhere is drawn on every connection it's on, so it shows no gaps.
export function rangesToDraw(items: Item[], world: string, stretches: Link[]): Map<string, Map<string, { from: number; to: number; back?: true }>> {
  const found: { link: string; key: string; span: { from: number; to: number; back?: true } }[] = [];
  const withEnds = new Set<string>();
  for (const l of stretches) {
    for (const key of spansNear(items, l)) {
      const span = spanOnStretch(items, world, l, key);
      if (!span) continue;
      found.push({ link: l.key, key, span });
      if (span.from > 1e-9 || span.to < 1 - 1e-9) withEnds.add(key);
    }
  }
  const out = new Map<string, Map<string, { from: number; to: number; back?: true }>>();
  for (const f of found) if (withEnds.has(f.key)) out.set(f.link, (out.get(f.link) ?? new Map()).set(f.key, f.span));
  return out;
}

// The spans along a stretch, or along a road it's a stretch of (their along keys): what may reach it.
export function spansNear(items: Item[], stretch: Link): string[] {
  const out: string[] = [];
  for (const whole of [stretch.asThing ?? stretch.key, ...(stretch.partOf ?? [])]) {
    const holder = alongHolder(items, whole);
    for (const e of alongOf(items, whole)) if (isRange(items, e)) out.push(alongKey(holder, e.id));
    for (const l of linksIn(items, stretch.world)) if (l.to === whole && l.range && l.measuredFrom !== undefined) out.push(l.key);
  }
  return [...new Set(out)];
}

// A range's end as stored, from its sitting link: an item's own (owner, 13 Dec: the marsh as an item), or
// the entry's it stands in for; undefined when it sits as a point.
export function rangeEndOf(items: Item[], link: Link): AlongEnd | undefined {
  if (isAlongKey(link.key)) {
    const entry = alongEntryOf(items, link.key);
    return entry && isRange(items, entry) ? endOf(entry, link.measuredFrom) : undefined;
  }
  return link.range ? (link.rangeEnd ?? {}) : undefined;
}

// Whether something sitting along (its sitting link) is beside it, not on it (owner, 13 Dec: the marsh
// beside the causeway): its features don't act on the way, and it's never a stop.
export function sitsBeside(items: Item[], link: Link): boolean {
  if (isAlongKey(link.key)) return !!alongEntryOf(items, link.key)?.beside;
  return !!link.beside;
}

// Whether something sitting along (its sitting link) is a range: never a stop, in the background.
export function sitsAsRange(items: Item[], link: Link): boolean {
  return rangeEndOf(items, link) !== undefined;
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

// Where a position on a road falls on one stretch (owner, 1 Dec: "ask whether to make the placement on
// the container or the individual connectors"): that stretch and the position as it would be there, or
// null when it doesn't resolve to one.
export function stretchFor(items: Item[], world: string, link: Link): Sitting | null {
  if (!linksIn(items, world).some((l) => l.partOf?.includes(link.to))) return null; // not on a road
  return placedLink(items, world, link).find((s) => s.stretch && s.into !== undefined && !s.flag) ?? null;
}

// Moves a position from the road onto the stretch it falls on: the stretch becomes a world item (of the
// road's kinds) if it isn't one; the position is then measured from the stretch's earlier end towards
// its later one, by how far in, per field that places it. Fields that don't place it are dropped.
export function moveToStretch(items: Item[], world: string, key: string): { items: Item[]; problem?: string } {
  const link = linksIn(items, world).find((l) => l.key === key);
  const s = link ? stretchFor(items, world, link) : null;
  if (!link || !s?.stretch) return { items, problem: "it doesn't fall on one stretch" };
  let out = items;
  let item = s.stretch.asThing;
  if (!item) {
    const made = makeLinkAThing(out, world, s.stretch.key, thingOf(items, link.to)?.kinds ?? []);
    if (made.problem) return { items, problem: made.problem };
    out = made.items;
    item = made.thing!;
  }
  const placed = placedLink(items, world, link).filter((p) => p.stretch?.key === s.stretch!.key && p.into !== undefined);
  const fields = (link.fields ?? []).filter((f) => f.direction || placed.some((p) => p.field === f.field) || !fieldsAlong(items, world, link.to).includes(f.field));
  const moved: Link = {
    ...link,
    to: item,
    measuredFrom: s.start,
    towards: s.finish,
    fields: fields.map((f) => {
      const p = placed.find((x) => x.field === f.field && !f.direction);
      return p ? { field: f.field, value: String(Math.round(p.into! * 1000) / 1000) } : f;
    }),
  };
  delete moved.fraction;
  if (!moved.fields?.length) delete moved.fields;
  return { items: out.map((i) => (i.key === key ? moved : i)) };
}

// The way a blank Towards measures (owner, 1 Dec): inward from an end, else towards the far end.
export function defaultTowards(items: Item[], world: string, whole: string, from: string): string | undefined {
  const run = runsOf(items, world, whole).runs[0];
  if (!run) return undefined;
  const first = run.points[0];
  const last = run.points[run.points.length - 1];
  return from === last && from !== first ? first : last;
}
