// Duplicates: the same thing entered in several books, found by what it holds rather than by name
// (owner, 20 Dec: "look at the stats/rules, rather than just the name/alias as someone may enter
// 'gw' for great weapon"); what counts as the same is in same-thing.ts. "Make one" keeps a single
// copy of the names the owner ticks, under the name they pick; the other names become aliases, so
// every book still reads as written.
// Build log, 20 Dec.

import type { Game, Item, Package } from "../items/items";
import { matchName } from "../items/keys";
import { refreshLibrary } from "./library";
import { aliasesFor, isWordless, sameKeys, statsOf, unique, wording } from "./same-thing";

export type DuplicateGroup = {
  kind: Item["kind"];
  names: string[]; // the names it goes by, the plain-keyed copy's first
  copies: Item[]; // the plain-keyed copy first
  wordingDiffers: boolean; // same content in different words (pages differ anyway)
  oddOnes: Item[]; // copies with one of these names that hold something else
};

// Every set of copies in two or more books of a game that are the same thing, whatever they're called.
export function duplicates(items: Item[], game: string): DuplicateGroup[] {
  const candidates = items.filter((i) => i.homePackage && i.key.split(".")[0] === game && sameKeys(i).length > 0);
  const groups = new Groups();
  const firstWithKey = new Map<string, string>(); // a same-key -> the first item key that had it
  for (const item of candidates) {
    for (const k of sameKeys(item)) {
      if (firstWithKey.has(k)) groups.join(firstWithKey.get(k)!, item.key);
      else firstWithKey.set(k, item.key);
    }
  }
  joinWordless(candidates, groups);
  const core = items.find((i): i is Game => i.kind === "game" && i.shortName === game)?.core ?? [];
  const out: DuplicateGroup[] = [];
  for (const copies of groups.sets(candidates)) {
    if (new Set(copies.map((c) => c.homePackage)).size < 2) continue;
    const names = namesInOrder(copies, core);
    const sorted = [...copies].sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name) || a.key.split(".").length - b.key.split(".").length);
    const named = new Set(names.map(matchName));
    const inGroup = new Set(copies.map((c) => c.key));
    const oddOnes = items.filter((i) => i.kind === sorted[0].kind && i.homePackage && i.status !== "stub" && named.has(matchName(i.name)) && !inGroup.has(i.key));
    out.push({ kind: sorted[0].kind, names, copies: sorted, wordingDiffers: new Set(copies.map(wording)).size > 1, oddOnes });
  }
  return out.sort((a, b) => a.names[0].localeCompare(b.names[0]));
}

// A copy that's all stats and no words ("gw" entered as a profile) is the same as a worded copy with
// those stats, as on upload; it joins only when there's one such group, so it never links two.
function joinWordless(candidates: Item[], groups: Groups): void {
  const byStats = new Map<string, Item[]>();
  for (const c of candidates) {
    const stats = statsOf(c);
    if (stats) byStats.set(stats, [...(byStats.get(stats) ?? []), c]);
  }
  for (const c of candidates) {
    if (!isWordless(c)) continue;
    const others = new Set((byStats.get(statsOf(c)!) ?? []).filter((o) => !isWordless(o)).map((o) => groups.top(o.key)));
    if (others.size === 1) groups.join([...others][0], c.key);
  }
}

// The names a group goes by: the core book's first, then the name most copies use.
function namesInOrder(copies: Item[], core: string[]): string[] {
  const score = (name: string) => {
    const withName = copies.filter((c) => matchName(c.name) === matchName(name));
    return (withName.some((c) => core.includes(c.homePackage ?? "")) ? 1000 : 0) + withName.length;
  };
  return unique(copies.map((c) => c.name)).sort((a, b) => score(b) - score(a));
}

// Items joined into groups, each named by one of its item keys.
class Groups {
  private joinedTo = new Map<string, string>();
  top(key: string): string {
    const next = this.joinedTo.get(key);
    return next ? this.top(next) : key;
  }
  join(a: string, b: string): void {
    if (this.top(a) !== this.top(b)) this.joinedTo.set(this.top(b), this.top(a));
  }
  sets(items: Item[]): Item[][] {
    const out = new Map<string, Item[]>();
    for (const i of items) out.set(this.top(i.key), [...(out.get(this.top(i.key)) ?? []), i]);
    return [...out.values()];
  }
}

// The copies of a group that go by the given names: the owner ticks which names to make one.
export function onlyNames(group: DuplicateGroup, names: string[]): DuplicateGroup {
  const ticked = new Set(names.map(matchName));
  return { ...group, names: group.names.filter((n) => ticked.has(matchName(n))), copies: group.copies.filter((c) => ticked.has(matchName(c.name))) };
}

// Where the one copy goes: the core book that already has it (the rulebook, say), else the game's
// app additions (book kind app), the common place for things no one book owns.
export function commonPackage(items: Item[], game: string, group: DuplicateGroup): Package | undefined {
  const core = items.find((i): i is Game => i.kind === "game" && i.shortName === game)?.core ?? [];
  const inCore = group.copies.find((c) => core.includes(c.homePackage ?? ""));
  return items.find((i): i is Package => i.kind === "package" && (inCore ? i.key === inCore.homePackage : i.game === game && i.bookKind === "app"));
}

// One copy kept, in `toPackage`, called `name`; the others go. The other names become aliases of it,
// so each book still reads as written; its Notes say where else it's printed. Names then match it.
export function makeOne(items: Item[], group: DuplicateGroup, toPackage: string, name = group.names[0]): Item[] {
  const rank = (c: Item) => (matchName(c.name) === matchName(name) ? 0 : 2) + (c.homePackage === toPackage ? 0 : 1);
  const copies = [...group.copies].sort((a, b) => rank(a) - rank(b));
  const [kept, ...others] = copies;
  const gone = new Set(others.map((o) => o.key));
  const alsoIn = others.map((o) => printedIn(o, items)).filter(Boolean);
  const otherNames = group.names.filter((n) => matchName(n) !== matchName(name));
  const merged = {
    ...kept,
    homePackage: toPackage,
    otherColumns: withNote(kept.otherColumns, alsoIn.length ? `Also printed in ${alsoIn.join("; ")}` : ""),
    ...("aliases" in kept ? { aliases: unique([...copies.flatMap((c) => ("aliases" in c ? c.aliases : [])), ...otherNames]) } : {}),
  } as Item;
  // Kinds without their own aliases keep the other names in an alias list, beside the kept copy.
  const aliasList = "aliases" in kept ? undefined : aliasesFor(merged, otherNames, toPackage, items);
  const next = items
    .filter((i) => !gone.has(i.key) && i.key !== aliasList?.key)
    .map((i) => {
      if (i.key === kept.key) return merged;
      if (i.kind !== "package") return i;
      const members = i.members.filter((k) => !gone.has(k) && !(k === kept.key && i.key !== toPackage));
      if (i.key === toPackage && !members.includes(kept.key)) members.push(kept.key);
      if (i.key === toPackage && aliasList && !members.includes(aliasList.key)) members.push(aliasList.key);
      return members.length === i.members.length && members.every((k, n) => k === i.members[n]) ? i : { ...i, members };
    });
  return refreshLibrary(aliasList ? [...next, aliasList] : next).items;
}

// These kinds keep the Notes column as one the app doesn't read: the note goes there, so it downloads.
function withNote(columns: Record<string, string> | undefined, note: string): Record<string, string> | undefined {
  if (!note) return columns;
  return { ...columns, Notes: [columns?.Notes, note].filter(Boolean).join(". ") };
}

// "Vampire Counts p. 12": where a copy is printed.
function printedIn(item: Item, items: Item[]): string {
  const book = item.reference?.source ?? items.find((i) => i.key === item.homePackage)?.name ?? "";
  return [book, item.reference?.page ? `p. ${item.reference.page}` : ""].filter(Boolean).join(" ");
}

