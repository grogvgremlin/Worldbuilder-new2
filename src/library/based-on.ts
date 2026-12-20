// Items based on other items (owner, 20 Dec: "split/base items on other items, in the same way as we
// do for race, so things can be represented by basis and move inline; alias is a shorthand for that").
// A based-on item names its basis (`basedOn`) and the fields it sets itself (`ownFields`); every
// other field is the basis's, filled in here whenever the library changes, so a change to the basis
// (a new book, an FAQ) flows to it. The stored item keeps every field filled, so it reads on its own.
// In the files: a "Based On" column; the cells the row fills are its own, blank cells the basis's,
// and "none" a cell of its own left blank on purpose.
// Build log, 20 Dec. Pure.

import type { Item } from "../items/items";

// The kinds that can be based on another of the same kind.
export const BASED_KINDS = new Set<Item["kind"]>(["equipment", "magic-item", "special-rule", "spell"]);

// Not content: what it is, where it lives, its source, its names, and the link itself.
const NOT_FIELDS = new Set(["key", "kind", "name", "homePackage", "status", "reference", "notes", "otherColumns", "aliases", "basedOn", "ownFields"]);

// Always written in a row, so always its own: a magic item must have a type (and says whether it's
// extremely common); a weapon's file kind gives its type.
const ALWAYS_OWN = new Set(["type", "extremelyCommon"]);

export const BASED_ON_COLUMN = "Based On";
// Its own fields that are blank on purpose ("none" in the file), as stored field names.
const LEFT_BLANK_COLUMN = "Left Blank";

type Variant = Extract<Item, { kind: "equipment" | "magic-item" | "special-rule" | "spell" }>;

// The item this one is based on, if it's a kind that can be.
export function basisOf(item: Item): Variant["basedOn"] {
  return BASED_KINDS.has(item.kind) ? (item as Variant).basedOn : undefined;
}

function ownFieldsOf(item: Item): string[] {
  return BASED_KINDS.has(item.kind) ? (item as Variant).ownFields ?? [] : [];
}

type Fields = Record<string, unknown>;

// The fields an item holds.
export function contentFields(item: Item): string[] {
  return Object.keys(item).filter((k) => !NOT_FIELDS.has(k));
}

// --- Reading and writing rows ----------------------------------------------------------------------

// A row read with a "Based On" cell: the basis named, and the fields its cells filled are its own.
export function readBasedOn(item: Item): Item {
  const named = item.otherColumns?.[BASED_ON_COLUMN]?.trim();
  if (!named || !BASED_KINDS.has(item.kind)) return item;
  const { [BASED_ON_COLUMN]: _, [LEFT_BLANK_COLUMN]: leftBlank, ...otherColumns } = item.otherColumns!;
  const fields = item as unknown as Fields;
  const filled = contentFields(item).filter((f) => ALWAYS_OWN.has(f) || !isBlank(fields[f]));
  // Cells that said "none": their fields are its own too, blank on purpose (src/packages/none-marker.ts).
  const blank = (leftBlank ?? "").split(";").map((f) => f.trim()).filter((f) => f && !filled.includes(f));
  const own = [...filled, ...blank];
  return { ...item, basedOn: { name: named }, ownFields: own, otherColumns: Object.keys(otherColumns).length ? otherColumns : undefined } as Item;
}

// The item as its row is written: the basis named, and only its own fields filled.
export function writeBasedOn(item: Item): Item {
  const basis = basisOf(item);
  if (!basis) return item;
  const own = new Set(ownFieldsOf(item));
  const fields = item as unknown as Fields;
  const leftBlank = [...own].filter((f) => !ALWAYS_OWN.has(f) && isBlank(fields[f]));
  const out: Fields = { ...item, otherColumns: { ...item.otherColumns, [BASED_ON_COLUMN]: basis.name, ...(leftBlank.length ? { [LEFT_BLANK_COLUMN]: leftBlank.join("; ") } : {}) } };
  for (const f of contentFields(item)) if (!own.has(f) && !ALWAYS_OWN.has(f)) out[f] = blankOf(out[f]);
  return out as unknown as Item;
}

// --- Filling from the basis ------------------------------------------------------------------------

// Every based-on item with its basis's fields filled in, a basis that's itself based on another first.
export function fillFromBasis(items: Item[]): Item[] {
  if (!items.some((i) => basisOf(i)?.item)) return items;
  const byKey = new Map(items.map((i) => [i.key, i]));
  const filled = new Map<string, Item>();
  const fill = (item: Item, seen: Set<string>): Item => {
    const done = filled.get(item.key);
    if (done) return done;
    const basisKey = basisOf(item)?.item;
    const basis = basisKey ? byKey.get(basisKey) : undefined;
    if (!basis || basis.kind !== item.kind || seen.has(basis.key)) return item; // nothing to fill from, or a loop
    const from = fill(basis, new Set([...seen, item.key])) as unknown as Fields;
    const own = new Set(ownFieldsOf(item));
    const out: Fields = { ...item };
    for (const f of new Set([...contentFields(basis), ...contentFields(item)])) {
      if (own.has(f)) continue;
      if (f in from) out[f] = structuredClone(from[f]);
      else delete out[f];
    }
    const result = out as unknown as Item;
    filled.set(item.key, result);
    return result;
  };
  return items.map((i) => (basisOf(i)?.item ? fill(i, new Set([i.key])) : i));
}

// --- Helpers -----------------------------------------------------------------------------------

function blankOf(value: unknown): unknown {
  if (Array.isArray(value)) return [];
  if (typeof value === "boolean") return false;
  if (value && typeof value === "object") return {};
  return undefined;
}

// Nothing in it: blanks, false, empty lists and empty objects all the way down.
function isBlank(value: unknown): boolean {
  if (value === undefined || value === null || value === "" || value === false) return true;
  if (Array.isArray(value)) return value.every(isBlank);
  if (typeof value === "object") return Object.values(value).every(isBlank);
  return false;
}
