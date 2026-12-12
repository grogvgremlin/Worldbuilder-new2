// What each Kinds board holds, and where its groups are kept (owner, 12 Dec: "Packages gets the board view
// as well. Same for events and models, model packages should be split in the same way as features and
// their packages … start with the same viewing templates that we currently have"; "In Features change the
// 'Types' to be the same sort of thing").
//   - item templates: their flavour tree; groups in Sandbox.kindGroups; tucked ones;
//   - features: their flavour tree; the groups are the feature types themselves (a type is a feature, form
//     "group", that rules can name), a feature in several (`in`, `alsoIn`);
//   - feature packages, field packages, events, models, model packages: groups in Sandbox.boardGroups.
// Board: board.tsx. Groups: src/world/board-groups.ts.

import type { Feature, Item } from "../../../items/items";
import type { Nav } from "../../App";
import type { BoardEntry, BoardSource } from "./board";
import { kindTree } from "../../../world/kinds";
import { featuresIn, newFeature } from "../../../world/world";
import { featureTypes, setFeatureTypes } from "../../../world/features";
import { setTucked } from "../../../world/kind-groups";
import { addGroup, addToGroup, groupsOn, removeFromGroup, removeGroup, renameGroup, type Board } from "../../../world/board-groups";

// A board whose groups are kept in board-groups.ts.
export function storedSource(world: string, board: Board, items: Item[], entries: BoardEntry[], allName: string, open: (key: string) => void, more: Partial<BoardSource> = {}): BoardSource {
  return {
    id: `${world}|${board}`,
    entries,
    groups: groupsOn(items, world, board),
    allName,
    addGroup: (its, name) => addGroup(its, world, board, name),
    renameGroup: (its, g, name) => renameGroup(its, world, board, g, name),
    removeGroup: (its, g) => removeGroup(its, world, board, g),
    addTo: (its, g, keys) => addToGroup(its, world, board, g, keys),
    removeFrom: (its, g, key) => removeFromGroup(its, world, board, g, key),
    open,
    ...more,
  };
}

// Item templates, flavours under their parents.
export function templateSource(items: Item[], nav: Nav, world: string, showTucked: boolean, only?: (key: string) => boolean): BoardSource {
  const entries = kindTree(items, world)
    .map((t) => t.kind)
    .filter((k) => !only || only(k.key))
    .map((k) => ({ key: k.key, name: k.name, icon: k.icon, parent: k.flavourOf, tucked: k.tucked }));
  return storedSource(world, "templates", items, entries, "All templates", (key) => nav.open({ name: "thing-kind", key }), {
    onNew: (key) => nav.open({ name: "new-item", world, kind: key, title: `A new ${entries.find((e) => e.key === key)?.name ?? "item"}` }),
    tuck: (its, key, tucked) => setTucked(its, key, tucked),
    showTucked,
  });
}

// In tree order: each one, then those under it (by `parent`), the rest by name.
export function inTreeOrder(entries: BoardEntry[]): BoardEntry[] {
  const keys = new Set(entries.map((e) => e.key));
  const byName = (a: BoardEntry, b: BoardEntry) => a.name.localeCompare(b.name);
  const out: BoardEntry[] = [];
  const walk = (parent: string | undefined, seen: string[]) => {
    for (const e of entries.filter((x) => (parent ? x.parent === parent : !x.parent || !keys.has(x.parent))).sort(byName)) {
      if (seen.includes(e.key)) continue;
      out.push(e);
      walk(e.key, [...seen, e.key]);
    }
  };
  walk(undefined, []);
  return out;
}

// Features: the types are the groups (owner, 12 Dec). A new type is a feature of form "group".
export function featureSource(items: Item[], nav: Nav, world: string): BoardSource {
  const all = featuresIn(items, world);
  const types = all.filter((f) => f.form === "group").sort((a, b) => a.name.localeCompare(b.name));
  const features = all.filter((f) => f.form === "feature");
  const entries = inTreeOrder(features.map((f) => ({ key: f.key, name: f.name, parent: f.flavourOf })));
  const featureOf = (its: Item[], key: string) => its.find((i): i is Feature => i.kind === "feature" && i.key === key);
  const retype = (its: Item[], key: string, change: (types: string[]) => string[]) => {
    const f = featureOf(its, key);
    return f ? setFeatureTypes(its, key, change(featureTypes(f))) : its;
  };
  return {
    id: `${world}|feature-types`,
    entries,
    groups: types.map((t) => ({ key: t.key, name: t.name, kinds: features.filter((f) => featureTypes(f).includes(t.key)).map((f) => f.key) })),
    allName: "All features",
    groupWord: "type",
    addGroup: (its, name) => {
      const clean = name.trim();
      if (types.some((t) => t.name.toLowerCase() === clean.toLowerCase())) return { items: its, problem: `There's a type called ${clean} already.` };
      return { items: [...its, newFeature(its, world, clean, "group")] };
    },
    renameGroup: (its, g, name) => its.map((i) => (i.kind === "feature" && i.key === g ? { ...i, name: name.trim() } : i)),
    openGroup: (g) => nav.open({ name: "feature", key: g }),
    addTo: (its, g, keys) => keys.reduce((out, k) => retype(out, k, (ts) => (ts.includes(g) ? ts : [...ts, g])), its),
    removeFrom: (its, g, key) => retype(its, key, (ts) => ts.filter((t) => t !== g)),
    open: (key) => nav.open({ name: "feature", key }),
    hint: "Drag a feature into a type (a feature can be of several types); between types to move it; back to All features to take it out. Tap one to open it; Open on a type for its card (the rules it's named in).",
  };
}

