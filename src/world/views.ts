// The Diagram's views (owner, 28–30 Nov): a tree, networks shown together, or groups shown together;
// their keys, what each would take but doesn't hold (out of scope), and a network's own layout.
// A network as a diagram (owner, 27 Nov: "a link type treated like a tree view: loose items, hide
// items, the network … in diagrams and across the whole link network"). A connection link kind
// (hierarchy none) chosen in the Diagram: the items joined by it are boxes, its links the lines
// between them. Laid out automatically, then wherever the owner drags them (kept per link kind and
// direction, as trees are). Items that fit the link kind but are on none of its links are loose:
// shown after the rest, or hidden, all or one by one, as in a tree.
// Design: design/world-structure.md §3 (different views are different link kinds; topics are display
// groupings of link kinds), §5 (abstract views); spec/session-20-notes-3.md §0.1 (a canvas as another
// view on the same structure).

import { withLinkFlavours } from "./kinds";
import type { Item, Thing } from "../items/items";
import { fitsTree, linkKindsOf, linkKindTree, misfit, refusal } from "./kinds";
import { linkKindsIn, linksIn, thingsIn } from "./world";
import { effectiveMembers, isOnlyAGroup } from "./groups";
import { childrenOf, isInScope, looseItems, topPlaces } from "./places";
import type { Flag } from "./positions";
import { itemName, rememberedFor } from "./lookups";

// The Loose view (owner, 1 Dec: "a blank sandbox to build items in before I have any connectors or
// groups"): every loose item (in no tree, group or network, holding no links), and new ones made there.
export const LOOSE = "loose:";

export function isLoose(key: string | undefined): boolean {
  return key === LOOSE;
}

// Several network types shown at once (owner, 28 Nov) are one view, keyed "networks:a,b" (its hand
// placing is kept under that key); one alone is keyed by its own key, as before.
const NETWORKS = "networks:";

export function networksViewKey(kinds: string[]): string {
  const sorted = [...new Set(kinds)].sort();
  return sorted.length === 1 ? sorted[0] : `${NETWORKS}${sorted.join(",")}`;
}

// The network types a view key shows.
export function kindsOfView(key: string | string[]): string[] {
  if (Array.isArray(key)) return key;
  return key.startsWith(NETWORKS) ? key.slice(NETWORKS.length).split(",").filter(Boolean) : [key];
}

export function isNetwork(items: Item[], world: string, key: string | undefined): boolean {
  if (!key) return false;
  if (key.startsWith(NETWORKS)) return true;
  return linkKindsIn(items, world).some((k) => k.key === key && k.hierarchy === "none");
}

// Items joined to one another by this link kind, each with who it's joined to.
function neighbours(items: Item[], world: string, kind: string | string[]): Map<string, Set<string>> {
  const kinds = withLinkFlavours(items, world, kindsOfView(kind)); // a network type shows its flavours too (owner, 1 Dec)
  const out = new Map<string, Set<string>>();
  for (const l of linksIn(items, world).filter((l) => kinds.includes(l.linkKind))) {
    if (!out.has(l.from)) out.set(l.from, new Set());
    if (!out.has(l.to)) out.set(l.to, new Set());
    out.get(l.from)!.add(l.to);
    out.get(l.to)!.add(l.from);
  }
  return out;
}

// What the network shows (owner, 28 Nov): its joined items (in scope: they have a connector of this
// type), then the items brought into its workspace to be joined (in scope for now, not stored).
export function networkItems(items: Item[], world: string, kind: string | string[], workspace: string[] = []): { joined: Thing[]; loose: Thing[] } {
  const near = neighbours(items, world, kind);
  const joined = thingsIn(items, world).filter((t) => near.has(t.key));
  const loose = thingsIn(items, world).filter((t) => workspace.includes(t.key) && !near.has(t.key));
  return { joined, loose };
}

// Out of scope (owner, 28 Nov; one function for every view, 30 Nov): what the view would take but
// doesn't hold, by name.
//   - "tree" (keys: the trees shown): items one of them takes, in none of them (neither linked in nor
//     brought in at its top);
//   - "network" (keys: its network types): items a type would join with no connector of them, and
//     not in the workspace;
//   - "group" (keys: the groups): items a group kind takes as a member, in none of the groups and not
//     one of them.
export function outOfScope(items: Item[], world: string, view: "tree" | "network" | "group", keys: string[], workspace: string[] = []): Thing[] {
  // Once per list of items and view (large worlds, 13 Dec).
  return rememberedFor(items, `out of scope|${world}|${view}|${keys.join(",")}|${workspace.join(",")}`, () => Object.freeze(outOfScopeWorkedOut(items, world, view, keys, workspace)) as Thing[]);
}

function outOfScopeWorkedOut(items: Item[], world: string, view: "tree" | "network" | "group", keys: string[], workspace: string[]): Thing[] {
  const takes = (t: Thing): boolean => {
    // Several trees shown (owner, 6 Dec): one of them would take it, and none of them holds it.
    if (view === "tree") return keys.some((k) => fitsTree(items, world, k, t.key)) && !keys.some((k) => isInScope(items, world, t.key, k));
    if (view === "network") return !near.has(t.key) && !workspace.includes(t.key) && keys.some((k) => misfit(items, world, k, "from", t.key) === null || misfit(items, world, k, "to", t.key) === null);
    return !keys.includes(t.key) && !inGroups.has(t.key) && linkKindsOf(items, world, "several parents").some((k) => !refusal(items, world, k.key, "from", t.key));
  };
  const near = view === "network" ? neighbours(items, world, keys) : new Set<string>();
  const inGroups = new Set(view === "group" ? keys.flatMap((g) => effectiveMembers(items, world, g).map((m) => m.thing.key)) : []);
  return thingsIn(items, world).filter(takes).sort((a, b) => a.name.localeCompare(b.name));
}

// Each separate part of the network (items reachable from one another), its items in layers: the
// best-joined item first, then those one link away, then two … Parts with more items come first.
export function networkLayers(items: Item[], world: string, kind: string | string[]): Thing[][][] {
  const near = neighbours(items, world, kind);
  const things = new Map(networkItems(items, world, kind).joined.map((t) => [t.key, t]));
  const degree = (k: string) => near.get(k)?.size ?? 0;
  const order = [...things.values()].sort((a, b) => degree(b.key) - degree(a.key) || a.name.localeCompare(b.name));
  const seen = new Set<string>();
  const parts: Thing[][][] = [];
  for (const start of order) {
    if (seen.has(start.key)) continue;
    seen.add(start.key);
    const layers: Thing[][] = [[start]];
    for (;;) {
      const next: Thing[] = [];
      for (const t of layers[layers.length - 1]) {
        for (const n of [...(near.get(t.key) ?? [])].sort()) {
          if (seen.has(n) || !things.has(n)) continue;
          seen.add(n);
          next.push(things.get(n)!);
        }
      }
      if (next.length === 0) break;
      layers.push(next.sort((a, b) => a.name.localeCompare(b.name)));
    }
    parts.push(layers);
  }
  return parts.sort((a, b) => b.flat().length - a.flat().length);
}

// --- Several trees on one Diagram (owner, 2 Dec: "view multiple trees in one go", to draw *rules* between
// the titles' tree and the places'): each tree drawn as its own block, side by side, keyed "trees:a,b".
// An item in two of them is in both: its box keys are "tree::item", read as for groups (memberOfBox).
export const TREES = "trees:";

export function treesViewKey(trees: string[]): string {
  return `${TREES}${[...new Set(trees)].join(",")}`;
}

export function treesOfView(key: string | undefined): string[] {
  return key?.startsWith(TREES) ? key.slice(TREES.length).split(",").filter(Boolean) : [];
}

// --- Groups as mini diagrams (owner, 28 Nov: "I kind of see them as mini diagrams"): each chosen group a
// frame holding its members' boxes; no lines. Keyed "groups:a,b". A member of two chosen groups is in
// both frames: its box keys are "group::member".
export const GROUPS = "groups:";

export function groupsViewKey(groups: string[]): string {
  return `${GROUPS}${[...new Set(groups)].sort().join(",")}`;
}

export function groupsOfView(key: string): string[] {
  return key.startsWith(GROUPS) ? key.slice(GROUPS.length).split(",").filter(Boolean) : [];
}

// A group view's box: "group::item", or "group::item@2" for a second copy (owner, 30 Nov: drawn as trees).
export function memberOfBox(boxKey: string): string {
  return boxKey.includes("::") ? boxKey.slice(boxKey.indexOf("::") + 2).split("@")[0] : boxKey;
}

export function groupOfBox(boxKey: string): string | null {
  return boxKey.includes("::") ? boxKey.slice(0, boxKey.indexOf("::")) : null;
}

// Which of the network types shown a box is selected in (owner, 30 Nov: its selected look follows its
// network): the first it has a connector of, else the first shown.
export function networkOfThing(items: Item[], world: string, kinds: string[], thing: string): string | undefined {
  const links = linksIn(items, world);
  return kinds.find((k) => links.some((l) => l.linkKind === k && (l.from === thing || l.to === thing))) ?? kinds[0];
}

// The Diagram view a flag opens on (owner, 6 Dec: the ⚠ "should offer: open the card, or open the
// tree"), and the items to pick there: a link's own tree, network or group; an item's first tree it
// sits in; else none (a link that is part of an item has no view of its own).
export function viewOfFlag(items: Item[], world: string, flag: Flag): { type: "tree" | "network" | "group"; kind: string; items: string[] } | undefined {
  const link = flag.link;
  if (link) {
    const kind = linkKindsIn(items, world).find((k) => k.key === link.linkKind);
    const ends = [link.from, link.to];
    if (kind?.hierarchy === "one parent") return { type: "tree", kind: kind.key, items: ends };
    if (kind?.hierarchy === "none") return { type: "network", kind: kind.key, items: ends };
    if (kind?.hierarchy === "several parents") return { type: "group", kind: link.to, items: [link.from] };
    return undefined;
  }
  if (!flag.item) return undefined;
  const tree = linkKindsOf(items, world, "one parent").find((t) => isInScope(items, world, flag.item!, t.key));
  return tree ? { type: "tree", kind: tree.key, items: [flag.item] } : undefined;
}

// The network type a network view starts on when none is chosen (owner, 6 Dec: it opened on an
// empty Airway): the first, in the Kinds order with parents before their flavours, that has
// connectors; none has any, the first.
export function firstNetwork(items: Item[], world: string): string | undefined {
  const types = linkKindTree(items, world, "none").map((t) => t.kind.key);
  const used = new Set(linksIn(items, world).map((l) => l.linkKind));
  return types.find((k) => used.has(k)) ?? types[0];
}

// --- Stepping through a view (owner, 8 Dec: "a 'next item' to each item which cycles through the view") --

// The items of a Diagram view in order: each tree shown, top down (an item's contents after it, by
// name), an item once; the networks shown: the items their connectors join, by name; the groups shown:
// each group's members in turn; the Loose view: its items, by name.
export type ViewSpec = { type: "tree" | "network" | "group" | "loose"; trees: string[]; networks: string[]; groups: string[] };

export function viewOrder(items: Item[], world: string, view: ViewSpec): string[] {
  const out: string[] = [];
  const add = (key: string) => !out.includes(key) && out.push(key);
  const byName = (keys: string[]) => keys.map((k) => thingsIn(items, world).find((t) => t.key === k)).filter((t): t is Thing => !!t).sort((a, b) => a.name.localeCompare(b.name)).map((t) => t.key);
  if (view.type === "tree") {
    for (const tree of view.trees) {
      const walk = (key: string, seen: Set<string>) => {
        if (seen.has(key)) return; // a loop from an upload
        seen.add(key);
        add(key);
        for (const c of childrenOf(items, world, key, tree)) walk(c.key, seen);
      };
      for (const top of topPlaces(items, world, tree).filter((t) => !isOnlyAGroup(items, world, t.key))) walk(top.key, new Set()); // as drawn
    }
  } else if (view.type === "network") {
    const kinds = new Set(withLinkFlavours(items, world, view.networks));
    byName([...new Set(linksIn(items, world).filter((l) => kinds.has(l.linkKind)).flatMap((l) => [l.from, l.to]))]).forEach(add);
  } else if (view.type === "group") {
    for (const g of view.groups) byName(effectiveMembers(items, world, g).map((m) => m.thing.key)).forEach(add);
  } else looseItems(items, world).forEach((t) => add(t.key));
  return out;
}

// The one before and after an item in that order, round the ends; none when it isn't in the view.
export function stepsAround(order: string[], key: string): { before?: string; after?: string; at: number } {
  const at = order.indexOf(key);
  if (at < 0 || order.length < 2) return { at };
  return { before: order[(at - 1 + order.length) % order.length], after: order[(at + 1) % order.length], at };
}

// Everything not shown in a view's list (owner, 11 Dec: "diagram lists show all should be adding a box
// which shows everything that's not in the view … on a single tree anything that's not in a tree and
// not Loose and not out of scope is completely hidden, and those were the things I wanted to expose"):
// each item in none of `shown`, with where it is instead (the trees, networks and groups it's in).
export function elsewhereOf(items: Item[], world: string, shown: Set<string>): { thing: Thing; where: string }[] {
  const kinds = new Map(linkKindsIn(items, world).map((k) => [k.key, k]));
  const where = new Map<string, Set<string>>();
  const note = (thing: string | undefined, what: string | undefined) => {
    if (!thing || !what) return;
    if (!where.has(thing)) where.set(thing, new Set());
    where.get(thing)!.add(what);
  };
  for (const l of linksIn(items, world)) {
    const kind = kinds.get(l.linkKind);
    const name = !kind ? undefined : kind.hierarchy === "several parents" ? `group ${itemName(items, l.to, "?")}` : `${kind.hierarchy === "one parent" ? "tree" : "network"} ${kind.name}`;
    note(l.from, name);
    if (kind?.hierarchy !== "several parents") note(l.to, name);
  }
  for (const k of linkKindsOf(items, world, "one parent")) for (const key of k.inScope ?? []) note(key, `tree ${k.name}`);
  return thingsIn(items, world)
    .filter((t) => !shown.has(t.key))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => ({ thing: t, where: [...(where.get(t.key) ?? [])].join(", ") || "not taken by this view" }));
}
