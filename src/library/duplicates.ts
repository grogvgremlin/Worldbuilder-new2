// Duplicates: the same thing entered in several books (owner, 20 Dec: "If skeletal steed is the same
// between entries, then it should combine into one, or at least flag the duplication and offer the
// switch, and offer to move any links into common or core").
// A group is the copies of one name and kind whose content matches, apart from wording and page.
// "Make one" keeps a single copy in the game's app additions; every name then matches it.
// Build log, 20 Dec.

import type { Game, Item, Package } from "../items/items";
import { matchName } from "../items/keys";
import { refreshLibrary } from "./library";

// The kinds that can be made one. Units are left out: an army list takes its own.
const KINDS = new Set<Item["kind"]>(["equipment", "magic-item", "special-rule", "spell"]);

// What doesn't count when comparing copies: where each lives, its links, its wording and page.
const NOT_CONTENT = new Set(["key", "homePackage", "item", "reference", "text", "aliases", "notes", "otherColumns", "status"]);

export type DuplicateGroup = {
  kind: Item["kind"];
  name: string;
  copies: Item[]; // the plain-keyed copy first
  wordingDiffers: boolean; // same content, in different words (pages differ anyway)
};

// Every name entered in two or more books of a game with the same content.
export function duplicates(items: Item[], game: string): DuplicateGroup[] {
  const groups = new Map<string, Item[]>();
  for (const i of items) {
    if (!KINDS.has(i.kind) || i.status === "stub" || !i.homePackage || i.key.split(".")[0] !== game) continue;
    const id = `${i.kind}|${matchName(i.name)}`;
    groups.set(id, [...(groups.get(id) ?? []), i]);
  }
  const out: DuplicateGroup[] = [];
  for (const copies of groups.values()) {
    if (copies.length < 2 || new Set(copies.map(content)).size !== 1) continue;
    const sorted = [...copies].sort((a, b) => a.key.split(".").length - b.key.split(".").length);
    out.push({ kind: sorted[0].kind, name: sorted[0].name, copies: sorted, wordingDiffers: new Set(copies.map(wording)).size > 1 });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// Where the one copy goes: the core book that already has it (the rulebook, say), else the game's
// app additions (book kind app), the common place for things no one book owns.
export function commonPackage(items: Item[], game: string, group: DuplicateGroup): Package | undefined {
  const core = items.find((i): i is Game => i.kind === "game" && i.shortName === game)?.core ?? [];
  const inCore = group.copies.find((c) => core.includes(c.homePackage ?? ""));
  return items.find((i): i is Package => i.kind === "package" && (inCore ? i.key === inCore.homePackage : i.game === game && i.bookKind === "app"));
}

// One copy kept, in `toPackage`; the others go. It keeps that copy's wording and page, and notes
// where else it's printed; aliases are pooled. Names everywhere then match it.
export function makeOne(items: Item[], group: DuplicateGroup, toPackage: string): Item[] {
  const copies = [...group.copies].sort((a, b) => Number(b.homePackage === toPackage) - Number(a.homePackage === toPackage));
  const [kept, ...others] = copies;
  const gone = new Set(others.map((o) => o.key));
  const alsoIn = others.map((o) => printedIn(o, items)).filter(Boolean);
  const merged = {
    ...kept,
    homePackage: toPackage,
    otherColumns: withNote(kept.otherColumns, alsoIn.length ? `Also printed in ${alsoIn.join("; ")}` : ""),
    ...("aliases" in kept ? { aliases: [...new Set(copies.flatMap((c) => ("aliases" in c ? c.aliases : [])))] } : {}),
  } as Item;
  const next = items
    .filter((i) => !gone.has(i.key))
    .map((i) => {
      if (i.key === kept.key) return merged;
      if (i.kind !== "package") return i;
      const members = i.members.filter((k) => !gone.has(k) && !(k === kept.key && i.key !== toPackage));
      if (i.key === toPackage && !members.includes(kept.key)) members.push(kept.key);
      return members.length === i.members.length && members.every((k, n) => k === i.members[n]) ? i : { ...i, members };
    });
  return refreshLibrary(next).items;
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

function content(item: Item): string {
  return JSON.stringify(item, (k, v) => (NOT_CONTENT.has(k) ? undefined : v));
}

function wording(item: Item): string {
  return "text" in item ? item.text ?? "" : "";
}
