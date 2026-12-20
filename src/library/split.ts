// Split: one of an item's other names becomes an item of its own again (owner, 20 Dec: "Split would
// be based on or independent"). Based on: it's the item, with nothing of its own yet, and follows it;
// independent: a full copy that no longer follows it. It goes in a book that uses the name. And an
// item based on another can be made independent: it keeps what it holds now and stops following.
// Build log, 20 Dec.

import type { AliasList, Item, Package } from "../items/items";
import { itemKey, matchName } from "../items/keys";
import { basisOf, contentFields } from "./based-on";
import { refreshLibrary } from "./library";

export type SplitHow = "based-on" | "independent";

// The other names an item goes by: its aliases, and alias lists that point at it.
export function otherNames(item: Item, items: Item[]): string[] {
  const own = "aliases" in item && Array.isArray(item.aliases) ? item.aliases : [];
  const listed = items.filter((i): i is AliasList => i.kind === "alias" && i.item === item.key).flatMap((l) => l.names);
  return [...new Map([...own, ...listed].map((n) => [matchName(n), n])).values()];
}

// The books whose items use a name (their references to it): where a split-off item belongs.
export function booksUsing(name: string, items: Item[]): string[] {
  const wanted = matchName(name);
  const books = new Set<string>();
  const uses = (value: unknown, top: boolean): boolean => {
    if (Array.isArray(value)) return value.some((v) => uses(v, false));
    if (!value || typeof value !== "object") return false;
    return Object.entries(value).some(([k, v]) => (k === "name" && !top && typeof v === "string" ? matchName(v) === wanted : uses(v, false)));
  };
  for (const i of items) if (i.kind !== "package" && i.homePackage && uses(i, true)) books.add(i.homePackage);
  return [...books];
}

// `name` taken off the item and made an item of its own in `toPackage`.
export function splitOff(items: Item[], fromKey: string, name: string, toPackage: string, how: SplitHow): Item[] {
  const from = items.find((i) => i.key === fromKey);
  if (!from) return items;
  const game = from.key.split(".")[0];
  const plainKey = itemKey(game, from.kind, name);
  const key = items.some((i) => i.key === plainKey) ? `${plainKey}.${toPackage.split(".").pop()}` : plainKey;
  const copy: Record<string, unknown> = { key, kind: from.kind, name, homePackage: toPackage };
  for (const f of contentFields(from)) copy[f] = structuredClone((from as unknown as Record<string, unknown>)[f]);
  if ("aliases" in from) copy.aliases = [];
  if (how === "based-on") Object.assign(copy, { basedOn: { name: from.name, item: from.key }, ownFields: [] });
  else Object.assign(copy, { basedOn: undefined, ownFields: undefined });
  const split = dropUndefined(copy) as unknown as Item;

  const gone = matchName(name);
  const next = items
    .map((i) => {
      if (i.key === fromKey && "aliases" in i) return { ...i, aliases: i.aliases.filter((n) => matchName(n) !== gone) } as Item;
      if (i.kind === "alias" && i.item === fromKey) return { ...i, names: i.names.filter((n) => matchName(n) !== gone) };
      if (i.kind === "package" && i.key === toPackage) return { ...i, members: [...i.members, key] };
      return i;
    })
    .filter((i) => !(i.kind === "alias" && i.names.length === 0));
  const emptied = new Set(items.filter((i) => i.kind === "alias" && !next.some((n) => n.key === i.key)).map((i) => i.key));
  const tidied = next.map((i) => (i.kind === "package" && i.members.some((k) => emptied.has(k)) ? ({ ...i, members: i.members.filter((k) => !emptied.has(k)) } as Package) : i));
  return refreshLibrary([...tidied, split]).items;
}

// An item based on another made independent: it keeps what it holds now and no longer follows.
export function makeIndependent(items: Item[], key: string): Item[] {
  const next = items.map((i) => (i.key === key && basisOf(i) ? (dropUndefined({ ...i, basedOn: undefined, ownFields: undefined }) as Item) : i));
  return refreshLibrary(next).items;
}

function dropUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}
