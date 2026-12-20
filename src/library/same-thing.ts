// The same thing under another name, or in another book: what counts (owner, 20 Dec: "look at the
// stats/rules, rather than just the name/alias as someone may enter 'gw' for great weapon").
// Copies are the same when they hold the same stats and rules and go by the same name or say it in
// the same words; special rules must say the same words. Used by the duplicates list and uploads.
// Build log, 20 Dec.

import { basisOf } from "./based-on";
import type { AliasList, Item } from "../items/items";
import { itemKey, matchName } from "../items/keys";

// The kinds compared. Units are left out: an army list takes its own.
export const KINDS = new Set<Item["kind"]>(["equipment", "magic-item", "special-rule", "spell"]);

// What doesn't count when comparing copies: what it's called, where it lives, its links, its wording.
const NOT_CONTENT = new Set(["key", "name", "homePackage", "item", "reference", "text", "aliases", "notes", "otherColumns", "status", "basedOn", "ownFields"]);

function isBasedOn(item: Item): boolean {
  return !!basisOf(item);
}

// Two copies are the same thing when they hold the same stats and rules and either go by the same
// name (or alias), or say it in the same words. Special rules are mostly words: theirs must match.
// Each key below is one way of being the same; copies that share a key are grouped.
export function sameKeys(item: Item): string[] {
  if (!KINDS.has(item.kind) || item.status === "stub" || isBasedOn(item)) return []; // a variant is linked already
  const { stats, blank, words } = held(item);
  if (item.kind === "special-rule") return words ? [`${stats}|words|${words}`] : [];
  const keys = namesOf(item).map((n) => `${stats}|name|${matchName(n)}`);
  // Under another name there must be something to compare: equipment can be all stats and no words
  // (a weapon's profile); other kinds need their words.
  if (words || (item.kind === "equipment" && !blank)) keys.push(`${stats}|words|${words}`);
  return keys;
}

// An uploaded item that's the same as one in the library under another name ("gw" for Great
// Weapon): the same stats and rules, and the same words or none of its own.
export function looksLike(incoming: Item, existing: Item): boolean {
  if (incoming.kind !== existing.kind || !KINDS.has(incoming.kind) || existing.status === "stub") return false;
  const a = held(incoming);
  const b = held(existing);
  if (a.stats !== b.stats) return false;
  if (incoming.kind === "special-rule" || a.blank) return !!a.words && a.words === b.words;
  return !a.words || a.words === b.words;
}

// Equipment that's all stats and no words: a profile with nothing said about it.
export function isWordless(item: Item): boolean {
  if (item.kind !== "equipment" || item.status === "stub") return false;
  const { blank, words } = held(item);
  return !blank && !words;
}

// What an item holds apart from its name and words, to look lookalikes up by; undefined if not compared.
export function statsOf(item: Item): string | undefined {
  return KINDS.has(item.kind) && item.status !== "stub" && !isBasedOn(item) ? held(item).stats : undefined;
}

// What an item holds, apart from its name and words; whether that's nothing; and its words.
function held(item: Item): { stats: string; blank: boolean; words: string } {
  // Only the item's own name, place and words are left out; the names inside it (its rules, what it
  // counts as) are what it holds. The items those names matched don't count.
  const own = Object.fromEntries(Object.entries(item).filter(([k]) => !NOT_CONTENT.has(k)));
  const content = JSON.parse(JSON.stringify(own, (k, v) => (k === "item" ? undefined : v)));
  const { kind, type, ruleType, ...rest } = content;
  return { stats: JSON.stringify(content), blank: isBlank(rest), words: plainWords("text" in item ? item.text : undefined) };
}

function namesOf(item: Item): string[] {
  return [item.name, ...("aliases" in item ? item.aliases : [])];
}

// An alias list in `inPackage`: `names` are other names for `item`. Adds to one already there.
export function aliasesFor(item: Item, names: string[], inPackage: string, items: Item[]): AliasList | undefined {
  if (names.length === 0) return undefined;
  const of = item.kind as AliasList["of"];
  const key = itemKey(item.key.split(".")[0], "alias", inPackage.split(".").slice(1).join("-"), of, item.name);
  const already = items.find((i): i is AliasList => i.key === key && i.kind === "alias");
  return { ...(already ?? { key, kind: "alias", name: item.name, of, homePackage: inPackage }), names: unique([...(already?.names ?? []), ...names]) };
}

export function wording(item: Item): string {
  return plainWords("text" in item ? item.text : undefined);
}

// Words compared as words: case, spacing and curly quotes don't count.
function plainWords(text: string | undefined): string {
  return (text ?? "").toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
}

// Nothing in it: blanks, empty lists and empty objects all the way down.
function isBlank(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return true;
  if (Array.isArray(value)) return value.every(isBlank);
  if (typeof value === "object") return Object.values(value).every(isBlank);
  return false;
}

export function unique(names: string[]): string[] {
  return [...new Map(names.map((n) => [matchName(n), n])).values()];
}
