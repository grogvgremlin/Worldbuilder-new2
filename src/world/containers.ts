// What an item is as a container (owner, 30 Nov): one of none, a tree container, a group or a link
// container, never two. A tree container can hold in several trees (towns and areas: different views
// of the same thing). A group's kind is its template; members may come in by any group kind that takes
// them (owner, 1 Dec: "Place is allowed in Aver valley … the container information is irrelevant").
//   - containerOf: what it is, as stored, else worked out from its links (the first sort found);
//   - holdsAs: before anything is put in it by a link kind: a plain item becomes that sort of
//     container; a tree container takes another tree; the wrong sort is refused;
//   - setContainer: change what it is, after taking out whatever no longer fits (the card asks first);
//   - heldUnder: what it holds by each of its kinds, to say what a change would take out.
// Design: design/world-structure.md §3–4 (containment, groups); the owner's rules, build log 30 Nov.
import { linkKindIs } from "./kinds";
import type { Item, Link, LinkKind, Thing } from "../items/items";
import { linkKindsIn, linksIn } from "./world";

export type ContainerType = "none" | "tree" | "group" | "links";
export type Container = { type: ContainerType; kinds: string[] };

// Which sort of container a link kind makes of what it's put in.
export function containerTypeOf(kind: LinkKind | undefined): ContainerType {
  if (!kind || kind.hierarchy === "none") return "none";
  return kind.hierarchy === "one parent" ? "tree" : kind.hierarchy === "several parents" ? "group" : "links";
}

export const CONTAINER_WORDS: Record<ContainerType, string> = { none: "None", tree: "Tree", group: "Group", links: "Link container" };

export function containerOf(items: Item[], world: string, thing: string): Container {
  const item = items.find((i): i is Thing => i.kind === "thing" && i.key === thing);
  if (item?.container) return item.container;
  const held = heldUnder(items, world, thing);
  for (const type of ["tree", "group", "links"] as const) {
    const kinds = held.filter((h) => h.type === type).map((h) => h.kind);
    if (kinds.length) return { type, kinds: type === "tree" ? kinds : kinds.slice(0, 1) };
  }
  return { type: "none", kinds: [] };
}

// What it holds, by each link kind: its children in a tree, its members, the links that are part of it.
export function heldUnder(items: Item[], world: string, thing: string): { kind: string; type: ContainerType; links: Link[] }[] {
  const kinds = linkKindsIn(items, world);
  const out = new Map<string, { kind: string; type: ContainerType; links: Link[] }>();
  const add = (kind: string, link: Link) => {
    const type = containerTypeOf(kinds.find((k) => k.key === kind));
    if (!out.has(kind)) out.set(kind, { kind, type, links: [] });
    out.get(kind)!.links.push(link);
  };
  for (const l of linksIn(items, world)) {
    if (l.to === thing && containerTypeOf(kinds.find((k) => k.key === l.linkKind)) !== "none") add(l.linkKind, l);
    if (l.partOf?.includes(thing)) {
      const holder = kinds.find((k) => k.hierarchy === "links" && (k.expectsFrom ?? []).some((h) => linkKindIs(items, l.linkKind, h))) ?? kinds.find((k) => k.hierarchy === "links");
      if (holder) add(holder.key, l);
    }
  }
  return [...out.values()];
}

// Before something is put in `thing` by `linkKind`: it's made that sort of container if it's a plain
// item, a tree container takes another tree, and a container of another sort (or a group or link
// container of another kind) refuses, saying why.
export function holdsAs(items: Item[], world: string, thing: string, linkKind: string): { items: Item[]; problem?: string } {
  const kind = linkKindsIn(items, world).find((k) => k.key === linkKind);
  const type = containerTypeOf(kind);
  if (type === "none") return { items };
  const now = containerOf(items, world, thing);
  const name = items.find((i) => i.key === thing)?.name ?? thing;
  if (now.type !== "none" && now.type !== type) return { items, problem: `${name} is a ${CONTAINER_WORDS[now.type].toLowerCase()} container, not a ${CONTAINER_WORDS[type].toLowerCase()} one (change it on its card)` };
  if (now.kinds.includes(linkKind) || (now.type !== "none" && type !== "tree" && now.kinds.length > 0)) return { items: store(items, thing, now) };
  return { items: store(items, thing, { type, kinds: [...now.kinds, linkKind] }) };
}

// Sets what it is. What it holds that the new setting doesn't take is taken out first: children move to
// the top of their tree, memberships go, links stop being part of it.
export function setContainer(items: Item[], world: string, thing: string, next: Container): Item[] {
  const leaving = new Set(heldUnder(items, world, thing).filter((h) => h.type !== next.type || !next.kinds.includes(h.kind)).flatMap((h) => h.links.map((l) => l.key)));
  const leavingLinks = items.filter((i): i is Link => i.kind === "link" && leaving.has(i.key) && i.to === thing);
  // A child taken out of a tree stays in that tree, at the top.
  const toTop = new Map<string, string[]>();
  for (const l of leavingLinks) toTop.set(l.linkKind, [...(toTop.get(l.linkKind) ?? []), l.from]);
  const kept = items
    .filter((i) => !(i.kind === "link" && leaving.has(i.key) && i.to === thing))
    .map((i) => (i.kind === "link" && leaving.has(i.key) && i.partOf?.includes(thing) ? withoutPart(i, thing) : i))
    .map((i) => (i.kind === "link-kind" && i.hierarchy === "one parent" && toTop.has(i.key) ? { ...i, inScope: [...new Set([...(i.inScope ?? []), ...toTop.get(i.key)!])] } : i));
  return next.type === "none" ? store(kept, thing, undefined) : store(kept, thing, next);
}

function withoutPart(link: Link, thing: string): Link {
  const rest = (link.partOf ?? []).filter((k) => k !== thing);
  const { partOf, ...other } = link;
  return rest.length ? { ...other, partOf: rest } : other;
}

function store(items: Item[], thing: string, container: Container | undefined): Item[] {
  return items.map((i) => {
    if (i.kind !== "thing" || i.key !== thing) return i;
    const { container: _old, ...rest } = i;
    return container && container.type !== "none" ? { ...rest, container: { type: container.type, kinds: container.kinds } } : rest;
  });
}
