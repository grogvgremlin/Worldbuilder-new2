// A tree as a diagram: where each box goes, laid out automatically, then wherever the owner dragged
// it (owner, 25 Nov: "turn it vertical", "drag the boxes around, the branch moving with it or not").
// Design: design/world-structure.md §5 (abstract views laid out by containment; "Background owns the
// look"): positions are only how the tree is drawn, kept on the world per tree and direction.

import type { Item, LinkKind, Sandbox, Thing } from "../items/items";
import { containerOf } from "./containers";
import { childrenOf, descendantsOf, topPlaces } from "./places";
import { isOnlyAGroup, membersOf } from "./groups";
import { refusal } from "./kinds";
import { worldOf } from "./world";
import { GROUPS, groupsOfView, isLoose, isNetwork, networkItems, networkLayers, TREES, treesOfView } from "./views";
import { effectiveMembers } from "./groups";

export type Direction = "across" | "down";
export const ROOT = "(world)"; // the world itself, at the root; never stored as an item

export const NODE_W = 132;
export const NODE_H = 34;
const ACROSS = { depthStep: 168, leafStep: 44 }; // across: depth runs right, leaves run down
const DOWN = { depthStep: 84, leafStep: NODE_W + 14 }; // down: depth runs down, leaves run right

// A box: its top-left corner, the box above it in the tree, and how many items it holds (any depth)
// and, folded, how many of those are hidden (owner, 26 Nov: "a collapse button on a container").
export type Box = { key: string; thing: Thing | null; parent: string | null; x: number; y: number; holds: number; hidden: number };

// Leaves one step apart; a parent centred on its children. A network (a connection link kind) is laid
// out by its own rule: networkLayout.
export function autoLayout(items: Item[], world: string, tree: string | undefined, direction: Direction, folded: Set<string> = new Set(), workspace: string[] = []): Box[] {
  if (tree?.startsWith(GROUPS)) return groupLayout(items, world, groupsOfView(tree), direction).boxes;
  if (isNetwork(items, world, tree)) return networkLayout(items, world, tree!, direction, workspace);
  if (isLoose(tree)) return looseLayout(items, world, direction, workspace);
  if (tree?.startsWith(TREES)) return treesLayout(items, world, treesOfView(tree), direction, folded, workspace);
  const step = direction === "across" ? ACROSS : DOWN;
  const boxes: Box[] = [];
  let leaf = 0;
  const place = (thing: Thing | null, key: string, depth: number, parent: string | null, children: Thing[]): number => {
    const holds = thing ? descendantsOf(items, world, key, tree).length : 0;
    const shown = folded.has(key) ? [] : children; // a folded box hides its branch
    const spots = shown.map((c) => place(c, c.key, depth + 1, key, childrenOf(items, world, c.key, tree)));
    const spot = spots.length ? (spots[0] + spots[spots.length - 1]) / 2 : leaf++ * step.leafStep;
    const along = depth * step.depthStep;
    const hidden = folded.has(key) ? holds : 0;
    boxes.push(direction === "across" ? { key, thing, parent, x: along, y: spot, holds, hidden } : { key, thing, parent, x: spot, y: along, holds, hidden });
    return spot;
  };
  const tops = topPlaces(items, world, tree).filter((t) => !isOnlyAGroup(items, world, t.key));
  place(null, ROOT, 0, null, tops);
  return boxes;
}

// Several trees: each laid out as on its own, without its world box, one block after another (across:
// one under the other; down: side by side). Box keys "tree::item"; folded keys are read the same way.
// Each tree's root box is that tree ("tree::(world)", owner, 2 Dec: "the trees do need to be bracketed"),
// its top items branching from it; no world box above them.
// Items brought into the view but in none of its trees (owner, 2 Dec: "just go into empty space") come
// last, one row (across: one column) of boxes keyed "(loose)::item".
export const LOOSE_BLOCK = "(loose)";

function treesLayout(items: Item[], world: string, trees: string[], direction: Direction, folded: Set<string>, workspace: string[] = []): Box[] {
  const out: Box[] = [];
  let offset = 0;
  for (const tree of trees) {
    const prefix = `${tree}::`;
    const foldedHere = new Set([...folded].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)));
    const boxes = autoLayout(items, world, tree, direction, foldedHere);
    if (boxes.length === 0) continue;
    const across = direction === "across";
    const least = Math.min(...boxes.map((b) => (across ? b.y : b.x)));
    const most = Math.max(...boxes.map((b) => (across ? b.y : b.x)));
    for (const b of boxes) {
      const parent = b.parent ? prefix + b.parent : null;
      const moved = across ? { x: b.x, y: b.y - least + offset } : { x: b.x - least + offset, y: b.y };
      out.push({ ...b, ...moved, key: prefix + b.key, parent });
    }
    offset += most - least + (across ? NODE_H * 3 : NODE_W * 1.8);
  }
  const loose = workspace.map((k) => items.find((t): t is Thing => t.kind === "thing" && t.key === k)).filter((t): t is Thing => !!t);
  loose.forEach((t, n) => {
    const spot = n * (direction === "across" ? NODE_H * 1.6 : NODE_W * 1.15);
    out.push({ key: `${LOOSE_BLOCK}::${t.key}`, thing: t, parent: null, x: direction === "across" ? 0 : spot, y: direction === "across" ? offset + spot : offset, holds: 0, hidden: 0 });
  });
  return out;
}

function savedFor(items: Item[], world: string, tree: string | undefined, direction: Direction) {
  return worldOf(items, world)?.diagrams?.find((d) => d.tree === tree && d.direction === direction);
}

// The boxes as drawn: where the owner put them, else where the layout puts them.
export function arrangedLayout(items: Item[], world: string, tree: string | undefined, direction: Direction, folded: Set<string> = new Set(), workspace: string[] = []): Box[] {
  const saved = new Map((savedFor(items, world, tree, direction)?.positions ?? []).map((p) => [p.thing, p]));
  return autoLayout(items, world, tree, direction, folded, workspace).map((b) => {
    const p = saved.get(b.key);
    return p ? { ...b, x: p.x, y: p.y } : b;
  });
}

// A network: each part in layers out from its best-joined item (across: layers run right, an item's
// layer down the page; down: the other way round); parts one after another; loose items in a last
// row (across: column) after them. No world box: a network has no top.
export function networkLayout(items: Item[], world: string, kind: string, direction: Direction, workspace: string[] = []): Box[] {
  const step = direction === "across" ? ACROSS : DOWN;
  const boxes: Box[] = [];
  const put = (thing: Thing, along: number, spot: number) =>
    boxes.push(direction === "across" ? { key: thing.key, thing, parent: null, x: along * step.depthStep, y: spot * step.leafStep, holds: 0, hidden: 0 } : { key: thing.key, thing, parent: null, x: spot * step.leafStep, y: along * step.depthStep, holds: 0, hidden: 0 });
  let start = 0; // the first free spot along the leaf axis
  for (const layers of networkLayers(items, world, kind)) {
    const widest = Math.max(...layers.map((l) => l.length));
    layers.forEach((layer, along) => layer.forEach((t, n) => put(t, along, start + n + (widest - layer.length) / 2)));
    start += widest + 1;
  }
  const loose = networkItems(items, world, kind, workspace).loose; // the workspace: brought in to be joined
  const perLine = 6;
  loose.forEach((t, n) => put(t, n % perLine, start + Math.floor(n / perLine)));
  return boxes;
}

// The Loose view: the items given (the loose ones, and any kept on screen while the view is open), in
// rows of five by name; no world box.
function looseLayout(items: Item[], world: string, direction: Direction, keys: string[]): Box[] {
  const step = direction === "across" ? ACROSS : DOWN;
  const things = keys.map((k) => items.find((i): i is Thing => i.kind === "thing" && i.world === world && i.key === k)).filter((t): t is Thing => !!t).sort((a, b) => a.name.localeCompare(b.name));
  const perRow = 5;
  return things.map((thing, n) => {
    const [col, row] = [n % perRow, Math.floor(n / perRow)];
    return { key: thing.key, thing, parent: null, x: col * (direction === "across" ? step.depthStep : step.leafStep), y: row * (direction === "across" ? step.leafStep : step.depthStep), holds: 0, hidden: 0 };
  });
}

// Which boxes move when one is dragged: the box alone, or with everything under it in this tree (a
// network has no branches: the box alone).
export function boxesThatMove(items: Item[], world: string, tree: string | undefined, key: string, withBranch: boolean): string[] {
  if (!withBranch || isNetwork(items, world, tree) || isLoose(tree) || tree?.startsWith(GROUPS)) return [key];
  // Several trees (owner, 8 Dec: branches weren't following): a box is "tree::item"; its branch is in
  // its own tree, keyed the same way. A loose box has none.
  if (tree?.startsWith(TREES)) {
    const at = key.indexOf("::");
    const [own, item] = [key.slice(0, at), key.slice(at + 2)];
    if (at < 0 || own === LOOSE_BLOCK) return [key];
    return [key, ...descendantsOf(items, world, item, own).map((t) => `${own}::${t.key}`)];
  }
  return [key, ...descendantsOf(items, world, key, tree).map((t) => t.key)];
}

// Compact (owner, 8 Dec: "a compact view which returns things at the same level to the same level,
// brings everything in line (clustering non-branching items into a number of thumbnails … wide)"): the
// boxes laid out afresh from their parents, hand placing ignored. Each level in one line (across: a
// column; down: a row). Under each box, those that branch come first, each with its own branch; then
// its leaves (holding nothing shown), packed `perRow` to a row. A box is centred on what's under it.
// Several roots (several trees, loose boxes) one after another. Viewing only.
export function compactLayout(boxes: Box[], direction: Direction, perRow: number): Box[] {
  const across = direction === "across";
  const step = across ? ACROSS : DOWN;
  const gap = across ? NODE_W + 12 : NODE_H + 10; // between leaves side by side in a packed row
  const kids = new Map<string, Box[]>();
  for (const b of boxes) if (b.parent) kids.set(b.parent, [...(kids.get(b.parent) ?? []), b]);
  const out = new Map<string, Box>();
  let cursor = 0; // the next free spot along the leaves' way (across: down the page)
  const put = (b: Box, depth: number, spot: number, extra = 0) => {
    const along = depth * step.depthStep + extra;
    out.set(b.key, across ? { ...b, x: along, y: spot } : { ...b, x: spot, y: along });
  };
  const place = (b: Box, depth: number): number => {
    const under = kids.get(b.key) ?? [];
    if (under.length === 0) {
      const spot = cursor;
      cursor += step.leafStep;
      put(b, depth, spot);
      return spot;
    }
    const branching = under.filter((c) => (kids.get(c.key) ?? []).length > 0);
    const leaves = under.filter((c) => (kids.get(c.key) ?? []).length === 0);
    const spots = branching.map((c) => place(c, depth + 1));
    for (let i = 0; i < leaves.length; i += perRow) {
      const row = leaves.slice(i, i + perRow);
      row.forEach((c, n) => put(c, depth + 1, cursor, n * gap));
      spots.push(cursor);
      cursor += step.leafStep;
    }
    const spot = (Math.min(...spots) + Math.max(...spots)) / 2;
    put(b, depth, spot);
    return spot;
  };
  for (const root of boxes.filter((b) => !b.parent)) {
    place(root, 0);
    cursor += step.leafStep; // a little space between roots
  }
  return boxes.map((b) => out.get(b.key) ?? b);
}

// Keeps where boxes now are, moved by (dx, dy) from where they were drawn.
export function moveBoxes(items: Item[], world: string, tree: string | undefined, direction: Direction, keys: string[], dx: number, dy: number, workspace: string[] = []): Item[] {
  if (!tree) return items;
  const drawn = new Map(arrangedLayout(items, world, tree, direction, new Set(), workspace).map((b) => [b.key, b]));
  const moved = keys.filter((k) => drawn.has(k)).map((k) => ({ thing: k, x: Math.round(drawn.get(k)!.x + dx), y: Math.round(drawn.get(k)!.y + dy) }));
  return updateWorld(items, world, (w) => {
    const others = (w.diagrams ?? []).filter((d) => !(d.tree === tree && d.direction === direction));
    const kept = (savedFor(items, world, tree, direction)?.positions ?? []).filter((p) => !keys.includes(p.thing));
    return { ...w, diagrams: [...others, { tree, direction, positions: [...kept, ...moved] }] };
  });
}

// A place drawn as a thumbnail beside its spot on a road (owner, 1 Dec): where it was dragged, kept as
// an offset from that spot, with the view's boxes ("<place>@thumb"). Tidy forgets these too.
const THUMB = "@thumb";

export function thumbOffsets(items: Item[], world: string, tree: string | undefined, direction: Direction): Map<string, { x: number; y: number }> {
  const saved = savedFor(items, world, tree, direction)?.positions ?? [];
  return new Map(saved.filter((p) => p.thing.endsWith(THUMB)).map((p) => [p.thing.slice(0, -THUMB.length), { x: p.x, y: p.y }]));
}

export function setThumbOffset(items: Item[], world: string, tree: string | undefined, direction: Direction, place: string, offset: { x: number; y: number }): Item[] {
  if (!tree) return items;
  return updateWorld(items, world, (w) => {
    const others = (w.diagrams ?? []).filter((d) => !(d.tree === tree && d.direction === direction));
    const kept = (savedFor(items, world, tree, direction)?.positions ?? []).filter((p) => p.thing !== place + THUMB);
    return { ...w, diagrams: [...others, { tree, direction, positions: [...kept, { thing: place + THUMB, x: Math.round(offset.x), y: Math.round(offset.y) }] }] };
  });
}

// Forgets the hand placing for this tree and direction: back to the automatic layout.
export function tidyLayout(items: Item[], world: string, tree: string | undefined, direction: Direction): Item[] {
  return updateWorld(items, world, (w) => {
    const rest = (w.diagrams ?? []).filter((d) => !(d.tree === tree && d.direction === direction));
    return { ...w, diagrams: rest.length ? rest : undefined };
  });
}

export function hasHandPlacing(items: Item[], world: string, tree: string | undefined, direction: Direction): boolean {
  return (savedFor(items, world, tree, direction)?.positions.length ?? 0) > 0;
}

function updateWorld(items: Item[], world: string, change: (w: Sandbox) => Sandbox): Item[] {
  return items.map((i) => (i.kind === "sandbox" && i.key === world ? change(i) : i));
}

// Groups as mini diagrams (owner, 28 Nov): each group a frame, its members' boxes inside; frames one
// after another (across: in a row; down: in a column). Worked out each time, then wherever the owner
// arranged a box in its frame (owner, 30 Nov: groups get Arrange too), kept on the world as the
// diagram "group:<group key>", each box by its item key ("<item>@2" for a second copy).
// How a frame is drawn (owner, 30 Nov), the group's own setting unless the Diagram says otherwise:
//   - trees: what a member brings from a tree is drawn as that tree, its root labelled with the tree
//     ("in"); a member brought from two trees is two roots. Otherwise every member once, in a grid;
//   - repeatLines: an item drawn more than once in the frame has its copies ringed by a dotted line;
//   - nestedLines ("highlight groups"): a group in the group is ringed, with the members it brings.
// Rings stay inside their frame (owner, 30 Nov: "only within the group not across the whole screen";
// "go round the thumbnails rather than just end at them").
export type Frame = { group: Thing; x: number; y: number; w: number; h: number };
export type GroupLook = { trees: boolean; repeatLines: boolean; nestedLines: boolean; borderColour?: string; borderLine: "solid" | "dashed" | "dotted" };
// `hub`: a group in the group drawn in the frame itself; its rings are joined to it (owner, 1 Dec).
// Without one, the rings are joined one after another.
export type FrameRing = { boxes: string[]; why: "repeat" | "nested"; name: string; hub?: string };
export const GROUP_FRAME = "group:"; // a frame's hand placing, as a diagram on the world
const FRAME_PAD = 14;
const FRAME_TITLE = 40; // room for the group's name tab above its boxes
const TREE_NOTE = 18; // room for a tree's label above its root
const GAP = 12;

// A group's look: its group kind's (the kind of its first membership), else the defaults.
// A group's look: its group kind's (the template), else the defaults.
export function groupLookOf(items: Item[], world: string, group: Thing): GroupLook {
  const kind = containerOf(items, world, group.key).kinds[0] ?? membersOf(items, world, group.key)[0]?.linkKind.key;
  return lookFromStored(items.find((i): i is LinkKind => i.kind === "link-kind" && i.key === kind)?.groupLook);
}

// The stored settings (only what differs from the defaults) as a full look.
export function lookFromStored(look: LinkKind["groupLook"]): GroupLook {
  return { trees: look?.broughtTrees !== "as items", repeatLines: look?.repeatLines !== false, nestedLines: look?.nestedLines !== false, borderColour: look?.borderColour, borderLine: look?.borderLine ?? "dashed" };
}

type TreeNode = { thing: Thing; parent: number | null; depth: number };
type TreeBlock = { tree: string; nodes: TreeNode[] };

// What a member brings from one tree, as a tree: its root, then what it holds, skipping what the
// group won't take or has left out (their children hang from the nearest one shown).
function broughtTree(items: Item[], world: string, group: Thing, root: Thing, tree: string, linkKind: string): TreeBlock {
  const excluded = new Set(group.excludedMembers ?? []);
  const nodes: TreeNode[] = [{ thing: root, parent: null, depth: 0 }];
  const walk = (key: string, parent: number, depth: number) => {
    for (const c of childrenOf(items, world, key, tree)) {
      const shown = !excluded.has(c.key) && !refusal(items, world, linkKind, "from", c.key);
      if (shown) nodes.push({ thing: c, parent, depth });
      walk(c.key, shown ? nodes.length - 1 : parent, shown ? depth + 1 : depth);
    }
  };
  walk(root.key, 0, 1);
  return { tree, nodes };
}

// Where each node of a tree block sits: depth along, leaves one after another, a parent centred on
// its children. Returns [along, spot] per node.
function blockSpots(block: TreeBlock): { along: number; spot: number }[] {
  const out = block.nodes.map((n) => ({ along: n.depth, spot: 0 }));
  let leaf = 0;
  const place = (i: number): number => {
    const kids = block.nodes.map((n, j) => (n.parent === i ? j : -1)).filter((j) => j >= 0);
    const spots = kids.map(place);
    out[i].spot = spots.length ? (spots[0] + spots[spots.length - 1]) / 2 : leaf++;
    return out[i].spot;
  };
  place(0);
  return out;
}

export type GroupDrawing = { frames: Frame[]; boxes: Box[]; rings: FrameRing[]; notes: { box: string; text: string }[]; treeOf: Map<string, string> };

export function groupLayout(items: Item[], world: string, groups: string[], direction: Direction, lookFor: (group: Thing) => GroupLook = (g) => groupLookOf(items, world, g)): GroupDrawing {
  const frames: Frame[] = [];
  const boxes: Box[] = [];
  const rings: FrameRing[] = [];
  const notes: { box: string; text: string }[] = [];
  const treeOf = new Map<string, string>(); // a box in a tree block: that tree
  let at = 0;
  for (const key of groups) {
    const group = items.find((i): i is Thing => i.kind === "thing" && i.key === key);
    if (!group) continue;
    const look = lookFor(group);
    const direct = membersOf(items, world, key);
    const blocks = look.trees
      ? direct.flatMap((m) => (m.link.brings === "contents" ? (m.link.broughtFrom ?? []).map((t) => broughtTree(items, world, group, m.thing, t, m.linkKind.key)) : []))
      : [];
    const inTrees = new Set(blocks.flatMap((b) => b.nodes.map((n) => n.thing.key)));
    const flat = effectiveMembers(items, world, key).map((m) => m.thing).filter((t) => !inTrees.has(t.key)).sort((a, b) => a.name.localeCompare(b.name));
    // Box keys: the first copy of an item in this frame "group::item", the next "group::item@2" …
    const copies = new Map<string, number>();
    const boxKey = (thing: string) => {
      const n = (copies.get(thing) ?? 0) + 1;
      copies.set(thing, n);
      return n === 1 ? `${key}::${thing}` : `${key}::${thing}@${n}`;
    };
    // Where the frame goes: where the owner dragged it (owner, 1 Dec), else after the last one.
    const framePlaced = savedFor(items, world, `${GROUP_FRAME}${key}`, direction)?.positions.find((p) => p.thing === FRAME_SPOT);
    const [fx, fy] = framePlaced ? [framePlaced.x, framePlaced.y] : direction === "across" ? [at, 0] : [0, at];
    const local: Box[] = [];
    // The members not in a tree: a grid at the top.
    const cols = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(flat.length))));
    const rows = flat.length ? Math.ceil(flat.length / cols) : 0;
    flat.forEach((m, n) => local.push({ key: boxKey(m.key), thing: m, parent: null, x: FRAME_PAD + (n % cols) * (NODE_W + GAP), y: FRAME_TITLE + Math.floor(n / cols) * (NODE_H + 10), holds: 0, hidden: 0 }));
    let y = FRAME_TITLE + (rows ? rows * (NODE_H + 10) : 0);
    // Then each tree brought in, one under the other, its root labelled.
    for (const block of blocks) {
      const spots = blockSpots(block);
      const keys = block.nodes.map((n) => boxKey(n.thing.key));
      const top = y + TREE_NOTE;
      block.nodes.forEach((n, i) => {
        const [x, by] = direction === "across"
          ? [FRAME_PAD + spots[i].along * (NODE_W + 30), top + spots[i].spot * (NODE_H + 10)]
          : [FRAME_PAD + spots[i].spot * (NODE_W + GAP), top + spots[i].along * (NODE_H + 30)];
        local.push({ key: keys[i], thing: n.thing, parent: n.parent === null ? null : keys[n.parent], x, y: by, holds: 0, hidden: 0 });
        treeOf.set(keys[i], block.tree);
      });
      const treeName = items.find((i) => i.kind === "link-kind" && i.key === block.tree)?.name ?? "?";
      notes.push({ box: keys[0], text: `tree "${treeName}"` });
      y = Math.max(...local.slice(-block.nodes.length).map((b) => b.y + NODE_H)) + 14;
    }
    // Arranged by hand: where the owner put each box in this frame.
    const placed = new Map((savedFor(items, world, `${GROUP_FRAME}${key}`, direction)?.positions ?? []).map((p) => [p.thing, p]));
    for (const b of local) {
      const p = placed.get(b.key.slice(key.length + 2));
      if (p) Object.assign(b, { x: Math.max(4, p.x), y: Math.max(FRAME_TITLE - 6, p.y) });
    }
    // Rings, inside this frame: an item's copies; a group in the group with the members it brings.
    if (look.repeatLines) {
      const byThing = new Map<string, Box[]>();
      for (const b of local) if (b.thing) byThing.set(b.thing.key, [...(byThing.get(b.thing.key) ?? []), b]);
      for (const list of byThing.values()) if (list.length > 1) rings.push({ boxes: list.map((b) => b.key), why: "repeat", name: list[0].thing!.name });
    }
    if (look.nestedLines) {
      for (const m of direct.filter((d) => d.link.brings === "members")) {
        const theirs = new Set([m.thing.key, ...effectiveMembers(items, world, m.thing.key).map((x) => x.thing.key)]);
        // The group's own box first: its members' rings are joined to it, not to each other (owner, 1 Dec).
        const ringed = local.filter((b) => b.thing && theirs.has(b.thing.key)).sort((a, b) => Number(b.thing!.key === m.thing.key) - Number(a.thing!.key === m.thing.key));
        const hub = ringed.find((b) => b.thing!.key === m.thing.key)?.key;
        if (ringed.length) rings.push({ boxes: ringed.map((b) => b.key), why: "nested", name: m.thing.name, ...(hub ? { hub } : {}) });
      }
    }
    const right = Math.max(NODE_W + FRAME_PAD, ...local.map((b) => b.x + NODE_W));
    const bottom = Math.max(FRAME_TITLE + NODE_H, y - 14, ...local.map((b) => b.y + NODE_H));
    const h = bottom + FRAME_PAD;
    const fw = Math.max(right + FRAME_PAD, 180);
    frames.push({ group, x: fx, y: fy, w: fw, h });
    for (const b of local) boxes.push({ ...b, x: b.x + fx, y: b.y + fy });
    if (!framePlaced) at += (direction === "across" ? fw : h) + 36;
  }
  return { frames, boxes, rings, notes, treeOf };
}

// A frame dragged by its name tab (owner, 1 Dec: "I just want to drag a group around"): kept with the
// frame's own diagram as "@frame"; its boxes are kept relative to it, so they come along. Tidy forgets it.
const FRAME_SPOT = "@frame";

export function moveFrames(items: Item[], world: string, drawing: GroupDrawing, groups: string[], dx: number, dy: number, direction: Direction): Item[] {
  let out = items;
  for (const frame of drawing.frames.filter((f) => groups.includes(f.group.key))) {
    const view = `${GROUP_FRAME}${frame.group.key}`;
    const spot = { thing: FRAME_SPOT, x: Math.round(frame.x + dx), y: Math.round(frame.y + dy) };
    out = updateWorld(out, world, (w) => {
      const others = (w.diagrams ?? []).filter((d) => !(d.tree === view && d.direction === direction));
      const kept = (savedFor(out, world, view, direction)?.positions ?? []).filter((p) => p.thing !== FRAME_SPOT);
      return { ...w, diagrams: [...others, { tree: view, direction, positions: [...kept, spot] }] };
    });
  }
  return out;
}

// Keeps where boxes in group frames now are, moved by (dx, dy), each in its own frame's diagram.
export function moveGroupBoxes(items: Item[], world: string, drawing: GroupDrawing, keys: string[], dx: number, dy: number, direction: Direction): Item[] {
  let out = items;
  for (const frame of drawing.frames) {
    const g = frame.group.key;
    const mine = drawing.boxes.filter((b) => keys.includes(b.key) && b.key.startsWith(`${g}::`));
    if (mine.length === 0) continue;
    const view = `${GROUP_FRAME}${g}`;
    const moved = mine.map((b) => ({ thing: b.key.slice(g.length + 2), x: Math.round(b.x - frame.x + dx), y: Math.round(b.y - frame.y + dy) }));
    out = updateWorld(out, world, (w) => {
      const others = (w.diagrams ?? []).filter((d) => !(d.tree === view && d.direction === direction));
      const kept = (savedFor(out, world, view, direction)?.positions ?? []).filter((p) => !moved.some((m) => m.thing === p.thing));
      return { ...w, diagrams: [...others, { tree: view, direction, positions: [...kept, ...moved] }] };
    });
  }
  return out;
}
