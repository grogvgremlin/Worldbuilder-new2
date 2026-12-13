// World items grouped by containment: an item's parent, its contents, its path, and the tree.
// Design: design/world-structure.md §3 (hierarchy is a kind of link with stricter rules: one parent
// at a time, no loops; "different views (geography, politics) are different link kinds"), §4
// (containment is a tree link kind), §11 (a loop is an error; the rest warns).
// A world can have several trees (owner, 25 Nov: by province, by terrain …): any link kind declared
// "one parent". The world names its main one (`tree`), used wherever no tree is chosen.
// Every function here takes the tree to follow as its last argument; left out, the main tree.

import type { Item, Link, LinkKind, Thing } from "../items/items";
import { linksIn, newLink, thingsIn } from "./world";
import { rememberedFor } from "./lookups";
import { fitsTree, refusal, linkKindsOf } from "./kinds";
import { holdsAs } from "./containers";

// The first tree in the order: used wherever no tree is chosen (owner, 26 Nov: no "main", just priority).
export function firstTree(items: Item[], world: string): string | undefined {
  return linkKindsOf(items, world, "one parent")[0]?.key;
}

function treeOrMain(items: Item[], world: string, tree?: string): string | undefined {
  return tree ?? firstTree(items, world);
}

// The links of one tree. A derived tree's are worked out (owner, 2 Dec): its own links (moves), then
// its base's for every item it doesn't move, take out or put at its top; a link to an item taken out
// climbs to that item's own container.
function treeLinks(items: Item[], world: string, tree?: string): Link[] {
  // Once per list of items and tree (large worlds, 13 Dec: worked out again for every box).
  return rememberedFor(items, `tree links|${world}|${tree ?? ""}`, () => Object.freeze(treeLinksWorkedOut(items, world, tree)) as Link[]);
}

// An item's children's keys in one tree, by its key.
function childKeys(items: Item[], world: string, tree?: string): Map<string, string[]> {
  return rememberedFor(items, `child keys|${world}|${tree ?? ""}`, () => {
    const out = new Map<string, string[]>();
    for (const l of treeLinks(items, world, tree)) out.set(l.to, [...(out.get(l.to) ?? []), l.from]);
    return out;
  });
}

function treeLinksWorkedOut(items: Item[], world: string, tree?: string, seen: Set<string> = new Set()): Link[] {
  const kind = treeOrMain(items, world, tree);
  if (!kind) return [];
  const own = linksIn(items, world).filter((l) => l.linkKind === kind);
  const stored = storedTree(items, kind);
  if (!stored?.basedOn || seen.has(kind) || !storedTree(items, stored.basedOn)) return own;
  seen.add(kind);
  const base = treeLinksWorkedOut(items, world, stored.basedOn, seen);
  const baseParent = new Map(base.map((l) => [l.from, l.to]));
  const inBranch = stored.basedOnBranch ? branchOf(base, stored.basedOnBranch) : null;
  const out = new Set(stored.takenOut ?? []);
  const moved = new Set([...own.map((l) => l.from), ...(stored.inScope ?? [])]);
  const climb = (to: string | undefined): string | undefined => {
    const passed = new Set<string>();
    while (to && out.has(to) && !passed.has(to)) (passed.add(to), (to = ownParent.get(to) ?? baseParent.get(to)));
    return to;
  };
  const ownParent = new Map(own.map((l) => [l.from, l.to]));
  const following = base.filter((l) => !moved.has(l.from) && !out.has(l.from) && (!inBranch || (inBranch.has(l.from) && l.from !== stored.basedOnBranch)));
  // Moved here into an item taken out (or into one gone with it): gone from this tree, with what it
  // holds (owner, 6 Dec). What a taken-out item held when it was taken out was moved up then.
  const gone = goneWith(out, own, following);
  const followed = following.filter((l) => !gone.has(l.from)).map((l) => ({ ...l, linkKind: kind, to: climb(l.to)! })).filter((l) => l.to);
  const kept = own.filter((l) => !out.has(l.from) && !gone.has(l.from));
  return [...kept, ...followed];
}

// What's gone from a derived tree with its taken-out items: an item moved into one, and, in turn,
// anything inside an item gone (by a move here or by following the base).
function goneWith(out: Set<string>, own: Link[], following: Link[]): Set<string> {
  const gone = new Set<string>();
  const into = (to: string) => gone.has(to);
  let grew = true;
  while (grew) {
    grew = false;
    for (const l of own) if (!out.has(l.from) && !gone.has(l.from) && (out.has(l.to) || into(l.to))) (gone.add(l.from), (grew = true));
    for (const l of following) if (!gone.has(l.from) && into(l.to)) (gone.add(l.from), (grew = true));
  }
  return gone;
}

// Whether an item is out of a derived tree because it, or something it sits in here, was taken out.
function outHere(items: Item[], world: string, thing: string, tree: string): boolean {
  const stored = storedTree(items, tree);
  if (!stored?.basedOn) return false;
  if ((stored.takenOut ?? []).includes(thing)) return true;
  if (isInScope(items, world, thing, tree)) return false;
  const own = linksIn(items, world).find((l) => l.linkKind === tree && l.from === thing);
  return !!own && outHere(items, world, own.to, tree);
}

function storedTree(items: Item[], key: string | undefined): LinkKind | undefined {
  return items.find((i): i is LinkKind => i.kind === "link-kind" && i.key === key);
}

// An item and everything under it, by these links.
function branchOf(links: Link[], top: string): Set<string> {
  const inside = new Set([top]);
  let found = true;
  while (found) {
    found = false;
    for (const l of links) if (inside.has(l.to) && !inside.has(l.from)) (inside.add(l.from), (found = true));
  }
  return inside;
}

// What a derived tree's base says an item's parent is (null at the top or with no base).
function baseParentOf(items: Item[], world: string, thing: string, tree: string): string | null {
  const base = storedTree(items, tree)?.basedOn;
  return base ? parentOf(items, world, thing, base) : null;
}

// An item's parent, or null at the top. With more than one (from an upload), the first; the second
// is flagged by `flagsIn`.
export function parentOf(items: Item[], world: string, thing: string, tree?: string): string | null {
  return treeLinks(items, world, tree).find((l) => l.from === thing)?.to ?? null;
}

export function childrenOf(items: Item[], world: string, thing: string, tree?: string): Thing[] {
  // Every item's children, by name, worked out together once per list of items (large worlds, 13 Dec).
  const all = rememberedFor(items, `children|${world}|${tree ?? ""}`, () => {
    const keys = childKeys(items, world, tree);
    const parentsOf = new Map<string, Set<string>>();
    for (const [parent, children] of keys) for (const c of children) parentsOf.set(c, (parentsOf.get(c) ?? new Set()).add(parent));
    const out = new Map<string, Thing[]>();
    for (const t of thingsIn(items, world)) for (const parent of parentsOf.get(t.key) ?? []) out.set(parent, [...(out.get(parent) ?? []), t]);
    return new Map([...out].map(([parent, children]) => [parent, Object.freeze(byName(children)) as Thing[]]));
  });
  return all.get(thing) ?? [];
}

// Everything inside an item, at any depth.
export function descendantsOf(items: Item[], world: string, thing: string, tree?: string): Thing[] {
  const out: Thing[] = [];
  const seen = new Set([thing]);
  const walk = (key: string) => {
    for (const child of childrenOf(items, world, key, tree)) {
      if (seen.has(child.key)) continue; // a loop from an upload: don't walk forever
      seen.add(child.key);
      out.push(child);
      walk(child.key);
    }
  };
  walk(thing);
  return out;
}

// From the top down to the item itself: The Empire › Averland › Averheim.
export function pathOf(items: Item[], world: string, thing: string, tree?: string): Thing[] {
  const things = new Map(thingsIn(items, world).map((t) => [t.key, t]));
  const path: Thing[] = [];
  const seen = new Set<string>();
  let at: string | null = thing;
  while (at && !seen.has(at) && things.has(at)) {
    seen.add(at);
    path.unshift(things.get(at)!);
    at = parentOf(items, world, at, tree);
  }
  return path;
}

// --- Scope (owner, 28 Nov: "loose" is now "out of scope") -----------------------------------------
// An item is in a tree's scope when it's in the tree (inside something, or holding something), or
// brought in at the top though it holds nothing yet (kept on the tree: `inScope`). Everything else
// the tree would take is out of scope: offered at the side of the Diagram, to be brought in.

// A derived tree's scope also takes its base's top (or its branch's top item), less what it takes out.
function scopeList(items: Item[], tree: string | undefined, seen: Set<string> = new Set()): string[] {
  const kind = storedTree(items, tree);
  if (!kind) return [];
  const own = kind.inScope ?? [];
  if (!kind.basedOn || seen.has(kind.key) || !storedTree(items, kind.basedOn)) return own;
  seen.add(kind.key);
  const from = kind.basedOnBranch ? [kind.basedOnBranch] : scopeList(items, kind.basedOn, seen);
  const out = new Set(kind.takenOut ?? []);
  return [...new Set([...own, ...from])].filter((k) => !out.has(k));
}

export function isInScope(items: Item[], world: string, thing: string, tree?: string): boolean {
  const kind = treeOrMain(items, world, tree);
  return treeLinks(items, world, kind).some((l) => l.from === thing || l.to === thing) || scopeList(items, kind).includes(thing);
}

// The items at the top of the tree: in scope, with nothing above them. One the tree doesn't take is
// left out unless it holds something here: then it's drawn, flagged, so what it holds and its flags
// can be reached (owner, 8 Dec: errors shown for items "never visible" in the tree).
export function topPlaces(items: Item[], world: string, tree?: string): Thing[] {
  const kind = treeOrMain(items, world, tree);
  const links = treeLinks(items, world, kind);
  const hasParent = new Set(links.map((l) => l.from));
  const holds = new Set(links.map((l) => l.to));
  const top = new Set(scopeList(items, kind));
  return byName(thingsIn(items, world).filter((t) => !hasParent.has(t.key) && (holds.has(t.key) || (top.has(t.key) && fitsTree(items, world, kind, t.key)))));
}

// Brings an item into a tree's scope at the top (or keeps it there).
export function bringIntoScope(items: Item[], tree: string, thing: string): Item[] {
  return putBack(items, tree, thing).map((i) => (i.kind === "link-kind" && i.key === tree && !(i.inScope ?? []).includes(thing) ? { ...i, inScope: [...(i.inScope ?? []), thing] } : i));
}

// Off a derived tree's taken-out list (it's back in this tree).
function putBack(items: Item[], tree: string, thing: string): Item[] {
  return items.map((i) => (i.kind === "link-kind" && i.key === tree && (i.takenOut ?? []).includes(thing) ? withTakenOut(i, i.takenOut!.filter((k) => k !== thing)) : i));
}

function withTakenOut(kind: LinkKind, list: string[]): LinkKind {
  const { takenOut: _t, ...rest } = kind;
  return list.length ? { ...rest, takenOut: list } : rest;
}

function dropFromScopeList(items: Item[], tree: string, thing: string): Item[] {
  return items.map((i) => (i.kind === "link-kind" && i.key === tree && (i.inScope ?? []).includes(thing) ? { ...i, inScope: i.inScope!.filter((k) => k !== thing) } : i));
}

// Takes an item out of a tree's scope: out of its container, off the top. What it held moves up to the
// top, still in scope (nothing else leaves with it).
export function removeFromScope(items: Item[], world: string, thing: string, tree?: string): Item[] {
  const kind = treeOrMain(items, world, tree);
  if (!kind) return items;
  // A derived tree: taken out here only; what it held moves up to its container here (worked out).
  if (storedTree(items, kind)?.basedOn) {
    // What was moved inside it here moves up now, to where it sits here (or the top).
    const up = parentOf(items, world, thing, kind);
    for (const l of linksIn(items, world).filter((x) => x.linkKind === kind && x.to === thing)) {
      items = up ? items.map((i) => (i.key === l.key ? { ...l, to: up } : i)) : bringIntoScope(items.filter((i) => i.key !== l.key), kind, l.from);
    }
    const kept = dropFromScopeList(items.filter((i) => !(i.kind === "link" && i.world === world && i.linkKind === kind && i.from === thing)), kind, thing);
    return kept.map((i) => (i.kind === "link-kind" && i.key === kind ? withTakenOut(i, [...new Set([...(i.takenOut ?? []), thing])]) : i));
  }
  let out = items;
  for (const child of childrenOf(items, world, thing, kind)) out = setParent(out, world, child.key, null, kind).items;
  out = out.filter((i) => !(i.kind === "link" && i.world === world && i.linkKind === kind && i.from === thing));
  return dropFromScopeList(out, kind, thing);
}

// Out of scope with everything under it (owner, 8 Dec: "if I take an item out of scope the option
// should be given to take all branch items out of scope"): the deepest first, then the item.
export function removeBranchFromScope(items: Item[], world: string, thing: string, tree?: string): Item[] {
  const kind = treeOrMain(items, world, tree);
  if (!kind) return items;
  let out = items;
  for (const d of descendantsOf(items, world, thing, kind).reverse()) out = removeFromScope(out, world, d.key, kind);
  return removeFromScope(out, world, thing, kind);
}

// Earlier (before 28 Nov) a tree showed its loose items unless it hid them (all, or chosen ones). On
// first reading, those it showed are brought into scope at the top (owner, 28 Nov: "keep them in
// scope"), and the old settings go.
export function upgradeScopes(items: Item[]): Item[] {
  let out = items;
  for (const kind of items.filter((i): i is LinkKind => i.kind === "link-kind" && i.hierarchy === "one parent" && i.inScope === undefined)) {
    const links = treeLinks(out, kind.world, kind.key);
    const linked = new Set(links.flatMap((l) => [l.from, l.to]));
    const shown = kind.loose === "hide" ? [] : thingsIn(out, kind.world).filter((t) => !linked.has(t.key) && fitsTree(out, kind.world, kind.key, t.key) && !(kind.hiddenHere ?? []).includes(t.key)).map((t) => t.key);
    out = out.map((i) => {
      if (i !== kind) return i;
      const { loose, hiddenHere, ...rest } = kind;
      return { ...rest, inScope: shown };
    });
  }
  return out;
}

// Puts an item inside another (or at the top, with null), in one tree. Refused if it would make a
// loop: an item can't be inside itself or anything it holds.
export function setParent(items: Item[], world: string, thing: string, parent: string | null, tree?: string): { items: Item[]; problem?: string } {
  const kind = treeOrMain(items, world, tree);
  if (!kind) return { items, problem: "this world has no tree link kind (World → Kinds)" };
  if (parent === thing) return { items, problem: "an item can't be inside itself" };
  if (parent && descendantsOf(items, world, thing, kind).some((d) => d.key === parent)) return { items, problem: "that item is inside this one already" };
  const wrong = parent ? refusal(items, world, kind, "from", thing) ?? refusal(items, world, kind, "to", parent) : null;
  if (wrong) return { items, problem: wrong };
  const kept = putBack(items.filter((i) => !(i.kind === "link" && i.world === world && i.linkKind === kind && i.from === thing)), kind, thing);
  // A derived tree, put back where its base has it: the difference goes (owner, 2 Dec).
  if (storedTree(items, kind)?.basedOn && sameAsBase(kept, world, thing, parent, kind)) return { items: dropFromScopeList(kept, kind, thing) };
  // At the top, it stays in scope (owner, 28 Nov); inside something, it's in the tree by its link.
  if (!parent) return { items: bringIntoScope(kept, kind, thing) };
  // The parent becomes a tree container, or refuses if it's another sort (owner, 30 Nov).
  const holding = holdsAs(kept, world, parent, kind);
  if (holding.problem) return { items, problem: holding.problem };
  // A container out of scope comes into scope at the top as it takes something in.
  // In a derived tree, one taken out (or inside one) stays out, and what goes inside goes out too (6 Dec).
  const placed = isInScope(holding.items, world, parent, kind) || outHere(holding.items, world, parent, kind) ? holding.items : bringIntoScope(holding.items, kind, parent);
  return { items: [...dropFromScopeList(placed, kind, thing), newLink(placed, world, thing, kind, parent)] };
}

// What holds these items, at every level up one tree (owner, 8 Dec: "can the highlighting of an error
// run up the tree"): the containers above each, not the items themselves. A loop from an upload stops.
export function holdersOf(items: Item[], world: string, keys: Iterable<string>, tree?: string): Set<string> {
  const out = new Set<string>();
  for (const key of keys) {
    let up = parentOf(items, world, key, tree);
    while (up && !out.has(up)) {
      out.add(up);
      up = parentOf(items, world, up, tree);
    }
  }
  return out;
}

// Into another tree with the rest of its branch (owner, 8 Dec: "take the rest of the branch with"):
// the item goes inside `parent` in `toTree`, and everything it holds in `fromTree` follows in the same
// shape. Anything already in `toTree` stays where it is there and is listed in `left` (what it holds
// still follows, under it). Refused as setParent refuses, for the item itself.
export function setParentWithBranch(items: Item[], world: string, thing: string, parent: string | null, fromTree: string, toTree: string): { items: Item[]; problem?: string; left: string[] } {
  const first = setParent(items, world, thing, parent, toTree);
  if (first.problem) return { items, problem: first.problem, left: [] };
  let out = first.items;
  const left: string[] = [];
  for (const d of descendantsOf(items, world, thing, fromTree)) {
    if (isInScope(items, world, d.key, toTree)) {
      left.push(d.key);
      continue;
    }
    const moved = setParent(out, world, d.key, parentOf(items, world, d.key, fromTree), toTree);
    if (moved.problem) left.push(d.key);
    else out = moved.items;
  }
  return { items: out, left };
}

function byName(things: Thing[]): Thing[] {
  return [...things].sort((a, b) => a.name.localeCompare(b.name));
}

// Loose (owner, 30 Nov: "not attached to a scope"): in no tree (neither linked in nor brought in at its
// top), no group, and no network (no connector at either end), and not holding links (a road).
export function looseItems(items: Item[], world: string): Thing[] {
  const links = linksIn(items, world);
  const attached = new Set(links.flatMap((l) => [l.from, l.to, ...(l.partOf ?? []), ...(l.asThing ? [l.asThing] : [])]));
  for (const k of linkKindsOf(items, world, "one parent")) for (const key of k.inScope ?? []) attached.add(key);
  return byName(thingsIn(items, world).filter((t) => !attached.has(t.key)));
}

// --- Derived trees: what differs from the base, and putting it back (owner, 2 Dec) -----------------

// Where the base would put an item in this derived tree: its base parent, or the top for a branch's
// top item.
function sameAsBase(items: Item[], world: string, thing: string, parent: string | null, tree: string): boolean {
  const kind = storedTree(items, tree)!;
  const base = kind.basedOnBranch === thing ? null : baseParentOf(items, world, thing, tree);
  return base === parent;
}

type Difference = { thing: string; what: "moved" | "top" | "out"; to?: string; base: string | null };

export function differencesOf(items: Item[], world: string, tree: string): Difference[] {
  const kind = storedTree(items, tree);
  if (!kind?.basedOn) return [];
  const base = (t: string) => (kind.basedOnBranch === t ? null : baseParentOf(items, world, t, tree));
  const moved = linksIn(items, world).filter((l) => l.linkKind === tree).map((l): Difference => ({ thing: l.from, what: "moved", to: l.to, base: base(l.from) }));
  const top = (kind.inScope ?? []).filter((t) => base(t) !== null).map((t): Difference => ({ thing: t, what: "top", base: base(t) }));
  const out = (kind.takenOut ?? []).map((t): Difference => ({ thing: t, what: "out", base: base(t) }));
  return [...moved, ...top, ...out];
}

// Back to following the base for this item.
export function revertDifference(items: Item[], world: string, tree: string, thing: string): Item[] {
  const kept = putBack(items.filter((i) => !(i.kind === "link" && i.world === world && i.linkKind === tree && i.from === thing)), tree, thing);
  return dropFromScopeList(kept, tree, thing);
}
