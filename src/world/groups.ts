// Groups of places: area things, joined many-to-many (a place in several groups at once; groups
// overlapping), alongside the one-parent containment tree.
// Design: design/world-structure.md §4 ("areas of effect are area things linked by *in area*,
// many-to-many, spanning levels and meshes"; membership by hand, or later from a drawn shape, §5.1),
// §3 (a link kind declared "several parents": no loops); spec/foundations/reach.md §7.
// Which link kinds group is declared on the link kind (hierarchy "several parents"), never a name.
// Owner, 25 Nov: a border town's two halves each sit in their own province, and the town as a whole
// is a group of the two.

import type { Item, Link, LinkKind, Thing } from "../items/items";
import { linksIn, newLink, newThing, thingsIn } from "./world";
import { refusal, linkKindsOf } from "./kinds";
import { descendantsOf, firstTree } from "./places";
import { containerOf, holdsAs, setContainer } from "./containers";

export type Membership = { link: Link; linkKind: LinkKind; thing: Thing };

function groupLinks(items: Item[], world: string): { link: Link; linkKind: LinkKind }[] {
  const kinds = new Map(linkKindsOf(items, world, "several parents").map((k) => [k.key, k]));
  return linksIn(items, world)
    .filter((l) => kinds.has(l.linkKind))
    .map((l) => ({ link: l, linkKind: kinds.get(l.linkKind)! }));
}

// The groups a thing is in, by name.
export function groupsOf(items: Item[], world: string, thing: string): Membership[] {
  const things = new Map(thingsIn(items, world).map((t) => [t.key, t]));
  return groupLinks(items, world)
    .filter((g) => g.link.from === thing && things.has(g.link.to))
    .map((g) => ({ ...g, thing: things.get(g.link.to)! }))
    .sort((a, b) => a.thing.name.localeCompare(b.thing.name));
}

// The members of a group, by name.
export function membersOf(items: Item[], world: string, group: string): Membership[] {
  const things = new Map(thingsIn(items, world).map((t) => [t.key, t]));
  return groupLinks(items, world)
    .filter((g) => g.link.to === group && things.has(g.link.from))
    .map((g) => ({ ...g, thing: things.get(g.link.from)! }))
    .sort((a, b) => a.thing.name.localeCompare(b.thing.name));
}

// The world's groups: every item that has members, or is set as a group (an empty one, just made).
export function groupsIn(items: Item[], world: string): Thing[] {
  const keys = new Set(groupLinks(items, world).map((g) => g.link.to));
  return thingsIn(items, world).filter((t) => keys.has(t.key) || t.container?.type === "group").sort((a, b) => a.name.localeCompare(b.name));
}

// A group and nothing else: it has members but sits nowhere in the containment tree, so the tree
// leaves it out and the groups list shows it (the plague zone; the bridge town as a whole).
export function isOnlyAGroup(items: Item[], world: string, thing: string): boolean {
  const tree = firstTree(items, world);
  const inTree = linksIn(items, world).some((l) => l.linkKind === tree && (l.from === thing || l.to === thing));
  return !inTree && membersOf(items, world, thing).length > 0;
}

// Everything inside a group at any depth along its own link kind (a group of groups).
function withinGroup(items: Item[], world: string, group: string, linkKind: string): Set<string> {
  const out = new Set<string>();
  const walk = (key: string) => {
    for (const m of membersOf(items, world, key)) {
      if (m.linkKind.key !== linkKind || out.has(m.thing.key)) continue;
      out.add(m.thing.key);
      walk(m.thing.key);
    }
  };
  walk(group);
  return out;
}

// What a membership brings beyond the member itself: a container's contents in one tree, or a
// group's members (owner, 26 Nov; when a container holds things in several trees, which tree is said).
// Several trees at once (owner, 28 Nov: "select (multiple) tree scopes").
export type Brings = { brings: "contents"; trees: string[] } | { brings: "members" };

// Puts a thing in a group, alone or bringing what it holds. Refused if it's the group itself, already
// in it, or would make a loop (§3: several parents, no loops).
export function addToGroup(items: Item[], world: string, member: string, linkKind: string, group: string, scope?: Brings): { items: Item[]; problem?: string } {
  if (member === group) return { items, problem: "a group can't be in itself" };
  // Left out of this group before (taken out of what a member brought): put back, not refused (owner,
  // 1 Dec: "moved one … out of the group and it won't be moved back in").
  const wasLeftOut = items.some((i) => i.kind === "thing" && i.key === group && (i.excludedMembers ?? []).includes(member));
  if (wasLeftOut) items = excludeFromGroup(items, group, member, false);
  const already = linksIn(items, world).some((l) => l.linkKind === linkKind && l.from === member && l.to === group);
  if (already) return wasLeftOut ? { items } : { items, problem: "it's in that group already" };
  if (withinGroup(items, world, member, linkKind).has(group)) return { items, problem: "that group is inside this one already" };
  const wrong = refusal(items, world, linkKind, "from", member) ?? refusal(items, world, linkKind, "to", group);
  if (wrong) return { items, problem: wrong };
  // The group becomes a group container of this kind, or refuses if it's another sort (owner, 30 Nov).
  const holding = holdsAs(items, world, group, linkKind);
  if (holding.problem) return { items, problem: holding.problem };
  items = holding.items;
  const link = newLink(items, world, member, linkKind, group);
  if (scope?.brings === "contents") Object.assign(link, { brings: "contents", broughtFrom: scope.trees });
  if (scope?.brings === "members") Object.assign(link, { brings: "members" });
  return { items: [...items, link] };
}

// What a membership brings now (undefined: the member alone).
export function broughtNow(items: Item[], world: string, member: string, linkKind: string, group: string): Brings | undefined {
  const link = linksIn(items, world).find((l) => l.linkKind === linkKind && l.from === member && l.to === group);
  if (link?.brings === "members") return { brings: "members" };
  if (link?.brings === "contents") return { brings: "contents", trees: link.broughtFrom ?? [] };
  return undefined;
}

// Changes what a membership brings (owner, 30 Nov: chosen when it's added, and on the item's card
// after): its contents in some trees, a group's members, or (undefined) the member alone.
export function setBrings(items: Item[], world: string, member: string, linkKind: string, group: string, scope: Brings | undefined): Item[] {
  return items.map((i) => {
    if (!(i.kind === "link" && i.world === world && i.linkKind === linkKind && i.from === member && i.to === group)) return i;
    const { brings: _b, broughtFrom: _f, ...rest } = i;
    if (scope?.brings === "contents") return { ...rest, brings: "contents" as const, broughtFrom: scope.trees };
    if (scope?.brings === "members") return { ...rest, brings: "members" as const };
    return rest;
  });
}

export function removeFromGroup(items: Item[], world: string, member: string, linkKind: string, group: string): Item[] {
  return items.filter((i) => !(i.kind === "link" && i.world === world && i.linkKind === linkKind && i.from === member && i.to === group));
}

// --- Scoped groups: members worked out from what each membership brings (owner, 26 Nov) ----------
// Design: rules-overlay.md §6, named scopes ("a saved query that follows the world"): a town added to
// Averland later is in a group that took Averland with its contents, with no edit.

export type GroupMember = { thing: Thing; via: Thing | null; link: Link | null }; // via: the member that brought it

// Everything in a group: each direct member, what it brings (contents in its tree, or a group's own
// members, at any depth), less what the group excludes. First reason found is kept.
// `from`: only what that one member brings, whether or not another member brings it too (owner, 1 Dec:
// the card's "Zweibrücken [members] > …" line listed only what nothing else had brought first).
export function effectiveMembers(items: Item[], world: string, group: string, from?: string): GroupMember[] {
  const things = new Map(thingsIn(items, world).map((t) => [t.key, t]));
  const excluded = new Set(things.get(group)?.excludedMembers ?? []);
  const out = new Map<string, GroupMember>();
  const seenGroups = new Set<string>([group]);
  const add = (key: string, via: Thing | null, link: Link | null) => {
    if (key === group || excluded.has(key) || out.has(key) || !things.has(key)) return;
    out.set(key, { thing: things.get(key)!, via, link });
  };
  const walk = (g: string, via: Thing | null) => {
    for (const m of membersOf(items, world, g)) {
      if (from && g === group && m.thing.key !== from) continue;
      if (!(from && g === group)) add(m.thing.key, via, via ? null : m.link);
      const brought = via ?? m.thing;
      if (m.link.brings === "contents" && m.link.broughtFrom) {
        // What it brings, in each tree named; only what the group takes (owner, 28 Nov: "limited to
        // what the group will take"), the rest left out.
        for (const tree of m.link.broughtFrom) {
          for (const d of descendantsOf(items, world, m.thing.key, tree)) if (!refusal(items, world, m.link.linkKind, "from", d.key)) add(d.key, brought, null);
        }
      }
      if (m.link.brings === "members" && !seenGroups.has(m.thing.key)) {
        seenGroups.add(m.thing.key);
        walk(m.thing.key, brought);
      }
    }
  };
  walk(group, null);
  return [...out.values()].sort((a, b) => a.thing.name.localeCompare(b.thing.name));
}

// The groups an item is in, directly or brought in by a member (with that member), by name.
export function groupsWithMember(items: Item[], world: string, thing: string): { group: Thing; via: Thing | null }[] {
  const out: { group: Thing; via: Thing | null }[] = [];
  for (const g of groupsIn(items, world)) {
    const found = effectiveMembers(items, world, g.key).find((m) => m.thing.key === thing);
    if (found) out.push({ group: g, via: found.via });
  }
  return out;
}

// Leaves an item brought in by a member out of a group, or puts it back.
export function excludeFromGroup(items: Item[], group: string, thing: string, exclude: boolean): Item[] {
  return items.map((i) => {
    if (i.kind !== "thing" || i.key !== group) return i;
    const now = (i.excludedMembers ?? []).filter((k) => k !== thing);
    const next = exclude ? [...now, thing] : now;
    return { ...i, excludedMembers: next.length ? next : undefined };
  });
}

// What a container or group could bring if added to a group: its contents in each tree it holds
// something in, or its members. More than one: the owner says which (owner, 26 Nov: "specify the
// scope if it's ambiguous").
export function broughtOptions(items: Item[], world: string, thing: string, treesOf: { key: string; name: string }[]): { scope: Brings; label: string }[] {
  const out: { scope: Brings; label: string }[] = [];
  for (const t of treesOf) {
    const n = descendantsOf(items, world, thing, t.key).length;
    if (n > 0) out.push({ scope: { brings: "contents", trees: [t.key] }, label: `with everything inside it in "${t.name}" (${n})` });
  }
  const members = membersOf(items, world, thing).length;
  if (members > 0) out.push({ scope: { brings: "members" }, label: `with its members (${members})` });
  return out;
}

// What bringing contents would add but the group won't take (owner, 28 Nov: "warning … on errors"):
// for each selected item, what it holds in the trees chosen that the group's link kind refuses.
export function broughtRefused(items: Item[], world: string, keys: string[], trees: string[], linkKind: string): Thing[] {
  const out = new Map<string, Thing>();
  for (const key of keys) for (const tree of trees) for (const d of descendantsOf(items, world, key, tree)) if (refusal(items, world, linkKind, "from", d.key)) out.set(d.key, d);
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// --- Group kinds (owner, 30 Nov: "what is the point of group kind … I can't seem to allocate one") --
// A group kind is a kind of membership ("in area", "in alliance"), with its own rules for what may be a
// member and what may be a group. Those that fit: every member taken at its "from" end, the group at its
// "to" end. More than one: the owner picks.
// With a group: only the kind it holds by, if it's a group already; none, if it's another sort of
// container (owner, 30 Nov: one sort of container, a group by one kind).
export function groupKindsFor(items: Item[], world: string, members: string[], group?: string): LinkKind[] {
  const holds = group ? containerOf(items, world, group) : null;
  if (holds && holds.type !== "none" && holds.type !== "group") return [];
  return linkKindsOf(items, world, "several parents")
    .filter((k) => !holds || holds.type === "none" || holds.kinds.includes(k.key))
    .filter((k) => members.every((m) => !refusal(items, world, k.key, "from", m)) && (!group || !refusal(items, world, k.key, "to", group)));
}

// --- A group in a group, with something taken out (owner, 30 Nov: "if then removing something create a
// new group with the new scope (if the same scope exists ask to merge or keep separate)") -------------

// The member of a group that brought an item in as one of its own members (a group in the group), if so.
export function broughtByGroupIn(items: Item[], world: string, group: string, thing: string): Membership | undefined {
  const found = effectiveMembers(items, world, group).find((m) => m.thing.key === thing);
  if (!found?.via) return undefined;
  const direct = membersOf(items, world, group).find((m) => m.thing.key === found.via!.key);
  return direct?.link.brings === "members" ? direct : undefined;
}

// What a group would hold without some of its members (and with them, whatever they brought).
export function scopeWithout(items: Item[], world: string, group: string, out: string[]): string[] {
  return effectiveMembers(items, world, group).map((m) => m.thing.key).filter((k) => !out.includes(k));
}

// Another group holding exactly these, if there is one (the first by name).
export function groupWithScope(items: Item[], world: string, keys: string[], skip: string[] = []): Thing | undefined {
  const wanted = [...keys].sort().join("|");
  return groupsIn(items, world).find((g) => !skip.includes(g.key) && effectiveMembers(items, world, g.key).map((m) => m.thing.key).sort().join("|") === wanted);
}

// A new group: the nested group's own members (as each was added), less those taken out; what a member
// brought that's taken out is left out of it. The outer group then brings the new group's members in
// place of the nested group's.
export function splitNestedGroup(items: Item[], world: string, group: string, nested: Membership, out: string[], name: string): { items: Item[]; group: string } {
  const old = nested.thing;
  const direct = membersOf(items, world, old.key);
  const leftOut = out.filter((k) => !direct.some((m) => m.thing.key === k));
  const made = newThing(items, world, name, old.kinds, leftOut.length ? { excludedMembers: leftOut } : {});
  const key = made.key;
  let next: Item[] = [...items, made];
  for (const m of direct.filter((d) => !out.includes(d.thing.key))) {
    const link = newLink(next, world, m.thing.key, m.linkKind.key, key);
    if (m.link.brings) Object.assign(link, { brings: m.link.brings, ...(m.link.broughtFrom ? { broughtFrom: m.link.broughtFrom } : {}) });
    next = [...next, link];
  }
  return { items: swapNestedGroup(next, world, group, nested, key), group: key };
}

// The outer group brings another group's members in place of the nested one's (merge: a group that
// holds the same already).
export function swapNestedGroup(items: Item[], world: string, group: string, nested: Membership, replacement: string): Item[] {
  const without = removeFromGroup(items, world, nested.thing.key, nested.linkKind.key, group);
  const added = addToGroup(without, world, replacement, nested.linkKind.key, group, { brings: "members" });
  return added.problem ? without : added.items;
}

// One item left (owner, 30 Nov: "if there's 1 item left in a group it should revert to the single item"):
// the outer group takes that item alone in place of the nested group; none left, the nested group just
// goes. Two or more left: null, and a new group is made (splitNestedGroup) or one holding the same used.
export function collapseNestedGroup(items: Item[], world: string, group: string, nested: Membership, out: string[]): Item[] | null {
  const left = scopeWithout(items, world, nested.thing.key, out);
  if (left.length > 1) return null;
  const without = removeFromGroup(items, world, nested.thing.key, nested.linkKind.key, group);
  if (left.length === 0) return without;
  const added = addToGroup(without, world, left[0], nested.linkKind.key, group);
  return added.problem ? without : added.items;
}

// A group moved onto another group kind (owner, 1 Dec: a group's own settings saved as a new template):
// its memberships of its old kind become memberships of the new one, and it holds by the new kind.
export function regroup(items: Item[], world: string, group: string, kind: string): Item[] {
  const old = containerOf(items, world, group).kinds[0];
  const moved = items.map((i) => (i.kind === "link" && i.world === world && i.to === group && i.linkKind === old ? { ...i, linkKind: kind } : i));
  return setContainer(moved, world, group, { type: "group", kinds: [kind] });
}
