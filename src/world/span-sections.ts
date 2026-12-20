// Spans as sections (owner, 15 Dec: "Hide it behind a tick box for all and per connection? 'Show spans'
// gives a collapsible box"; "The parts don't add stops, arrivals or waits - unless set... treat it as any
// other section please. Unticked settings do apply, flag a yellow at an appropriately visible point if there
// are any changes so things aren't entirely silent. The ticks only declutter not deactivate.").
//
// A span with settings of its own on a journey cuts its leg at its ends: the part inside it is a section
// read with the span's settings over the leg's (model, values, transport, features off). Its ends aren't
// stops, arrivals or waits unless the span says so (`stop`, or a `wait` at its start). A span with no
// settings cuts nothing: its features act by position as before (spans.ts, journey-inputs.ts).

import type { Item, Journey, Link } from "../items/items";
import { isAlongKey } from "./along";
import { linkOf } from "./lookups";
import { spanOnStretch, spansNear } from "./positions";
import { routeName } from "./routes";
import { anyFeatureModels, spanHasModels } from "./feature-models";
import { anyBlocks, spanHasBlock } from "./blocks";
import type { Section } from "./journeys";

export type SpanSetting = NonNullable<Journey["spans"]>[number];

const EPS = 1e-9;

// Whether a span's entry on the journey sets anything.
export function spanHasSettings(s: SpanSetting | undefined): boolean {
  if (!s) return false;
  return !!(s.model || s.values?.length || s.featuresOff?.length || s.allOff || s.transport || s.stop || s.wait?.trim() || s.until?.trim());
}

// The journey's entry for one span on one leg's connector.
export function spanSettingOf(journey: Journey, link: string, span: string): SpanSetting | undefined {
  return (journey.spans ?? []).find((s) => s.link === link && s.span === span);
}

// Whether a leg's spans are shown (the leg's own tick, else the journey's).
export function spansShown(journey: Journey, link: string): boolean {
  return (journey.stretches ?? []).find((s) => s.link === link)?.showSpans ?? !!journey.showSpans;
}

// Where a span is named on the route: an entry by its key; an item sitting as a range, by the item.
function spanPlace(items: Item[], key: string): string {
  if (isAlongKey(key)) return key;
  return linkOf(items, key)?.from ?? key;
}

export function spanName(items: Item[], key: string): string {
  return routeName(items, spanPlace(items, key));
}

// The spans along a connector, each with where it runs on it in the way travelled from `from` (0 to 1,
// clipped to the connector); those whose position can't be worked out are left out.
export function spansAlong(items: Item[], link: Link, from: string): { key: string; a: number; b: number }[] {
  const out: { key: string; a: number; b: number }[] = [];
  for (const key of spansNear(items, link)) {
    const s = spanOnStretch(items, link.world, link, key);
    if (!s) continue;
    const lo = Math.min(s.from, s.to);
    const hi = Math.max(s.from, s.to);
    const [a, b] = link.from === from ? [lo, hi] : [1 - hi, 1 - lo];
    const ca = Math.max(0, a);
    const cb = Math.min(1, b);
    if (cb - ca > EPS) out.push({ key, a: ca, b: cb });
  }
  return out.sort((x, y) => x.a - y.a);
}

// The sections cut where a span with settings of its own starts and ends.
// A span whose feature names a model cuts too (owner, 15 Dec: a feature's model is used whilst inside it).
export function cutAtSpans(items: Item[], journey: Journey, sections: Section[]): Section[] {
  if (!(journey.spans ?? []).some(spanHasSettings) && !anyFeatureModels(items) && !anyBlocks(items)) return sections;
  const out: Section[] = [];
  for (const section of sections) {
    const link = section.crossing ? undefined : linkOf(items, section.linkKey);
    const set = link ? spansAlong(items, link, journey.places[section.route]).filter((s) => spanHasSettings(spanSettingOf(journey, link.key, s.key)) || spanHasModels(items, s.key) || spanHasBlock(items, s.key)) : [];
    const cuts = [...new Set(set.flatMap((s) => [s.a, s.b]))].filter((x) => x > section.a + EPS && x < section.b - EPS).sort((x, y) => x - y);
    if (cuts.length === 0) {
      // Wholly inside one span (or none): read with its settings, no cut.
      const inside = set.find((x) => x.a <= section.a + EPS && section.b - EPS <= x.b);
      out.push(inside ? { ...section, span: inside.key } : section);
      continue;
    }
    const marks = [section.a, ...cuts, section.b];
    for (let k = 0; k < marks.length - 1; k++) {
      const [a, b] = [marks[k], marks[k + 1]];
      const mid = (a + b) / 2;
      // The span it's in: the one started latest, where they overlap.
      const inside = set.filter((s) => s.a <= mid && mid < s.b).sort((x, y) => y.a - x.a)[0];
      const startsAt = (x: number) => set.find((s) => Math.abs(s.a - x) < EPS);
      const endsAt = (x: number) => set.find((s) => Math.abs(s.b - x) < EPS);
      const fromCut = k > 0;
      const toCut = k < marks.length - 2;
      const mark = (x: number) => (startsAt(x) ?? endsAt(x))!.key;
      const fromKey = fromCut ? mark(a) : undefined;
      const toKey = toCut ? mark(b) : undefined;
      // A stop where a span starts, when the span says so.
      const stopAt = (x: number) => {
        const s = startsAt(x);
        const own = s && spanSettingOf(journey, link!.key, s.key);
        return !!own && (!!own.stop || !!own.wait?.trim() || !!own.until?.trim());
      };
      out.push({
        ...section,
        part: k,
        a,
        b,
        from: fromKey ? spanPlace(items, fromKey) : section.from,
        to: toKey ? spanPlace(items, toKey) : section.to,
        ...(inside ? { span: inside.key } : {}),
        ...(fromKey ? { cutFrom: fromKey, ...(stopAt(a) ? { stopFrom: true } : {}) } : {}),
        ...(toKey ? { cutTo: toKey, ...(stopAt(b) ? { stopTo: true } : {}) } : {}),
      });
    }
  }
  // Parts numbered again along each connector, where a split one was cut further.
  return renumber(out);
}

export function renumber(sections: Section[]): Section[] {
  const count = new Map<number, number>();
  for (const s of sections) if (!s.crossing) count.set(s.route, (count.get(s.route) ?? 0) + 1);
  const at = new Map<number, number>();
  return sections.map((s) => {
    if (s.crossing || (count.get(s.route) ?? 0) < 2) return s;
    const k = at.get(s.route) ?? 0;
    at.set(s.route, k + 1);
    return { ...s, part: k };
  });
}

// The journey as a span's section reads it: the span's settings over its leg's.
export function spanJourney(journey: Journey, link: string, span: string): Journey {
  const own = spanSettingOf(journey, link, span);
  if (!spanHasSettings(own)) return journey;
  const stretch = (journey.stretches ?? []).find((s) => s.link === link) ?? { link };
  const values = [...(stretch.values ?? []).filter((v) => !(own!.values ?? []).some((x) => x.input === v.input)), ...(own!.values ?? [])];
  const merged = {
    ...stretch,
    ...(own!.model ? { model: own!.model, setup: undefined } : {}),
    ...(values.length ? { values } : {}),
    ...(own!.transport ? { transport: own!.transport } : {}),
    ...(own!.featuresOff?.length ? { featuresOff: [...new Set([...(stretch.featuresOff ?? []), ...own!.featuresOff])] } : {}),
    ...(own!.allOff ? { allOff: true } : {}),
  };
  return { ...journey, stretches: [...(journey.stretches ?? []).filter((s) => s.link !== link), merged] };
}
