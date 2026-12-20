// Kinds of world item and their flavours (owner, 26 Nov): a kind can be a flavour of another (City of
// Place; Free city of City). A flavour has its parents' fields as well as its own, and whatever
// expects a kind accepts its flavours, including flavours added later.
// Design: design/world-structure.md §2 (kinds set expectations and offer fields; the app warns, never
// blocks; link kinds declare what they expect at each end). Flavours are the owner's addition: see
// the build log, 26 Nov, "Questions for design".

import type { Feature, Item, KindField, Link, LinkKind, Thing, ThingField, ThingKind } from "../items/items";
import { byName, copyOfThing, linkKindsIn, linksIn, newKey, newThingKind, shownAs, thingKindsIn, thingsIn, worldOf } from "./world";
import { containerOf, containerTypeOf, CONTAINER_WORDS } from "./containers";
import { positionFlags, type Flag, type Level } from "./positions";
import { featureMisfits, featuresOf } from "./features";
import { lastingWord, readModifier } from "./modifiers";
import { thingOf, itemName, rememberedFor, storedLinkKind, thingKindOf } from "./lookups";

// A kind and the kinds it's a flavour of, from itself up: Free city, City, Place.
export function kindLine(items: Item[], world: string, kind: string): ThingKind[] {
  const line: ThingKind[] = [];
  const seen = new Set<string>();
  let at = thingKindOf(items, kind, world);
  while (at && !seen.has(at.key)) {
    seen.add(at.key);
    line.push(at);
    at = thingKindOf(items, at.flavourOf, world);
  }
  return line;
}

// Several templates' lines (an item's templates, nearest first), each template once (clean-up, 20 Dec:
// written out where the traveller's models, template values and Quick add each needed it).
export function kindLines(items: Item[], world: string, kinds: readonly string[]): ThingKind[] {
  return [...new Set(kinds.flatMap((k) => kindLine(items, world, k)))];
}

// The flavours of a kind, at any depth.
export function flavoursOf(items: Item[], world: string, kind: string): ThingKind[] {
  return thingKindsIn(items, world).filter((k) => k.key !== kind && kindLine(items, world, k.key).some((a) => a.key === kind));
}

// Whether an item with these kinds counts as `wanted`: it has the kind itself, or a flavour of it.
export function hasKind(items: Item[], world: string, kinds: string[], wanted: string): boolean {
  return kinds.some((k) => kindLine(items, world, k).some((a) => a.key === wanted));
}

// The fields a kind offers, its own and its parents': each with the kind it's named under
// (fields are named per kind, §2, so an inherited field stays the parent's).
// `hidden`: hidden by a template below the one that gives it, or by the item (owner, 6 Dec: "inherited
// things should be able to drop or hide fields that don't apply"); still listed, so it can be shown again.
export function fieldsOffered(items: Item[], world: string, kind: string, thing?: Thing): { of: string; field: KindField; inherited: boolean; hidden: boolean }[] {
  const line = kindLine(items, world, kind);
  const hiddenBelow = (of: string, id: string) => line.slice(0, line.findIndex((k) => k.key === of)).some((k) => k.fieldsHidden?.includes(id));
  const out: { of: string; field: KindField; inherited: boolean; hidden: boolean }[] = [];
  for (const k of [...line].reverse()) {
    for (const f of k.fields) {
      const id = `${k.key}|${f.name}`;
      out.push({ of: k.key, field: f, inherited: k.key !== kind, hidden: hiddenBelow(k.key, id) || !!thing?.fieldsHidden?.includes(id) });
    }
  }
  return out;
}

// A value as read: the exact value, the word, or both ("300 leagues (large)") (owner, 6 Dec).
export function shownValue(f: ThingField): string {
  if (f.value && f.word) return `${f.value} (${f.word})`;
  return f.value || f.word || "";
}

// The name a template goes by on an item: the other name it was given there, else its own (owner, 6 Dec).
export function kindNameFor(items: Item[], thing: Thing, kind: string): string {
  const own = thing.kindNames?.find((k) => k.kind === kind)?.name;
  return own ?? itemName(items, kind);
}

// The template names an item goes by, where it was given one (owner, 8 Dec: "on thumbnails and in
// lists show the 'known as'"): Baroness, for a Noble shown as Baroness. In the order of its templates.
export function knownAs(thing: Thing): string[] {
  return thing.kinds.map((k) => thing.kindNames?.find((n) => n.kind === k)?.name).filter((n): n is string => !!n);
}

// Makes `kind` a flavour of `parent` (or of nothing). Refused if that would make a loop.
export function setFlavourOf(items: Item[], world: string, kind: string, parent: string | null): { items: Item[]; problem?: string } {
  if (parent === kind) return { items, problem: "an item template can't be a flavour of itself" };
  if (parent && kindLine(items, world, parent).some((k) => k.key === kind)) return { items, problem: "that item template is already a flavour of this one" };
  return { items: items.map((i) => (i.kind === "thing-kind" && i.key === kind ? { ...i, flavourOf: parent ?? undefined } : i)) };
}

// Kinds in tree order (each followed by its flavours), with their depth, for lists and pickers.
export function kindTree(items: Item[], world: string): { kind: ThingKind; depth: number }[] {
  return flavourTree(thingKindsIn(items, world), (k) => k.flavourOf, (level) => inOrder(items, world, level));
}

// Any list in tree order, each followed by those under it (`above`: what it's under), with their depth
// (clean-up, 20 Dec: item templates and link kinds each walked their own). One under something not in the
// list is at the top; one in a loop isn't reached. `order`: how each level is ordered (absent: as listed).
export function flavourTree<T extends { key: string }>(all: readonly T[], above: (x: T) => string | undefined, order: (level: T[]) => T[] = (level) => level): { kind: T; depth: number }[] {
  const keys = new Set(all.map((k) => k.key));
  const under = new Map<string | undefined, T[]>();
  for (const k of all) {
    const parent = above(k);
    const at = parent !== undefined && keys.has(parent) ? parent : undefined;
    under.set(at, [...(under.get(at) ?? []), k]);
  }
  const out: { kind: T; depth: number }[] = [];
  const placed = new Set<string>();
  const walk = (parent: string | undefined, depth: number) => {
    for (const k of order(under.get(parent) ?? [])) {
      if (placed.has(k.key)) continue;
      placed.add(k.key);
      out.push({ kind: k, depth });
      walk(k.key, depth + 1);
    }
  };
  walk(undefined, 0);
  return out;
}

// --- What a link kind takes (owner, 26 Nov) -----------------------------------------------------
// Each end takes the kinds listed for it, else the link kind's scope (both ends); `exclude` removes
// kinds at both ends. For an item's kind, the nearest kind in its line that's listed decides: so
// "exclude Place" also excludes City, unless City is listed to take; and "take Place, exclude
// Fortress" takes every place but fortresses. Nothing listed to take: everything not excluded fits.

// A link kind as its rules are read: its own settings, with its parents' where it has none (a flavour
// of a network type, owner, 1 Dec).
function linkKindOf(items: Item[], key: string): LinkKind | undefined {
  return linkKindAsRead(items, key);
}

// --- Flavours of network types (owner, 1 Dec) ---------------------------------------------------------

// A network type and the types it's a flavour of, from itself up: imperial highway, paved road, road.
export function linkKindLine(items: Item[], key: string): LinkKind[] {
  const line: LinkKind[] = [];
  const seen = new Set<string>();
  for (let at: string | undefined = key; at && !seen.has(at); ) {
    const k = storedLinkKind(items, at);
    if (!k) break;
    seen.add(at);
    line.push(k);
    at = k.flavourOf;
  }
  return line;
}

// Whether a link kind counts as `wanted`: it is it, or a flavour of it at any depth.
export function linkKindIs(items: Item[], key: string, wanted: string): boolean {
  return linkKindLine(items, key).some((k) => k.key === wanted);
}

// These link kinds and all their flavours (a network view of road shows paved roads too).
export function withLinkFlavours(items: Item[], world: string, keys: string[]): string[] {
  return linkKindsIn(items, world).filter((k) => keys.some((w) => linkKindIs(items, k.key, w))).map((k) => k.key);
}

const TAKES = ["scope", "endsDiffer", "expectsFrom", "expectsTo", "exclude"] as const;
const OWN_OR_PARENT = ["direction", "strictness", "newItems", "colour", "line", "arrows", "ends", "curve"] as const;

// A network type ticked or unticked in a list of them with their flavours (owner, 6 Dec, the network
// filter box): ticked, it and all its flavours come on; unticked, it and its flavours go off, and so
// do its parents (a parent shows its flavours), leaving its sister flavours on.
export function tickWithFlavours(items: Item[], world: string, ticked: string[], key: string): string[] {
  const own = withLinkFlavours(items, world, [key]);
  if (!ticked.includes(key)) return [...ticked, ...own.filter((k) => !ticked.includes(k))];
  const parents = linkKindLine(items, key).map((k) => k.key);
  return ticked.filter((k) => !own.includes(k) && !parents.includes(k));
}

// A link kind read with its parents' settings where it has none: what it takes (as a whole, from the
// nearest that sets any of it), strictness, look; fields: its parents' first, then its own.
export function linkKindAsRead(items: Item[], key: string): LinkKind | undefined {
  const line = linkKindLine(items, key);
  if (line.length === 0) return undefined;
  if (line.length === 1) return { ...line[0], direction: line[0].direction ?? "one-way" };
  const out = { ...line[0] } as Record<string, unknown>;
  const takesFrom = takesSetBy(items, key);
  if (takesFrom && takesFrom !== line[0]) for (const f of TAKES) out[f] = (takesFrom as Record<string, unknown>)[f];
  for (const f of OWN_OR_PARENT) out[f] = line.map((k) => (k as Record<string, unknown>)[f]).find((v) => v !== undefined);
  const fields = [...line].reverse().flatMap((k) => k.fields ?? []);
  out.fields = fields.filter((f, i) => fields.findIndex((g) => g.name === f.name) === i);
  out.direction ??= "one-way";
  return out as LinkKind;
}

// Which way a network type runs (owner, 6 Dec: a flavour runs as its parent unless set): its own, else
// the nearest parent's, else one way.
export function directionOf(items: Item[], key: string): "one-way" | "both ways" {
  return linkKindAsRead(items, key)?.direction ?? "one-way";
}

// Which kind in a network type's line decides what it takes (owner, 6 Dec: the card says so): the
// nearest, itself first, that sets any of it; none: it takes anything.
export function takesSetBy(items: Item[], key: string): LinkKind | undefined {
  return linkKindLine(items, key).find(setsTakes);
}

// Whether a link kind sets any of what it takes itself.
export function setsTakes(kind: LinkKind): boolean {
  return TAKES.some((f) => (kind as Record<string, unknown>)[f] !== undefined);
}

// A flavour back to taking what its parents take: its own takes dropped (owner, 6 Dec).
export function withoutOwnTakes(items: Item[], key: string): Item[] {
  return items.map((i) => {
    if (i.kind !== "link-kind" || i.key !== key) return i;
    const out = { ...i } as Record<string, unknown>;
    for (const f of TAKES) delete out[f];
    return out as LinkKind;
  });
}

// Link kinds of one sort in the world's order, each followed by its flavours, with their depth: for
// Kinds, the Diagram's Show list and Layers.
export function linkKindTree(items: Item[], world: string, sort: LinkKind["hierarchy"]): { kind: LinkKind; depth: number }[] {
  // A derived tree comes under the tree it follows, as a flavour under its type (owner, 6 Dec).
  return flavourTree(linkKindsOf(items, world, sort), (x) => x.flavourOf ?? x.basedOn);
}

// Makes a network type a flavour of another (or of nothing). Refused for a loop or another sort of kind.
export function setLinkFlavourOf(items: Item[], key: string, parent: string | null): { items: Item[]; problem?: string } {
  if (parent === key) return { items, problem: "a type can't be a flavour of itself" };
  if (parent && linkKindIs(items, parent, key)) return { items, problem: "that type is already a flavour of this one" };
  const kind = storedLinkKind(items, key);
  const parentKind = parent ? storedLinkKind(items, parent) : undefined;
  if (parent && (!parentKind || parentKind.hierarchy !== kind?.hierarchy)) return { items, problem: "only a network type can be a flavour of a network type" };
  // Made a flavour, it takes its parent's way and colour (change them under Derived settings); out of
  // one, it keeps the way it ran (owner, 6 Dec).
  const ran = directionOf(items, key);
  return {
    items: items.map((i) =>
      i.kind === "link-kind" && i.key === key ? (parent ? { ...i, flavourOf: parent, direction: undefined, colour: undefined } : { ...i, flavourOf: undefined, direction: i.direction ?? ran }) : i,
    ),
  };
}

// What an end takes and leaves out: the same list for both ends, or each end's own (never both).
export function endRule(kind: LinkKind, end: "from" | "to"): { take: string[]; leave: string[] } {
  const take = kind.endsDiffer ? (end === "from" ? kind.expectsFrom : kind.expectsTo) ?? [] : kind.scope ?? [];
  return { take, leave: kind.exclude ?? [] };
}

// Switches between one list for both ends and a list per end, carrying the kinds across: Takes is
// copied to both ends; back again, the inside end's kinds become Takes.
export function setEndsDiffer(kind: LinkKind, differ: boolean): LinkKind {
  if (differ) return { ...kind, endsDiffer: true, expectsFrom: kind.scope, expectsTo: kind.scope, scope: undefined };
  return { ...kind, endsDiffer: undefined, scope: kind.expectsFrom ?? kind.scope, expectsFrom: undefined, expectsTo: undefined };
}

// Whether one kind fits an end: the nearest listed kind in its line decides.
function kindFits(items: Item[], world: string, kind: string, rule: { take: string[]; leave: string[] }): boolean {
  for (const k of kindLine(items, world, kind)) {
    if (rule.take.includes(k.key)) return true;
    if (rule.leave.includes(k.key)) return false;
  }
  return rule.take.length === 0;
}

// Whether an item with these kinds fits an end: one of its kinds fits.
export function itemFits(items: Item[], world: string, kinds: string[], rule: { take: string[]; leave: string[] }): boolean {
  if (kinds.length === 0) return rule.take.length === 0;
  return kinds.some((k) => kindFits(items, world, k, rule));
}

// Why an item doesn't fit one end of a link kind, or null if it does (whatever the strictness).
export function misfit(items: Item[], world: string, linkKind: string, end: "from" | "to", thing: string): string | null {
  const kind = linkKindOf(items, linkKind);
  const item = thingOf(items, thing);
  if (!kind || !item) return null;
  const rule = endRule(kind, end);
  const asKind = shownAs(item, linkKind)?.asKind; // the kind it counts as in this tree, if set
  if (itemFits(items, world, asKind ? [asKind] : item.kinds, rule)) return null;
  const name = (k: string) => thingKindOf(items, k, world)?.name ?? k;
  const takes = rule.take.length ? `takes ${rule.take.map(name).join(" or ")}` : `leaves out ${rule.leave.map(name).join(" and ")}`;
  return `"${kind.name}" ${takes} ${endWord(kind, end)}; ${item.name} doesn't fit`;
}


// What a link kind takes at one end, in words: "Place or Town", "any kind but Person", "any kind"; with
// "(warn only)" when it doesn't refuse. Shown on a group's card and on the Diagram (owner, 1 Dec).
export function takesText(items: Item[], world: string, linkKind: string, end: "from" | "to"): string {
  const kind = storedLinkKind(items, linkKind, world);
  if (!kind) return "";
  const rule = endRule(kind, end);
  const name = (k: string) => thingKindOf(items, k, world)?.name ?? k;
  const words = rule.take.length ? rule.take.map(name).join(" or ") : rule.leave.length ? `any template but ${rule.leave.map(name).join(" and ")}` : "any template";
  return `${words}${isStrict(items, linkKind) ? "" : " (warn only)"}`;
}

// How an end is named: a tree's or group's ends are inside / the container; a plain connection's
// are its from and to ends, or either end when it runs both ways.
function endWord(kind: LinkKind, end: "from" | "to"): string {
  if (kind.hierarchy !== "none") return end === "from" ? "inside" : "as the container";
  if (!kind.endsDiffer) return "at either end";
  return end === "from" ? "at the from end" : "at the to end";
}

// Whether a link kind refuses misfits (strict, the default) or only flags them (warn).
export function isStrict(items: Item[], linkKind: string): boolean {
  return (linkKindOf(items, linkKind)?.strictness ?? "strict") === "strict";
}

// A misfit that stops the change: only for a strict link kind.
export function refusal(items: Item[], world: string, linkKind: string, end: "from" | "to", thing: string): string | null {
  return isStrict(items, linkKind) ? misfit(items, world, linkKind, end, thing) : null;
}

// Whether an item belongs in a tree at all: it fits one end or the other (a Place in "in terrain";
// never a Person). A tree that only warns shows everything.
export function fitsTree(items: Item[], world: string, tree: string | undefined, thing: string): boolean {
  if (!tree || !isStrict(items, tree)) return true;
  return misfit(items, world, tree, "from", thing) === null || misfit(items, world, tree, "to", thing) === null;
}

// What's flagged in a world, at three levels (owner, 1 Dec): "break" (red: the structure can't be
// walked: a tree's second parent or loop, a link to an item that isn't there), "warn" (yellow: out of
// place: a link whose ends its kind doesn't take, the wrong sort of container, positions or lengths
// that disagree), "info" (outlined: a gap in a road, a position that can't be placed yet). Flagged,
// never removed: the owner decides (owner, 26 Nov: "both cases should at least warn").
export type Misfit = Flag;
const LEVEL_ORDER: Level[] = ["break", "warn", "info"];

// One check for the whole world (owner, 30 Nov: one mechanism), red first, then yellow, then
// information; or one level. Design: world-structure §11 (errors only where the structure can't be
// walked; everything else warnings or notices).
export function flagsIn(items: Item[], world: string, level?: Level): Flag[] {
  // Worked out once per list of items (large worlds, 13 Dec: the Diagram asked for them box by box).
  const all = rememberedFor(items, `flags|${world}`, () => Object.freeze(allFlags(items, world)) as Flag[]);
  return level ? all.filter((f) => f.level === level) : all;
}

function allFlags(items: Item[], world: string): Flag[] {
  const links = items.filter((i): i is Link => i.kind === "link" && i.world === world);
  const out: Flag[] = [];
  for (const l of links) {
    const gone = goneEnd(items, l);
    if (gone) out.push({ level: "break", link: l, why: gone });
    const tree = treeMisfit(items, world, links, l);
    if (tree) out.push({ level: "break", link: l, why: tree });
    const why = misfit(items, world, l.linkKind, "from", l.from) ?? misfit(items, world, l.linkKind, "to", l.to) ?? containerMisfit(items, world, l);
    if (why) out.push({ level: "warn", link: l, why });
  }
  out.push(...positionFlags(items, world));
  out.push(...identicalItems(items, world));
  out.push(...featureFlags(items, world));
  // A stub (owner, 7 Dec: something along a connector made an item from its description): no item
  // template yet. Information, until it has one.
  for (const t of thingsIn(items, world)) if (t.kinds.length === 0) out.push({ level: "info", item: t.key, why: `${t.name} is a stub: give it an item template` });
  for (const t of thingsIn(items, world)) for (const f of t.stubFeatures ?? []) out.push({ level: "info", item: t.key, why: `${t.name}: ${f} is a stub feature (a name only)` });
  return out.sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level));
}

// A connector's name in a flag: its two ends.
function nameOfLink(items: Item[], l: Link): string {
  return `${itemName(items, l.from)} – ${itemName(items, l.to)}`;
}

// What an item or template has on that it may not take (F2): strict rules broken (a rule added after)
// are breaks; warn ones are warnings.
function featureFlags(items: Item[], world: string): Flag[] {
  const holders = [...thingKindsIn(items, world), ...thingsIn(items, world)];
  const misfits = holders.flatMap((h) => featureMisfits(items, h.key).map((m) => ({ level: m.strict ? ("break" as const) : ("warn" as const), item: h.key, why: `${h.name}: ${m.why}` })));
  // A second copy still to be named (owner, 6 Dec: "one of which needs to be named").
  const unnamed = thingsIn(items, world).flatMap((h) => featuresOf(items, h.key).filter((r) => r.needsName).map((r) => ({ level: "warn" as const, item: h.key, why: `${h.name}: a second ${r.feature.name} needs a name` })));
  // What's on an item or a connector, with where to point the flag.
  const onRoute = [...thingsIn(items, world).map((h) => ({ key: h.key, name: h.name, at: { item: h.key } })), ...linksIn(items, world).map((l) => ({ key: l.key, name: nameOfLink(items, l), at: { link: l } }))];
  const valuesOn = (test: (value: string) => boolean, why: (v: { field: string; value: string }, feature: string) => string): Flag[] =>
    onRoute.flatMap((h) => featuresOf(items, h.key).filter((r) => !r.off).flatMap((r) => r.values.filter((v) => test(v.value)).map((v) => ({ level: "info" as const, ...h.at, why: `${h.name}: ${why(v, r.feature.name)}` }))));
  // A fix, "at most" or "at least" per time or distance does nothing: they're absolute (owner, 15 Dec:
  // "Fix/min/max fine, but ^0.5 per hour is valid so unless it's an absolute measure, leave it").
  const perless = valuesOn((value) => { const m = readModifier(value); return !!m?.per && (m.op === "replace" || m.op === "min" || m.op === "max"); },
    (v, f) => `${f}'s ${v.field} "${v.value.trim()}" — a per has no effect on a fixed value, at most or at least`);
  // "persists" or "here only" written in a value, or set on a feature's field, no longer read (owner, 15 Dec:
  // a change to a running total changes the total, any other change is where it's read; "whilst here" is a
  // tick on the feature's field).
  const lasting = valuesOn((value) => !!lastingWord(value),
    (v, f) => `${f}'s ${v.field} "${v.value.trim()}" — "${lastingWord(v.value)}" is no longer read: a change to a running total lasts, any other is only where it's read (tick Whilst here on the feature's field to undo one on leaving)`);
  const oldFields = items.filter((i): i is Feature => i.kind === "feature" && i.world === world).flatMap((f) => (f.fields ?? []).filter((x) => x.persists !== undefined).map((x) => ({ level: "info" as const, item: f.key, why: `${f.name}: its field ${x.name} says "${x.persists ? "persists" : "here only"}", which is no longer read (tick Whilst here instead, for a change to a running total)` })));
  return [...misfits, ...unnamed, ...perless, ...lasting, ...oldFields];
}

// Items alike in every way (owner, 6 Dec: "two John Smiths with exactly the same values need some way
// to tell them apart"): the same name (case and spaces aside), item templates, values, features, tags and
// text. Information, not a fault: one flag per set, naming them all, so they can be told apart.
function identicalItems(items: Item[], world: string): Flag[] {
  const sets = new Map<string, Thing[]>();
  for (const t of thingsIn(items, world)) {
    const sig = JSON.stringify([
      t.name.trim().toLowerCase(), [...t.kinds].sort(), t.fields.map((f) => [f.of ?? "", f.field, f.value]).sort(),
      [...(t.features ?? [])].sort(), [...(t.featuresOff ?? [])].sort(), [...(t.tags ?? [])].sort(), t.summary ?? "", t.description ?? "",
    ]);
    sets.set(sig, [...(sets.get(sig) ?? []), t]);
  }
  return [...sets.values()].filter((set) => set.length > 1).map((set) => ({
    level: "info" as const,
    item: set[0].key,
    similar: set.map((t) => t.key),
    why: `${set.length} items called ${set[0].name.trim()} with the same values: give one something to tell it apart (a field, a summary, another name)`,
  }));
}

// A link whose end isn't there any more (from an upload, or an older copy).
function goneEnd(items: Item[], link: Link): string | null {
  const there = (k: string) => !!thingOf(items, k);
  if (!there(link.from)) return `a link from an item that isn't there (${link.from})`;
  if (!there(link.to)) return `a link to an item that isn't there (${link.to})`;
  return null;
}

// What it's in isn't that sort of container, or holds by another kind (owner, 30 Nov: one sort of
// container per item): from before the rule, or an upload.
function containerMisfit(items: Item[], world: string, link: Link): string | null {
  const type = containerTypeOf(storedLinkKind(items, link.linkKind, world));
  if (type === "none") return null;
  const holds = containerOf(items, world, link.to);
  if (holds.type === type) return null; // the right sort: which kind brought it in doesn't matter (owner, 1 Dec)
  const name = itemName(items, link.to);
  return `${name} is a ${CONTAINER_WORDS[holds.type].toLowerCase()} container, not a ${CONTAINER_WORDS[type].toLowerCase()} one`;
}

// In a tree: this link is an item's second parent, or it closes a loop.
function treeMisfit(items: Item[], world: string, links: Link[], link: Link): string | null {
  const kind = storedLinkKind(items, link.linkKind, world);
  if (kind?.hierarchy !== "one parent") return null;
  const tree = links.filter((l) => l.linkKind === link.linkKind);
  const name = (key: string) => itemName(items, key);
  const first = tree.find((l) => l.from === link.from);
  if (first && first.key !== link.key) return `${name(link.from)} is in ${name(first.to)} already`;
  const seen = new Set([link.from]);
  for (let at: string | undefined = link.to; at; at = tree.find((l) => l.from === at)?.to) {
    if (at === link.from) return `${name(link.from)} ends up inside itself (a loop)`;
    if (seen.has(at)) break;
    seen.add(at);
  }
  return null;
}

// The items at either end of a link that doesn't fit, to mark them in lists and on the Diagram. In a
// tree's view, only that tree's own links count (owner, 26 Nov: a link that fits here was marked
// because another tree's didn't).
export function itemsWithMisfits(items: Item[], world: string, linkKind?: string): Set<string> {
  const flagged = flagsIn(items, world).filter((f) => f.level !== "info" && (!linkKind || !f.link || f.link.linkKind === linkKind));
  return new Set(flagged.flatMap((f) => (f.link ? [f.link.from, f.link.to] : f.item ? [f.item] : [])));
}

// --- Order -----------------------------------------------------------------------------------------

// The world's link kinds in the owner's order (World → Kinds): all, or of one sort, named by how they
// hold: "one parent" (trees), "several parents" (group kinds), "none" (network types), "links" (link
// container kinds). One function for every list of them (owner, 30 Nov). Trees with no order set yet
// put the world's first tree first.
export function linkKindsOf(items: Item[], world: string, sort?: LinkKind["hierarchy"]): LinkKind[] {
  const list = linkKindsIn(items, world).filter((k) => !sort || k.hierarchy === sort);
  const w = worldOf(items, world);
  if (sort === "one parent" && !w?.kindOrder?.length) return list.sort((a, b) => (a.key === w?.tree ? -1 : b.key === w?.tree ? 1 : a.name.localeCompare(b.name)));
  return inOrder(items, world, list);
}

// Kinds and link kinds in the world's display order (owner, 26 Nov); any not placed come after, by name.

export function inOrder<T extends { key: string; name: string }>(items: Item[], world: string, list: T[]): T[] {
  const order = new Map<string, number>();
  (worldOf(items, world)?.kindOrder ?? []).forEach((k, n) => order.has(k) || order.set(k, n)); // the first place it's listed
  const place = (k: string) => order.get(k) ?? Number.MAX_SAFE_INTEGER;
  return [...list].sort((a, b) => place(a.key) - place(b.key) || byName(a, b));
}

// Moves a kind or link kind up (-1) or down (+1) among its own list, or, dragged (owner's parked list:
// "drag-and-drop ordering of kinds and link kinds"), to a place in it: `{ to }`, its index once moved.
export function moveInOrder(items: Item[], world: string, list: { key: string; name: string }[], key: string, by: number | { to: number }): Item[] {
  const keys = inOrder(items, world, list).map((k) => k.key);
  const at = keys.indexOf(key);
  const to = typeof by === "number" ? at + by : by.to;
  if (at < 0 || to < 0 || to >= keys.length || to === at) return items;
  keys.splice(at, 1);
  keys.splice(to, 0, key);
  const others = (worldOf(items, world)?.kindOrder ?? []).filter((k) => !keys.includes(k));
  return items.map((i) => (i.kind === "sandbox" && i.key === world ? { ...i, kindOrder: [...others, ...keys] } : i));
}

// --- Link kinds: copy and remove --------------------------------------------------------------------

// A copy of a link kind under a new name (owner, 26 Nov: "clone link type"): its settings, and, if
// asked, its links between the same items (owner, 2 Dec: copy a tree, or "half way down a branch into a
// new tree"; items are never duplicated). `links`: "none" (the default), "all", or { branch: an item }:
// that item and everything under it in this tree, the item at the new tree's top.
// `duplicate` (a branch; owner, 8 Dec: "independently duplicate the objects"): new items, copies of
// the branch's, in the new tree in the same shape; the originals stay where they are.
type CopyLinks = "none" | "all" | { branch: string; duplicate?: boolean };

// `derive` (a tree; owner, 2 Dec): the copy follows this tree (the branch, if one is given), storing
// only where it differs; no links are copied.
export function cloneLinkKind(items: Item[], world: string, key: string, name: string, links: CopyLinks = "none", derive = false): { items: Item[]; key?: string; problem?: string } {
  const source = storedLinkKind(items, key);
  if (!source) return { items, problem: "that link kind isn't there" };
  if (!name.trim()) return { items, problem: "a copy needs a name" };
  if (linkKindsIn(items, world).some((k) => k.name.toLowerCase() === name.trim().toLowerCase())) return { items, problem: `there's a link kind called ${name.trim()} already` };
  const copy: LinkKind = { ...source, key: newKey(items, world, "link-kind", name), name: name.trim() };
  if (derive) {
    const { takenOut: _t, basedOnBranch: _b, ...settings } = copy;
    const branch = typeof links === "object" ? links.branch : undefined;
    return { items: [...items, { ...settings, inScope: [], basedOn: key, ...(branch ? { basedOnBranch: branch } : {}) }], key: copy.key };
  }
  if (links === "none") return { items: [...items, copy], key: copy.key };
  const own = items.filter((i): i is Link => i.kind === "link" && i.world === world && i.linkKind === key);
  if (links !== "all" && links.duplicate) return duplicateBranch(items, world, copy, branchLinks(own, links.branch), links.branch);
  const taken = links === "all" ? own : branchLinks(own, links.branch);
  if (links !== "all") copy.inScope = [links.branch];
  let out: Item[] = [...items, copy];
  for (const link of taken) {
    const made = { ...link, key: newKey(out, world, "link", `${link.from.split(".").pop()}-${copy.key.split(".").pop()}-${link.to.split(".").pop()}`), linkKind: copy.key };
    out = [...out, made];
  }
  return { items: out, key: copy.key };
}

// The new tree with new items: each item of the branch copied (copyOfThing, its name kept), linked to
// the copy of its container; the top's copy at the new tree's top.
function duplicateBranch(items: Item[], world: string, kind: LinkKind, taken: Link[], top: string): { items: Item[]; key: string } {
  let out: Item[] = [...items, kind];
  const made = new Map<string, string>();
  for (const old of [top, ...taken.map((l) => l.from)]) {
    const source = thingOf(items, old);
    const content = copyOfThing(items, old);
    if (!source || !content) continue;
    const thing: Thing = { ...content, key: newKey(out, world, "thing", source.name), name: source.name };
    made.set(old, thing.key);
    out = [...out, thing];
  }
  for (const l of taken) {
    const [from, to] = [made.get(l.from), made.get(l.to)];
    if (!from || !to) continue;
    out = [...out, { ...l, key: newKey(out, world, "link", `${from.split(".").pop()}-${kind.key.split(".").pop()}-${to.split(".").pop()}`), from, to, linkKind: kind.key }];
  }
  out = out.map((i) => (i.key === kind.key ? { ...kind, inScope: [made.get(top) ?? top] } : i));
  return { items: out, key: kind.key };
}

// The links under an item in one tree: from its contents to their containers, at every depth.
function branchLinks(links: Link[], top: string): Link[] {
  const out: Link[] = [];
  const inside = new Set([top]);
  let found = true;
  while (found) {
    found = false;
    for (const l of links) {
      if (inside.has(l.to) && !inside.has(l.from)) (inside.add(l.from), out.push(l), (found = true));
    }
  }
  return out;
}

// A link kind goes with all its links; a world grouped by it no longer has a main tree.
export function removeLinkKind(items: Item[], world: string, key: string): Item[] {
  return items
    .filter((i) => i.key !== key && !(i.kind === "link" && i.linkKind === key))
    .map((i) => (i.kind === "sandbox" && i.key === world && i.tree === key ? { ...i, tree: undefined } : i));
}

// The kinds a new item made in a view may have (owner, 29 Nov: "default is to not allow" building
// something the tree or network doesn't take): kinds that fit one of these ends of one of these link
// kinds. Undefined when any kind will do: a view that allows any (its setting), or no link kind.
export function kindsForNewItems(items: Item[], world: string, linkKinds: string[], ends: ("from" | "to")[]): string[] | undefined {
  const kinds = linkKinds.map((k) => linkKindOf(items, k)).filter((k): k is LinkKind => !!k);
  if (kinds.length === 0 || kinds.some((k) => k.newItems === "any")) return undefined;
  return thingKindsIn(items, world)
    .filter((t) => kinds.some((k) => ends.some((end) => itemFits(items, world, [t.key], endRule(k, end)))))
    .map((t) => t.key);
}

// The icon an item shows: its own, else its first kind's that has one, looking up through the kinds
// it's a flavour of (a City with no icon of its own shows Place's).
// The mark a thing's icon sits on (shape, fill, border): its own, else the nearest of its kinds' (owner, 12 Dec).
export function lookOf(items: Item[], thing: Thing): Thing["look"] {
  if (thing.look) return thing.look;
  for (const k of thing.kinds) {
    const look = kindLine(items, thing.world, k).find((kind) => kind.look)?.look;
    if (look) return look;
  }
  return undefined;
}

export function iconOf(items: Item[], thing: Thing): string {
  if (thing.icon) return thing.icon;
  for (const k of thing.kinds) {
    const icon = kindLine(items, thing.world, k).find((kind) => kind.icon)?.icon;
    if (icon) return icon;
  }
  return "•";
}

// A matching kind of item for a network type or a link container kind (owner, 1 Dec): named the same
// (capitalised; an existing kind of that name is used instead of a second), with the network type's
// fields (owner: "the fields should be exported as well so they are consistent"; a field kept each way
// becomes one field). A network type takes it as its matching kind; a link container kind as what
// holds it.
export function makeMatchingKind(items: Item[], world: string, linkKind: string): { items: Item[]; kind?: string } {
  const lk = storedLinkKind(items, linkKind, world);
  if (!lk || (lk.hierarchy !== "none" && lk.hierarchy !== "links")) return { items };
  const name = lk.name.charAt(0).toUpperCase() + lk.name.slice(1);
  const existing = thingKindsIn(items, world).find((k) => k.name.toLowerCase() === name.toLowerCase());
  const fields: KindField[] = (lk.fields ?? []).map((f) => ({ name: f.name, ...(f.about ? { about: f.about } : {}), ...(f.choices ? { choices: f.choices } : {}) }));
  const made = existing ?? newThingKind(items, world, name, { fields });
  // An existing kind of that name gains the fields it hasn't got.
  const kind = existing ? { ...existing, fields: [...existing.fields, ...fields.filter((f) => !existing.fields.some((e) => e.name === f.name))] } : made;
  const withKind = existing ? items.map((i) => (i.key === existing.key ? kind : i)) : [...items, kind];
  return {
    kind: kind.key,
    items: withKind.map((i) => {
      if (i.key !== linkKind || i.kind !== "link-kind") return i;
      return i.hierarchy === "none" ? { ...i, itemKind: kind.key } : { ...i, endsDiffer: true, expectsTo: [...new Set([...(i.expectsTo ?? []), kind.key])] };
    }),
  };
}

// The network type in a line that defines a field (itself or the parent it's a flavour of): where a field
// is changed from a connector or a flavour (owner, 12 Dec: "fields in connectors … need to be able to be
// editable in edit").
export function linkFieldOwner(items: Item[], key: string, field: string): LinkKind | undefined {
  return linkKindLine(items, key).find((k) => (k.fields ?? []).some((f) => f.name === field));
}

// Changes (or renames) a field where it's defined, keeping its place in the list.
export function changeLinkField(items: Item[], owner: string, was: string, next: NonNullable<LinkKind["fields"]>[number]): Item[] {
  return items.map((i) => (i.kind === "link-kind" && i.key === owner ? { ...i, fields: (i.fields ?? []).map((f) => (f.name === was ? next : f)) } : i));
}
