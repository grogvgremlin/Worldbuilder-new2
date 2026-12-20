// Worlds: making one, finding what belongs to it, keys, and removing things from it.
// Design: design/world-structure.md §1–3 (things, kinds as world content, links); data structure §6.
// A world is a sandbox with `world: true` (owner, 22 Nov). Its kinds and link kinds are its own
// content, copied in from a starter when it's made, then changed in the app (§2: kinds are world
// content, never code).

import { slug } from "../items/keys";
import type { Feature, Item, Link, LinkKind, Sandbox, Thing, ThingKind, ThingName } from "../items/items";
import starter from "./starter-world.json";
import sample from "./sample-world.json";
import { rememberedFor, sandboxOf, thingOf, thingKindOf } from "./lookups";

export type WorldStart = "starter" | "blank" | "sample";

// --- What belongs to a world ---------------------------------------------------------------------

export function worlds(items: Item[]): Sandbox[] {
  return rememberedFor(items, "worlds", () => Object.freeze(items.filter((i): i is Sandbox => i.kind === "sandbox" && i.world)) as Sandbox[]);
}

export function worldOf(items: Item[], key: string): Sandbox | undefined {
  const s = sandboxOf(items, key);
  return s?.world ? s : undefined;
}

// The world's items of one sort (items, templates, links, models, events …): one pass over the items sorts
// every world's into lists, remembered per list of items (lookups.ts; clean-up, 20 Dec: each list was a
// pass of its own, and models, events, features and templates weren't remembered). Frozen, as they're
// shared: copy one before sorting it (`sortedByName`).
type OfKind<K extends Item["kind"]> = Extract<Item, { kind: K }>;
const NONE: readonly Item[] = Object.freeze([]);
export function inWorld<K extends Item["kind"]>(items: Item[], world: string, kind: K): OfKind<K>[] {
  const lists = rememberedFor(items, "by world and sort", () => {
    const out = new Map<string, Item[]>();
    for (const i of items) {
      if (!isWorldItem(i)) continue;
      const id = `${(i as { world: string }).world}|${i.kind}`;
      const list = out.get(id);
      if (list) list.push(i);
      else out.set(id, [i]);
    }
    for (const list of out.values()) Object.freeze(list);
    return out;
  });
  return (lists.get(`${world}|${kind}`) ?? NONE) as OfKind<K>[];
}

// By name, A to Z: to sort with, and a sorted copy (a world's lists are frozen).
export function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name);
}
export function sortedByName<T extends { name: string }>(list: readonly T[]): T[] {
  return [...list].sort(byName);
}

export function thingsIn(items: Item[], world: string): Thing[] {
  return inWorld(items, world, "thing");
}

// Items whose name, other names, summary or tags contain the text (any case), by name. Find in the
// World bar (owner, 30 Nov: kept from Items when it was taken out).
export function findItems(items: Item[], world: string, text: string): Thing[] {
  const q = text.trim().toLowerCase();
  if (!q) return [];
  const words = (t: Thing) => [t.name, t.summary ?? "", ...(t.otherNames ?? []).map((n) => n.name), ...(t.tags ?? [])];
  return thingsIn(items, world).filter((t) => words(t).some((w) => w.toLowerCase().includes(q))).sort(byName);
}

export function thingKindsIn(items: Item[], world: string): ThingKind[] {
  return inWorld(items, world, "thing-kind");
}

export function linkKindsIn(items: Item[], world: string): LinkKind[] {
  return inWorld(items, world, "link-kind");
}

export function linksIn(items: Item[], world: string): Link[] {
  return inWorld(items, world, "link");
}

// Whether an item is world content (belongs to some world).
export function isWorldItem(item: Item): boolean {
  return "world" in item && typeof item.world === "string";
}

// --- Keys ----------------------------------------------------------------------------------------
// A world item's key reads world.kind.name: "averland-borders.thing.averheim". The world keeps
// two worlds' Averheims apart; the kind keeps a thing and a kind of the same name apart.

const KIND_IN_KEY: Record<string, string> = { thing: "thing", "thing-kind": "kind", "link-kind": "link-kind", link: "link", feature: "feature", model: "model", event: "event", "event-template": "event-template", "field-package": "fields" };

export function newKey(items: Item[], world: string, kind: keyof typeof KIND_IN_KEY | string, name: string): string {
  const base = `${world}.${KIND_IN_KEY[kind] ?? kind}.${slug(name) || "unnamed"}`;
  const taken = new Set(items.map((i) => i.key));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

export function newWorldKey(items: Item[], name: string): string {
  const base = slug(name) || "world";
  const taken = new Set(items.map((i) => i.key));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

// --- Making a world ------------------------------------------------------------------------------
// From the starter (one generic kind, "Place", and "in": owner, 25 Nov), blank (nothing), or the
// sample (the starter plus a handful of places and groups, to try things out on).

type StarterFile = {
  tree: string; // the name of the link kind places are contained by
  group?: string; // the name of the link kind places are grouped by (several groups at once)
  thingKinds: { name: string; icon?: string; about?: string; fields: { name: string; about?: string }[] }[];
  linkKinds: { name: string; reverseName?: string; direction: LinkKind["direction"]; hierarchy: LinkKind["hierarchy"]; about?: string; scope?: string[] }[];
};

type SampleFile = {
  name: string;
  description?: string;
  things: { name: string; kinds: string[]; in?: string; summary?: string; fields?: Record<string, string> }[];
  groups?: { group: string; members: string[] }[];
};

export function newWorld(items: Item[], name: string, start: WorldStart): Item[] {
  const world: Sandbox = { key: newWorldKey(items, name), kind: "sandbox", name: name.trim() || "New world", world: true };
  if (start === "blank") return [world];
  const made: Item[] = [world];
  addStarter(made, world, starter as StarterFile);
  if (start === "sample") addSample(made, world, sample as SampleFile, (starter as StarterFile).group);
  return inScopeAtTheTop(made);
}

function addStarter(made: Item[], world: Sandbox, file: StarterFile) {
  for (const k of file.thingKinds) {
    made.push(newThingKind(made, world.key, k.name, { icon: k.icon, about: k.about, fields: k.fields }));
  }
  for (const k of file.linkKinds) {
    // Expects name kinds; stored as the kinds' keys (owner, 26 Nov: "in" and "in area" take places only).
    const kindKeys = (names?: string[]) => names?.map((n) => thingKindsIn(made, world.key).find((t) => t.name === n)?.key ?? n);
    const kind = newLinkKind(made, world.key, k.name, k.hierarchy, { reverseName: k.reverseName, direction: k.direction, about: k.about, scope: kindKeys(k.scope) });
    made.push(kind);
    if (k.name === file.tree) world.tree = kind.key;
  }
}

function addSample(made: Item[], world: Sandbox, file: SampleFile, groupKindName?: string) {
  if (file.description) world.description = file.description;
  const kindKey = (name: string) => thingKindsIn(made, world.key).find((k) => k.name === name)?.key ?? name;
  const thingKey = new Map<string, string>();
  for (const t of file.things) {
    const fields = Object.entries(t.fields ?? {}).map(([field, value]) => ({ field, value })); // the place's own fields
    const thing = newThing(made, world.key, t.name, t.kinds.map(kindKey), { summary: t.summary, fields });
    thingKey.set(t.name, thing.key);
    made.push(thing);
  }
  for (const t of file.things) {
    if (!t.in || !world.tree) continue;
    made.push(newLink(made, world.key, thingKey.get(t.name)!, world.tree, thingKey.get(t.in)!));
  }
  const groupKind = linkKindsIn(made, world.key).find((k) => k.name === groupKindName)?.key;
  for (const g of file.groups ?? []) {
    if (!groupKind) continue;
    for (const member of g.members) made.push(newLink(made, world.key, thingKey.get(member)!, groupKind, thingKey.get(g.group)!));
  }
}

// --- Making world items: one way for each (owner, 30 Nov: "one core mechanism for adding new instances
// that can be called from anywhere") --------------------------------------------------------------
// Each takes what's wanted beyond the essentials as `extra`. A blank name makes a draft (key ""): its
// card gives it a key once it's named.

export function newThing(items: Item[], world: string, name: string, kinds: string[], extra: Partial<Thing> = {}): Thing {
  const key = name.trim() ? newKey(items, world, "thing", name) : "";
  return { key, kind: "thing", world, name: name.trim(), kinds, fields: [], ...extra };
}

export function newThingKind(items: Item[], world: string, name: string, extra: Partial<ThingKind> = {}): ThingKind {
  const key = name.trim() ? newKey(items, world, "thing-kind", name) : "";
  return { key, kind: "thing-kind", world, name: name.trim(), fields: [], ...extra };
}

// A feature, preset, package or group of features (owner, 5 Dec).
export function newFeature(items: Item[], world: string, name: string, form: Feature["form"], extra: Partial<Feature> = {}): Feature {
  const key = name.trim() ? newKey(items, world, "feature", name) : "";
  return { key, kind: "feature", world, name: name.trim(), form, ...extra };
}

export function featuresIn(items: Item[], world: string, form?: Feature["form"]): Feature[] {
  const all = inWorld(items, world, "feature");
  return form ? all.filter((f) => f.form === form) : all;
}

// A link kind with what its sort starts with: a tree its (empty) list of items at the top; a link
// container "part of", its ends differing (links in, an item holding them).
export function newLinkKind(items: Item[], world: string, name: string, hierarchy: LinkKind["hierarchy"], extra: Partial<LinkKind> = {}): LinkKind {
  const key = name.trim() ? newKey(items, world, "link-kind", name) : "";
  const bySort = hierarchy === "links" ? { reverseName: "part of", endsDiffer: true } : hierarchy === "one parent" ? { inScope: [] } : {};
  // A flavour runs as its parent unless set (owner, 6 Dec), so it gets no way of its own.
  const way = extra.flavourOf ? {} : { direction: "one-way" as const };
  return { key, kind: "link-kind", world, name: name.trim(), ...way, hierarchy, ...bySort, ...extra };
}

// A copy of an item (owner, 2 Dec): its kinds, look, entry, fields, other names and tags, as a draft
// with no name, so its card opens to name it. Its links (where it sits, its connectors, a group's
// members) aren't copied: copy a tree or branch for those.
export function copyOfThing(items: Item[], key: string): Thing | undefined {
  const source = thingOf(items, key);
  if (!source) return undefined;
  const { key: _key, name: _name, excludedMembers: _ex, startsAt: _at, ...content } = source;
  return { ...structuredClone(content), key: "", name: "" };
}

// The other name an item goes by in one tree, if it has one there (owner, 2 Dec: "functional other
// names"): its name and the kind it counts as in that tree.
export function shownAs(thing: Thing, tree: string | undefined): ThingName | undefined {
  return tree ? (thing.otherNames ?? []).find((n) => n.shownIn === tree) : undefined;
}

// --- Links ---------------------------------------------------------------------------------------

export function newLink(items: Item[], world: string, from: string, linkKind: string, to: string): Link {
  const key = newKey(items, world, "link", `${from.split(".").pop()}-${linkKind.split(".").pop()}-${to.split(".").pop()}`);
  return { key, kind: "link", world, name: "", from, linkKind, to };
}

// --- Removing ------------------------------------------------------------------------------------

// An item renamed, or given other templates, in place (owner's parked list: "The Diagram as a main
// editing tool … still to come: rename and change kind in place"). Its key stays, so its links, fields and
// places on the Diagram stay too. Every item keeps at least one template (owner, 28 Nov), only the world's
// own; a template taken off takes the name it was shown by with it (Thing.kindNames). Misfits are
// flagged where they're shown, never undone here.
export function changeThing(items: Item[], key: string, change: { name?: string; kinds?: string[] }): { items: Item[]; problem?: string } {
  const thing = thingOf(items, key);
  if (!thing) return { items, problem: "That item isn't in the world any more." };
  const name = change.name === undefined ? thing.name : change.name.trim();
  if (!name) return { items, problem: "An item needs a name." };
  const known = new Set(thingKindsIn(items, thing.world).map((k) => k.key));
  const kinds = change.kinds === undefined ? thing.kinds : [...new Set(change.kinds)].filter((k) => known.has(k));
  if (kinds.length === 0) return { items, problem: "Every item has an item template: choose one." };
  const kindNames = (thing.kindNames ?? []).filter((n) => kinds.includes(n.kind));
  const { kindNames: _, ...rest } = thing;
  const next: Thing = { ...rest, name, kinds, ...(kindNames.length ? { kindNames } : {}) };
  return { items: items.map((i) => (i.key === key ? next : i)) };
}

// A thing goes with its links; what it held is left at the top of that tree, still in its
// scope (owner, 28 Nov), one level up being a choice the owner makes. Links that were stretches of it,
// or that it stood for, stay: they're just no longer part of it. It comes off every tree's lists (in
// scope, taken out), so a new item given the same name, and so the same key, doesn't inherit them
// (owner, 6 Dec).
export function removeThing(items: Item[], key: string): Item[] {
  const trees = new Set(items.filter((i) => i.kind === "link-kind" && i.hierarchy === "one parent").map((i) => i.key));
  const held = items.filter((i): i is Link => i.kind === "link" && i.to === key && trees.has(i.linkKind));
  const kept = items.map((i) => {
    if (i.kind !== "link-kind" || !trees.has(i.key)) return i;
    const up = held.filter((l) => l.linkKind === i.key).map((l) => l.from);
    return withoutFromTree(up.length ? { ...i, inScope: [...new Set([...(i.inScope ?? []), ...up])] } : i, key);
  });
  return kept
    .filter((i) => i.key !== key && !(i.kind === "link" && (i.from === key || i.to === key)))
    .map((i) => (i.kind === "link" && (i.partOf?.includes(key) || i.asThing === key) ? withoutThing(i, key) : i));
}

// A tree with an item off its lists: in scope, and (a derived tree) taken out. Unchanged if on neither.
function withoutFromTree(tree: LinkKind, key: string): LinkKind {
  if (!(tree.inScope ?? []).includes(key) && !(tree.takenOut ?? []).includes(key)) return tree;
  const { takenOut, ...rest } = tree;
  const out = (takenOut ?? []).filter((k) => k !== key);
  return { ...rest, ...(tree.inScope ? { inScope: tree.inScope.filter((k) => k !== key) } : {}), ...(out.length ? { takenOut: out } : {}) };
}

function withoutThing(link: Link, key: string): Link {
  const { partOf, asThing, ...rest } = link;
  const kept = (partOf ?? []).filter((k) => k !== key);
  return { ...rest, ...(kept.length ? { partOf: kept } : {}), ...(asThing && asThing !== key ? { asThing } : {}) };
}

// A thing kind goes from every thing that has it; their fields filled under it become one-offs; its
// flavours become flavours of its own parent (or of nothing).
export function removeThingKind(items: Item[], key: string): Item[] {
  const parent = thingKindOf(items, key)?.flavourOf;
  return items
    .filter((i) => i.key !== key)
    .map((i) => (i.kind === "thing-kind" && i.flavourOf === key ? { ...i, flavourOf: parent } : i))
    .map((i) => (i.kind === "thing" && i.kinds.includes(key) ? { ...i, kinds: i.kinds.filter((k) => k !== key), fields: i.fields.map((f) => (f.of === key ? { field: f.field, value: f.value } : f)) } : i));
}

// Everything that makes up a world: the world itself (with its Diagram placings) and its items.
export function worldItems(items: Item[], world: string): Item[] {
  return items.filter((i) => i.key === world || (isWorldItem(i) && (i as { world: string }).world === world));
}

// A world under a new key (owner, 1 Dec: copy a world; import one alongside the one it came from):
// every key that starts with the world's ("averland." …) and every reference to it is moved across.
// Nothing outside the world refers into it, so nothing else changes.
export function rekeyWorld(worldItems: Item[], from: string, to: string, name?: string): Item[] {
  const move = (v: unknown): unknown => {
    if (typeof v === "string") return v === from ? to : v.startsWith(`${from}.`) ? `${to}.${v.slice(from.length + 1)}` : v;
    if (Array.isArray(v)) return v.map(move);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "name" || k === "description" || k === "summary" || k === "notes" ? x : move(x)]));
    return v;
  };
  return worldItems.map((i) => {
    const moved = move(i) as Item;
    return i.key === from && name ? { ...moved, name } : moved;
  });
}

// A copy of a world, side by side with it, named as given.
export function copyWorld(items: Item[], world: string, name: string): { items: Item[]; key: string } {
  const key = newWorldKey(items, name);
  return { items: [...items, ...rekeyWorld(worldItems(items, world), world, key, name.trim())], key };
}

export function removeWorld(items: Item[], world: string): Item[] {
  return items.filter((i) => i.key !== world && !(isWorldItem(i) && (i as { world: string }).world === world));
}

// A new world's trees start with whatever sits loose at their top in scope, as an existing world's did
// when scope came in (owner, 28 Nov). (Kept here, not in places.ts, which reads this file.)
function inScopeAtTheTop(made: Item[]): Item[] {
  return made.map((i) => {
    if (i.kind !== "link-kind" || i.hierarchy !== "one parent" || (i.inScope ?? []).length > 0) return i;
    const linked = new Set(made.filter((l): l is Link => l.kind === "link" && l.linkKind === i.key).flatMap((l) => [l.from, l.to]));
    const takes = new Set(i.scope ?? []);
    const loose = made.filter((t): t is Thing => t.kind === "thing" && t.world === i.world && !linked.has(t.key) && (takes.size === 0 || t.kinds.some((k) => takes.has(k))));
    return { ...i, inScope: loose.map((t) => t.key) };
  });
}
