// Groups on a Kinds board (owner, 11 Dec, for item templates; 12 Dec: "Packages gets the board view as
// well. Same for events and models … why don't we start with the same viewing templates that we currently
// have - there's a fairly strong pattern going"). A group only sorts what a board shows: it changes
// nothing it holds, and something can be in several groups.
// Stored on the world: item templates' in Sandbox.kindGroups (kept from 11 Dec), every other board's in
// Sandbox.boardGroups[board]. Feature types are features themselves (form "group"), not stored here.
// Build log "12 Dec 2026: World — boards on every Kinds list".

import type { Item, Sandbox } from "../items/items";

export type Board = "templates" | "feature-packages" | "field-packages" | "events" | "event-templates" | "models" | "model-packages";
export type BoardGroup = { key: string; name: string; kinds: string[] };

function worldOf(items: Item[], world: string): Sandbox | undefined {
  return items.find((i): i is Sandbox => i.kind === "sandbox" && i.key === world);
}

function stored(items: Item[], world: string, board: Board): BoardGroup[] {
  const w = worldOf(items, world);
  return (board === "templates" ? w?.kindGroups : w?.boardGroups?.[board]) ?? [];
}

function withGroups(items: Item[], world: string, board: Board, change: (groups: BoardGroup[]) => BoardGroup[]): Item[] {
  return items.map((i) => {
    if (i.kind !== "sandbox" || i.key !== world) return i;
    const next = change(stored(items, world, board));
    const out: Sandbox = { ...i };
    if (board === "templates") {
      if (next.length) out.kindGroups = next;
      else delete out.kindGroups;
      return out;
    }
    const all = { ...(i.boardGroups ?? {}), [board]: next };
    if (!next.length) delete all[board];
    if (Object.keys(all).length) out.boardGroups = all;
    else delete out.boardGroups;
    return out;
  });
}

// A board's groups, each holding only what's still in the world.
export function groupsOn(items: Item[], world: string, board: Board): BoardGroup[] {
  const keys = new Set(items.filter((i) => "world" in i && i.world === world).map((i) => i.key));
  return stored(items, world, board).map((g) => ({ ...g, kinds: g.kinds.filter((k) => keys.has(k)) }));
}

export function addGroup(items: Item[], world: string, board: Board, name: string): { items: Item[]; key?: string; problem?: string } {
  const clean = name.trim();
  if (!clean) return { items, problem: "A group needs a name." };
  const groups = groupsOn(items, world, board);
  if (groups.some((g) => g.name.toLowerCase() === clean.toLowerCase())) return { items, problem: `There's a group called ${clean} already.` };
  let n = groups.length + 1;
  while (groups.some((g) => g.key === `group-${n}`)) n++;
  const key = `group-${n}`;
  return { items: withGroups(items, world, board, (gs) => [...gs, { key, name: clean, kinds: [] }]), key };
}

export function renameGroup(items: Item[], world: string, board: Board, group: string, name: string): Item[] {
  return name.trim() ? withGroups(items, world, board, (gs) => gs.map((g) => (g.key === group ? { ...g, name: name.trim() } : g))) : items;
}

export function removeGroup(items: Item[], world: string, board: Board, group: string): Item[] {
  return withGroups(items, world, board, (gs) => gs.filter((g) => g.key !== group));
}

// Adds to a group (those there already stay once).
export function addToGroup(items: Item[], world: string, board: Board, group: string, keys: string[]): Item[] {
  return withGroups(items, world, board, (gs) => gs.map((g) => (g.key === group ? { ...g, kinds: [...new Set([...g.kinds, ...keys])] } : g)));
}

export function removeFromGroup(items: Item[], world: string, board: Board, group: string, key: string): Item[] {
  return withGroups(items, world, board, (gs) => gs.map((g) => (g.key === group ? { ...g, kinds: g.kinds.filter((k) => k !== key) } : g)));
}

// The groups one thing is in, set from its card (owner, 12 Dec: "allow it to select multiple, add the
// same to items builds"): in each of `groups`, out of every other.
export function setGroupsOf(items: Item[], world: string, board: Board, key: string, groups: string[]): Item[] {
  return withGroups(items, world, board, (gs) => gs.map((g) => {
    const want = groups.includes(g.key);
    const has = g.kinds.includes(key);
    if (want === has) return g;
    return { ...g, kinds: want ? [...g.kinds, key] : g.kinds.filter((k) => k !== key) };
  }));
}
