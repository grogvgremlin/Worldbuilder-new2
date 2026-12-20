// The library: every item on the device, kept consistent after each upload.
// Data structure: rebuild/data-structure.md §2 (stubs), §5 (dependencies), §9 (upload as a draft).
// Build-log Part B decisions 8, 25: a name that matches nothing becomes a stub item, flagged
// "not entered yet", in a stubs package of its own; a real item of the same name, loaded later, wins.
//
// Stubs are made again from the names every time the library changes, so they never go stale.

import type { Equipment, Item, Package, SpecialRule, Spell, Unit } from "../items/items";
import { itemKey, matchName } from "../items/keys";
import { NameIndex, resolveNames, type Unmatched } from "../packages/resolve";
import { unitsToDifferences } from "../rules/race-deltas";
import { aliasesFor, looksLike, statsOf } from "./same-thing";
import { fillFromBasis } from "./based-on";

export type Refreshed = { items: Item[]; stubbed: Unmatched[] };

// Names matched across everything; a stub for each name that still matches nothing.
export function refreshLibrary(all: Item[]): Refreshed {
  const items = linkCorrected(all.filter((i) => keptOnRefresh(i, all)));
  const firstPass = resolveNames(items, new NameIndex(items));
  const stubs = makeStubs(firstPass, items);
  const withStubs = [...items, ...stubs];
  resolveNames(withStubs, new NameIndex(withStubs));
  // Units' printed stats kept as differences from their race, and items based on another filled from
  // their basis, now every name is matched.
  return { items: fillFromBasis(unitsToDifferences(withStubs)), stubbed: firstPass };
}

// An FAQ's corrected books by key: one uploaded before the book it corrects names it by the book's id
// until the book comes.
function linkCorrected(items: Item[]): Item[] {
  const keys = new Set(items.map((i) => i.key));
  const byBookId = new Map(items.filter((i): i is Package => i.kind === "package" && !!i.bookId).map((p) => [p.bookId!, p.key]));
  return items.map((i) => {
    if (i.kind !== "package" || !i.corrects?.some((k) => !keys.has(k) && byBookId.has(k))) return i;
    return { ...i, corrects: i.corrects.map((k) => (keys.has(k) ? k : byBookId.get(k) ?? k)) };
  });
}

// Everything except what the app made last time: stub packages and the stubs in them.
function keptOnRefresh(item: Item, all: Item[]): boolean {
  if (item.kind === "package" && item.stubsFor) return false;
  if (item.status === "stub") return isEnteredStub(item, all);
  return true;
}

// A stub entered by hand in a sheet ("rulebook: not entered") is the owner's item, not one the app made.
function isEnteredStub(item: Item, all: Item[]): boolean {
  if (item.status !== "stub") return false;
  const home = all.find((i) => i.key === item.homePackage) as Package | undefined;
  return home !== undefined && !home.stubsFor;
}

function makeStubs(unmatched: Unmatched[], items: Item[]): Item[] {
  const packages = new Map(items.filter((i): i is Package => i.kind === "package").map((p) => [p.key, p]));
  const made = new Map<string, Item>();
  const stubPackages = new Map<string, Package>();
  // A name several books use but none enters is stubbed once, in the first of them by key, so the
  // result doesn't depend on the order the books were uploaded in.
  const byPackage = [...unmatched].sort((a, b) => (a.inPackage ?? "").localeCompare(b.inPackage ?? ""));
  for (const u of byPackage) {
    const owner = u.inPackage ? packages.get(u.inPackage) : undefined;
    if (!owner || u.kinds[0] === "slot-kind") continue;
    const kind = u.kinds[0];
    const key = itemKey(owner.game, kind, u.name);
    if (made.has(key)) continue;
    const stubPackage = stubPackageFor(owner, stubPackages);
    stubPackage.members.push(key);
    made.set(key, stubItem(kind, key, u.name, stubPackage.key));
  }
  return [...stubPackages.values(), ...made.values()];
}

function stubPackageFor(owner: Package, made: Map<string, Package>): Package {
  const existing = made.get(owner.key);
  if (existing) return existing;
  const pkg: Package = {
    key: `${owner.key}.stubs`,
    kind: "package",
    name: `Stubs: ${owner.name}`,
    game: owner.game,
    layer: owner.layer,
    members: [],
    includes: [],
    needsStated: [],
    stubsFor: owner.key,
  };
  made.set(owner.key, pkg);
  return pkg;
}

function stubItem(kind: string, key: string, name: string, homePackage: string): Item {
  const common = { key, name, homePackage, status: "stub" as const };
  if (kind === "equipment") return { ...common, kind: "equipment", countsAs: [], aliases: [], stats: {}, rules: [] } satisfies Equipment;
  if (kind === "unit") return { ...common, kind: "unit", class: "unit", rows: [{ type: "Unit", stats: {}, equipment: [], rules: [], statuses: [] }] } satisfies Unit;
  if (kind === "spell") return { ...common, kind: "spell", rules: [] } satisfies Spell;
  return { ...common, kind: "special-rule" } satisfies SpecialRule;
}

// --- Uploads --------------------------------------------------------------------------------------

// A name an upload brings that another book already has, with different content: the owner chooses.
//   existing — keep the one already there; the new book's names point at it
//   new      — take the new one; both books then use it
//   both     — keep both; the new one lives in the new book (its names find it first)
// Same name and same content isn't a clash: it's the same item, kept once (owner, 22 Nov).
export type ClashChoice = "existing" | "new" | "both";
export type Clash = { key: string; name: string; existing: Item; incoming: Item; choice?: ClashChoice };

// An uploaded item that's the same as one in the library under another name ("gw" for Great Weapon;
// owner, 20 Dec). The owner chooses:
//   library-name — merge, and the new book's names change to the library's (gw reads Great Weapon)
//   keep-name    — merge, and the new book keeps its name, added as an alias (gw stays gw)
//   separate     — keep it as its own item
export type LookalikeChoice = "library-name" | "keep-name" | "separate";
export type Lookalike = { key: string; name: string; existing: Item; incoming: Item; choice?: LookalikeChoice };

// What an upload would change, item by item, before it's accepted.
export type UploadPlan = {
  library: Item[]; // the library as it would be
  added: Item[];
  changed: Item[];
  unchanged: Item[];
  removed: Item[]; // items an uploaded package no longer has
  shared: Item[]; // same name, same content as another book's: kept once
  clashes: Clash[];
  lookalikes: Lookalike[];
  undecided: boolean; // a clash or a lookalike still needs a choice
  stubbed: Unmatched[];
};

// An uploaded package replaces the one on the device whole: items it no longer lists go.
export function planUpload(current: Item[], uploadedIn: Item[], choices: Record<string, ClashChoice | LookalikeChoice> = {}): UploadPlan {
  let uploaded = structuredClone(uploadedIn);
  const uploadedPackages = new Set(uploaded.filter((i) => i.kind === "package").map((p) => p.key));
  const currentByKey = new Map(current.map((i) => [i.key, i]));
  const shared: Item[] = [];
  const clashes: Clash[] = [];
  const dropFromPackage = new Map<string, Set<string>>(); // package key -> member keys to drop
  const renames = new Map<string, string>(); // old key -> new key, in the uploaded package
  const drop = (pkg: string | undefined, key: string) => pkg && dropFromPackage.set(pkg, new Set([...(dropFromPackage.get(pkg) ?? []), key]));

  for (const incoming of uploaded) {
    const existing = currentByKey.get(incoming.key);
    if (!existing || !existing.homePackage || !incoming.homePackage) continue;
    if (existing.homePackage === incoming.homePackage || uploadedPackages.has(existing.homePackage)) continue;
    if (existing.status === "stub") continue; // a name not entered yet: the real item simply takes its place
    if (sameContent(existing, incoming)) {
      shared.push(existing);
      drop(incoming.homePackage, incoming.key);
      continue;
    }
    // Kept both last time: the new book's own copy is already there under its own key.
    const ownCopy = `${incoming.key}.${incoming.homePackage.split(".").pop()}`;
    const choice = (choices[incoming.key] as ClashChoice | undefined) ?? (currentByKey.get(ownCopy)?.homePackage === incoming.homePackage ? "both" : undefined);
    clashes.push({ key: incoming.key, name: incoming.name, existing, incoming, choice });
    if (choice === "new") drop(existing.homePackage, incoming.key);
    else if (choice === "both") renames.set(incoming.key, ownCopy);
    else drop(incoming.homePackage, incoming.key); // "existing", or not chosen yet
  }

  // The same as a library item under another name: merged as the owner chooses.
  const lookalikes = findLookalikes(current, uploaded, uploadedPackages, choices);
  const renamed = new Map<string, string>(); // a name in the new book -> the library's name for it
  const newAliases: Item[] = [];
  for (const l of lookalikes) {
    if (!l.choice || l.choice === "separate") continue;
    drop(l.incoming.homePackage, l.incoming.key);
    if (l.choice === "library-name") renamed.set(matchName(l.incoming.name), l.existing.name);
    else {
      const list = aliasesFor(l.existing, [l.incoming.name], l.incoming.homePackage!, [...current, ...uploaded, ...newAliases]);
      if (!list) continue;
      const at = newAliases.findIndex((i) => i.key === list.key);
      if (at >= 0) newAliases[at] = list;
      else newAliases.push(list);
    }
  }
  if (renamed.size) uploaded = uploaded.map((i) => (i.kind === "package" ? i : renameReferences(i, renamed)));
  for (const list of newAliases) {
    uploaded = uploaded.filter((i) => i.key !== list.key);
    uploaded.push(list);
    uploaded = uploaded.map((i) => (i.key === list.homePackage && i.kind === "package" && !i.members.includes(list.key) ? { ...i, members: [...i.members, list.key] } : i));
  }

  // Apply: drop what's kept elsewhere, rename what's kept twice, fix the package lists.
  const dropped = new Set([...dropFromPackage.entries()].filter(([pkg]) => uploadedPackages.has(pkg)).flatMap(([, keys]) => [...keys]));
  uploaded = uploaded
    .filter((i) => !(dropped.has(i.key) && i.kind !== "package"))
    .map((i) => {
      if (renames.has(i.key)) return { ...i, key: renames.get(i.key)! } as Item;
      if (i.kind === "package") {
        const gone = dropFromPackage.get(i.key) ?? new Set();
        return { ...i, members: i.members.filter((k) => !gone.has(k)).map((k) => renames.get(k) ?? k) };
      }
      return i;
    });
  const adjusted = current.map((i) => {
    const gone = i.kind === "package" ? dropFromPackage.get(i.key) : undefined;
    return gone && !uploadedPackages.has(i.key) ? ({ ...i, members: (i as { members: string[] }).members.filter((k) => !gone.has(k)) } as Item) : i;
  });

  const uploadedKeys = new Set(uploaded.map((i) => i.key));
  const removed = adjusted.filter((i) => i.homePackage && uploadedPackages.has(i.homePackage) && !uploadedKeys.has(i.key));
  const byKey = new Map(adjusted.filter((i) => !removed.includes(i)).map((i) => [i.key, i]));
  for (const item of uploaded) byKey.set(item.key, item);
  const { items, stubbed } = refreshLibrary([...byKey.values()]);
  const before = new Map(current.map((i) => [i.key, JSON.stringify(i)]));
  const plan: UploadPlan = {
    library: items,
    added: [],
    changed: [],
    unchanged: [],
    removed,
    shared,
    clashes,
    lookalikes,
    undecided: clashes.some((c) => !c.choice) || lookalikes.some((l) => !l.choice),
    stubbed: stubbed.filter((u) => uploadedPackages.has(u.inPackage ?? "")),
  };
  for (const item of items) {
    if (!uploadedKeys.has(item.key)) continue;
    const old = before.get(item.key);
    if (old === undefined) plan.added.push(item);
    else if (old === JSON.stringify(item)) plan.unchanged.push(item);
    else plan.changed.push(item);
  }
  return plan;
}

// Uploaded items whose name the library doesn't have yet, that are the same as a library item
// under another name. A core book's copy is offered first.
function findLookalikes(current: Item[], uploaded: Item[], uploadedPackages: Set<string>, choices: Record<string, string>): Lookalike[] {
  // A name the library already has (any book's copy) is a same-name case, never a lookalike.
  const namesHere = new Set(current.filter((i) => i.status !== "stub" && i.kind !== "package").map((i) => `${i.kind}|${matchName(i.name)}`));
  const byStats = new Map<string, Item[]>();
  for (const c of current) {
    const stats = c.homePackage && !uploadedPackages.has(c.homePackage) ? statsOf(c) : undefined;
    if (stats) byStats.set(stats, [...(byStats.get(stats) ?? []), c]);
  }
  const core = new Set(current.flatMap((i) => (i.kind === "game" ? i.core : [])));
  const out: Lookalike[] = [];
  for (const incoming of uploaded) {
    if (incoming.kind === "package" || !incoming.homePackage || namesHere.has(`${incoming.kind}|${matchName(incoming.name)}`)) continue;
    const stats = statsOf(incoming);
    const matches = (stats ? byStats.get(stats) ?? [] : []).filter((c) => matchName(c.name) !== matchName(incoming.name) && looksLike(incoming, c));
    if (matches.length === 0) continue;
    const existing = matches.find((m) => core.has(m.homePackage!)) ?? matches[0];
    out.push({ key: incoming.key, name: incoming.name, existing, incoming, choice: choices[incoming.key] as LookalikeChoice | undefined });
  }
  return out;
}

// The names inside an item (its rules, its equipment, its options) changed to the library's.
function renameReferences(item: Item, renamed: Map<string, string>): Item {
  const walk = (value: unknown, top: boolean): unknown => {
    if (Array.isArray(value)) return value.map((v) => walk(v, false));
    if (!value || typeof value !== "object") return value;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = k === "name" && !top && typeof v === "string" ? renamed.get(matchName(v)) ?? v : walk(v, false);
    return out;
  };
  return walk(item, true) as Item;
}

// The same content: everything but where it lives and which items its names matched.
function sameContent(a: Item, b: Item): boolean {
  const plain = (i: Item) => JSON.stringify(i, (k, v) => (k === "homePackage" || k === "item" ? undefined : v));
  return plain(a) === plain(b);
}

// --- Moving an item to another book -----------------------------------------------------------------

// The item's home changes and it's listed in the new package instead of the old one. Its key stays,
// so everything that names it still finds it; dependencies follow on the next read.
export function moveItem(items: Item[], key: string, toPackage: string): Item[] {
  const item = items.find((i) => i.key === key);
  if (!item || !item.homePackage || item.homePackage === toPackage) return items;
  const from = item.homePackage;
  const moved = items.map((i) => {
    if (i.key === key) return { ...i, homePackage: toPackage } as Item;
    if (i.kind === "package" && i.key === from) return { ...i, members: i.members.filter((k) => k !== key) };
    if (i.kind === "package" && i.key === toPackage) return { ...i, members: [...i.members, key] };
    return i;
  });
  return refreshLibrary(moved).items;
}

// --- Removing packages from the device ------------------------------------------------------------

// The packages go, and every item that lives in them; names elsewhere that pointed at them become stubs
// on the refresh. Contexts that listed them say so (a package that isn't on the device).
export function removePackages(items: Item[], packageKeys: string[]): Item[] {
  const gone = new Set(packageKeys);
  const kept = items.filter((i) => !gone.has(i.key) && !(i.homePackage && gone.has(i.homePackage)));
  return refreshLibrary(kept).items;
}

// A game goes with all its packages; contexts made for it stay (they say the game is missing).
export function removeGame(items: Item[], gameKey: string): Item[] {
  const game = items.find((i) => i.key === gameKey);
  if (!game || game.kind !== "game") return items;
  const packages = items.filter((i) => i.kind === "package" && i.game === game.shortName).map((p) => p.key);
  return removePackages(items.filter((i) => i.key !== gameKey), packages);
}
