// Groups of item templates, and templates tucked away (owner, 11 Dec): "a quick way of creating a group
// of templates of the same sort to broadly categorise them, and to be able to drag and drop them into
// those groups … templates may be part of more than 1 group and parents should ask if their children
// should be added"; "a flag on the template to be able to hide certain ones - mainly thinking here that a
// bunch are generic parents … this is not just the end of the inheritance, some of the useful templates
// are mid line".
// Only how Kinds shows templates: a group holds nothing else and changes no item. Stored on the world
// (Sandbox.kindGroups); the flag on the template (ThingKind.tucked).
// Build log "11 Dec 2026: World — template groups on a board; tucked templates; Everything else".

import type { Item, Sandbox, ThingKind } from "../items/items";
import { flavoursOf, kindTree } from "./kinds";
import { thingKindsIn } from "./world";

export type KindGroup = { key: string; name: string; kinds: string[] };

function worldOf(items: Item[], world: string): Sandbox | undefined {
  return items.find((i): i is Sandbox => i.kind === "sandbox" && i.key === world);
}

function withGroups(items: Item[], world: string, change: (groups: KindGroup[]) => KindGroup[]): Item[] {
  return items.map((i) => {
    if (i.kind !== "sandbox" || i.key !== world) return i;
    const next = change(i.kindGroups ?? []);
    const out = { ...i, kindGroups: next };
    if (next.length === 0) delete (out as Partial<Sandbox>).kindGroups;
    return out;
  });
}

// The world's groups, each holding only templates still in the world.
export function kindGroupsOf(items: Item[], world: string): KindGroup[] {
  const keys = new Set(thingKindsIn(items, world).map((k) => k.key));
  return (worldOf(items, world)?.kindGroups ?? []).map((g) => ({ ...g, kinds: g.kinds.filter((k) => keys.has(k)) }));
}

export function addKindGroup(items: Item[], world: string, name: string): { items: Item[]; key?: string; problem?: string } {
  const clean = name.trim();
  if (!clean) return { items, problem: "A group needs a name." };
  const groups = kindGroupsOf(items, world);
  if (groups.some((g) => g.name.toLowerCase() === clean.toLowerCase())) return { items, problem: `There's a group called ${clean} already.` };
  let n = groups.length + 1;
  while (groups.some((g) => g.key === `group-${n}`)) n++;
  const key = `group-${n}`;
  return { items: withGroups(items, world, (gs) => [...gs, { key, name: clean, kinds: [] }]), key };
}

export function renameKindGroup(items: Item[], world: string, group: string, name: string): Item[] {
  return name.trim() ? withGroups(items, world, (gs) => gs.map((g) => (g.key === group ? { ...g, name: name.trim() } : g))) : items;
}

export function removeKindGroup(items: Item[], world: string, group: string): Item[] {
  return withGroups(items, world, (gs) => gs.filter((g) => g.key !== group));
}

// Adds templates to a group (those there already stay once).
export function addToKindGroup(items: Item[], world: string, group: string, kinds: string[]): Item[] {
  return withGroups(items, world, (gs) => gs.map((g) => (g.key === group ? { ...g, kinds: [...new Set([...g.kinds, ...kinds])] } : g)));
}

export function removeFromKindGroup(items: Item[], world: string, group: string, kind: string): Item[] {
  return withGroups(items, world, (gs) => gs.map((g) => (g.key === group ? { ...g, kinds: g.kinds.filter((k) => k !== kind) } : g)));
}

// Dragged from one group to another: out of the first, into the second (with `more`, its flavours if
// asked, into the second only).
export function moveToKindGroup(items: Item[], world: string, from: string, to: string, kind: string, more: string[] = []): Item[] {
  return addToKindGroup(removeFromKindGroup(items, world, from, kind), world, to, [kind, ...more]);
}

// A template's flavours, all the way down, in tree order: what a parent asks to bring with it.
export function flavoursInOrder(items: Item[], world: string, kind: string): ThingKind[] {
  const below = new Set(flavoursOf(items, world, kind).map((k) => k.key));
  return kindTree(items, world).map((t) => t.kind).filter((k) => below.has(k.key));
}

export function setTucked(items: Item[], kind: string, tucked: boolean): Item[] {
  return items.map((i) => {
    if (i.kind !== "thing-kind" || i.key !== kind) return i;
    const out = { ...i, tucked: true };
    if (!tucked) delete (out as Partial<ThingKind>).tucked;
    return out;
  });
}

// The groups a template is in.
export function groupsOfKind(items: Item[], world: string, kind: string): KindGroup[] {
  return kindGroupsOf(items, world).filter((g) => g.kinds.includes(kind));
}
