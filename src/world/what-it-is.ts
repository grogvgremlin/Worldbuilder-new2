// What something is, for a formula's "who is what" (owner, 20 Dec: "Name who then is, with here"; build log
// "20 Dec: waits until, blocks, and conditions on what something is", point 3). `traveller` is what the
// event moves, `transport` what carries it on that leg (the stretch's, else its network type's, else the
// trip's), `here` where it is: the place it's at, or on a leg the place it's crossing, else the connector.
// An item is what it's called (its name, another name, a name it's known by), any of its templates or one
// they're a flavour of (a Mountain dwarf is a Dwarf), and its tags; a connector its name, its network type
// or one that's a flavour of, and the road it's a stretch of. Case and spacing don't matter.
// The answers go in with the values, by `isKey` (formula.ts), 1 or 0.

import type { Item, Journey, Link, Model } from "../items/items";
import { isKey, questionsIn, readFormula, type Who } from "./formula";
import { kindLines, linkKindLine } from "./kinds";
import { linkOf, rememberedFor, thingKindOf, thingOf } from "./lookups";
import { routeName } from "./routes";

export type Question = { who: Who; what: string; key: string };

// Where a formula is read: the place it's at, or the connector (and the place crossed, if it is one).
export type WhereIs = { place?: string; link?: Link; crossing?: string; transport?: string };

// The questions asked by these formulas (as typed), each once.
export function questionsInTexts(texts: (string | undefined)[]): Question[] {
  const out: Question[] = [];
  for (const text of texts) {
    if (!text?.trim() || !/\bis\b/.test(text)) continue;
    const read = readFormula(text);
    for (const q of read.formula ? questionsIn(read.formula) : []) if (!out.some((o) => o.key === q.key)) out.push(q);
  }
  return out;
}

// The questions every model in the world asks, and those in `more` (conditions written elsewhere).
export function worldQuestions(items: Item[], more: (string | undefined)[] = []): Question[] {
  const models = rememberedFor(items, "questions in models", () => questionsInTexts(items.filter((i): i is Model => i.kind === "model").flatMap((m) => [m.rate, m.start, m.waiting, m.arriving])));
  const extra = questionsInTexts(more);
  return [...models, ...extra.filter((q) => !models.some((m) => m.key === q.key))];
}

// Whether a name is this world item's, by any of the above.
export function thingIs(items: Item[], key: string | undefined, what: string): boolean {
  if (!key) return false;
  const want = plainName(what);
  const thing = thingOf(items, key);
  // A generic template standing as an item (a horse, generic-items.ts): it and the templates above it.
  const kind = thing ? undefined : thingKindOf(items, key);
  if (kind) return kindLines(items, kind.world, [kind.key]).some((k) => plainName(k.name) === want || (k.otherNames ?? []).some((n) => plainName(n) === want));
  if (!thing) return plainName(routeName(items, key)) === want;
  const names = [thing.name, ...(thing.otherNames ?? []).map((n) => n.name), ...(thing.kindNames ?? []).map((n) => n.name), ...(thing.tags ?? [])];
  if (names.some((n) => plainName(n) === want)) return true;
  return kindLines(items, thing.world, thing.kinds).some((k) => plainName(k.name) === want || (k.otherNames ?? []).some((n) => plainName(n) === want));
}

// Whether a name is this connector's: its own, its network type's (or one above it), its road's.
export function linkIs(items: Item[], link: Link, what: string): boolean {
  const want = plainName(what);
  const own = (link as { name?: string }).name;
  if (own && plainName(own) === want) return true;
  if (linkKindLine(items, link.linkKind).some((k) => plainName(k.name) === want)) return true;
  return [...(link.partOf ?? []), ...(link.asThing ? [link.asThing] : [])].some((k) => thingIs(items, k, what));
}

// The answers to these questions, there: 1 or 0 by `isKey`.
export function answersAt(items: Item[], journey: Journey | undefined, where: WhereIs, questions: Question[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const q of questions) out[q.key] = Number(answer(items, journey, where, q.who, q.what));
  return out;
}

function answer(items: Item[], journey: Journey | undefined, where: WhereIs, who: Who, what: string): boolean {
  if (who === "traveller") return thingIs(items, journey?.what, what);
  if (who === "transport") return thingIs(items, where.transport, what);
  if (where.crossing) return thingIs(items, where.crossing, what);
  if (where.place) return thingIs(items, where.place, what);
  return where.link ? linkIs(items, linkOf(items, where.link.key) ?? where.link, what) : false;
}

// A name as compared: any case, single spaces.
export function plainName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}
