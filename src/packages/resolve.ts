// Matching names to items, and the dependencies that follow from it.
// Data structure: rebuild/data-structure.md §2 (names, not keys, on upload), §5 (dependencies found
// and stated). Build-log Part B decisions 8–9: names match within the kind a column expects; a plain
// trailing "s" matches the name without it (Halberds -> Halberd); an item's aliases match too.

import { basisOf } from "../library/based-on";
import type { AliasList, Item, Option, Options, Package, Term, Unit } from "../items/items";
import { itemKey, matchName } from "../items/keys";
import type { RaceDimension } from "../items/items";
import { DEFAULT_DIMENSIONS, dimensionsOf, gameOf, profileKey } from "../items/race-dimensions";

export type Kind = "unit" | "equipment" | "magic-item" | "special-rule" | "spell" | "lore" | "slot-kind";

// What a unit's rules and rules options name: a special rule, or a lore (a Wizard's lore choice;
// the Anvil of Doom's "Strike the Runes" is a rule and a lore of the same name).
const RULES: Kind[] = ["special-rule", "lore"];

// Every item of the matchable kinds, by kind and by matched name (including aliases).
// Where several books have the same name, the nearest copy wins (owner, 20 Dec): the asking item's
// own book, then the books it belongs to, says it needs or corrects (and theirs, nearest first), then
// the game's core (rulebook, app additions), then any other book.
export class NameIndex {
  // kind -> matched name -> every item of that name, in the order given
  private byKind = new Map<Kind, Map<string, Candidate[]>>();
  private packages = new Map<string, Package>();
  private coreOf = new Map<string, string[]>(); // game -> its core packages
  private distances = new Map<string, Map<string, number>>(); // from package -> package -> steps

  constructor(items: Item[]) {
    for (const item of items) {
      if (item.kind === "package") this.packages.set(item.key, item);
      if (item.kind === "game") this.coreOf.set(item.shortName, item.core);
      if (item.kind === "unit") this.add("unit", item.name, item);
      if (item.kind === "equipment") {
        this.add("equipment", item.name, item);
        for (const alias of item.aliases) this.add("equipment", alias, item);
      }
      if (item.kind === "magic-item") this.add("magic-item", item.name, item);
      if (item.kind === "special-rule") this.add("special-rule", item.name, item);
      if (item.kind === "spell") this.add("spell", item.name, item);
      if (item.kind === "lore") this.add("lore", item.name, item);
      if (item.kind === "slot-kind" && item.code) this.add("slot-kind", item.code, item); // a role has no code
    }
    // A book's aliases (aliases.csv): its names join those of the item they name, wherever it is.
    for (const alias of items) if (alias.kind === "alias") this.addAliases(alias);
  }

  private addAliases(alias: AliasList): void {
    const names = this.byKind.get(alias.of);
    const found = names?.get(matchName(alias.name));
    if (!names || !found?.length) return; // the item isn't loaded: the names do nothing
    const target = this.nearest(found, alias.homePackage);
    for (const name of alias.names) {
      const m = matchName(name);
      names.set(m, [...(names.get(m) ?? []), target]);
    }
  }

  private add(kind: Kind, name: string, item: Item): void {
    if (!this.byKind.has(kind)) this.byKind.set(kind, new Map());
    const names = this.byKind.get(kind)!;
    const m = matchName(name);
    names.set(m, [...(names.get(m) ?? []), { key: item.key, home: item.homePackage, stub: item.status === "stub" }]);
  }

  // The key for a name, trying each kind in order; null if nothing matches. A real item before a
  // stub, then the nearest copy to the asking item's book.
  find(name: string, kinds: Kind[], fromPackage?: string): string | null {
    const m = matchName(name);
    for (const kind of kinds) {
      const names = this.byKind.get(kind);
      if (!names) continue;
      const found = names.get(m) ?? (m.endsWith("s") ? names.get(m.slice(0, -1)) : undefined);
      if (found?.length) return this.nearest(found, fromPackage).key;
    }
    return null;
  }

  private nearest(found: Candidate[], fromPackage: string | undefined): Candidate {
    const steps = fromPackage ? this.stepsFrom(fromPackage) : new Map<string, number>();
    const rank = (c: Candidate) => (c.stub ? 1_000_000 : 0) + (steps.get(c.home ?? "") ?? 100_000);
    return found.reduce((best, c) => (rank(c) < rank(best) ? c : best));
  }

  // How many steps from a package to each package it leans on: part of, needs (stated) and corrects,
  // and theirs; the game's core after those.
  private stepsFrom(start: string): Map<string, number> {
    const known = this.distances.get(start);
    if (known) return known;
    const steps = new Map<string, number>([[start, 0]]);
    let frontier = [start];
    while (frontier.length) {
      const next: string[] = [];
      for (const key of frontier)
        for (const near of this.leansOn(key))
          if (!steps.has(near)) {
            steps.set(near, steps.get(key)! + 1);
            next.push(near);
          }
      frontier = next;
    }
    const game = this.packages.get(start)?.game;
    for (const core of (game && this.coreOf.get(game)) ?? []) if (!steps.has(core)) steps.set(core, 50_000);
    this.distances.set(start, steps);
    return steps;
  }

  private leansOn(key: string): string[] {
    const pkg = this.packages.get(key);
    if (!pkg) return [];
    return [pkg.partOf, pkg.setIn, ...pkg.needsStated, ...(pkg.corrects ?? [])].filter((k): k is string => !!k);
  }
}

type Candidate = { key: string; home: string | undefined; stub: boolean };

// A name that matched nothing: where, in which package, and the kinds it was looked for in.
export type Unmatched = { name: string; where: string; inPackage: string | undefined; kinds: Kind[] };

// Fills in `item` on every name in the items given, against everything in `index`.
export function resolveNames(items: Item[], index: NameIndex): Unmatched[] {
  const unmatched: Unmatched[] = [];
  let inPackage: string | undefined;
  // The game's own words in conditions name no item: troop types, roles, label words (Mounted).
  const gameWords = (i: Item) => (i.kind === "game" ? [...(i.troopTypes ?? []), ...(i.roles ?? []), ...Object.keys(i.labelWords ?? {})] : []);
  const ownWords = new Set(items.flatMap(gameWords).map(matchName));
  // A condition's name: Only(Charging), MayBe(Imperial Wizard). It names a rule or a unit, so one that
  // matches nothing is stubbed as a rule (owner, 23 Nov: "Charging" on the lance). Troop types and
  // counts ("1 per Wizard") aren't names.
  const condition = (t: Term, where: string) => {
    if (isRuleName(t) || !t.detail) return;
    for (const part of t.detail.split(/[|,]/).map((x) => x.trim()).filter(Boolean)) {
      if (/^\d+\s+per\b/i.test(part) || ownWords.has(matchName(part))) continue;
      if (index.find(part, ["special-rule", "unit"], inPackage) === null) unmatched.push({ name: part, where: where + ", condition", inPackage, kinds: ["special-rule"] });
    }
  };
  const conditions = (list: Term[] | undefined, where: string) => list?.forEach((t) => condition(t, where));
  const statConditions = (stats: Record<string, unknown> | undefined, where: string) => {
    for (const stat of Object.values(stats ?? {})) if (stat && typeof stat === "object" && "when" in stat) conditions((stat as { when?: Term[] }).when, where);
  };
  const look = (term: Term | Option, kinds: Kind[], where: string) => {
    term.item = index.find(term.name, kinds, inPackage);
    if (term.item === null) unmatched.push({ name: term.name, where, inPackage, kinds });
    // What's linked in square brackets is rules: Two Handed[-Strike Last] (owner, 23 Nov).
    for (const linked of ("linked" in term ? term.linked : undefined) ?? []) {
      if (isRuleName(linked)) look(linked, ["special-rule"], where);
      else condition(linked, where);
    }
  };
  const terms = (list: Term[] | undefined, kinds: Kind[], where: string) => list?.forEach((t) => look(t, kinds, where));
  const equipmentKinds = (t: Term | Option): Kind[] => (t.as === "Mount" ? ["unit"] : ["equipment", "magic-item", "unit"]);

  for (const item of items) {
    const where = item.name;
    inPackage = item.homePackage;
    // An item based on another names an item of its own kind (Based On).
    const basis = basisOf(item);
    if (basis) look(basis, [item.kind as Kind], where + ", based on");
    if (item.kind === "unit") {
      if (item.inherits) look(item.inherits, ["unit"], where + ", inherits");
      for (const row of item.rows) {
        statConditions(row.stats, where);
        row.equipment.forEach((t) => look(t, equipmentKinds(t), where + ", equipment"));
        terms(row.rules.filter((t) => t.change !== "replace"), RULES, where + ", rules");
        resolveOptions(row.equipmentOptions, (o) => equipmentKinds(o), look, where + ", equipment options", condition);
        resolveOptions(row.rulesOptions, () => RULES, look, where + ", rules options", condition);
        row.slots?.slots.forEach((s) => {
          s.item = index.find(s.code, ["slot-kind"], inPackage);
          if (s.item === null) unmatched.push({ name: s.code, where: where + ", slots", inPackage, kinds: ["slot-kind"] });
        });
      }
    }
    if (item.kind === "equipment" || item.kind === "magic-item") {
      item.otherProfiles?.forEach((p) => terms(p.rules.filter(isRuleName), ["special-rule"], where + ", profile " + p.name));
      statConditions(item.stats, where);
      if (!(item.kind === "equipment" && item.type === "allowance")) conditions(item.rules, where); // an allowance's Only() lists types
    }
    if (item.kind === "equipment") {
      terms(item.countsAs, ["equipment"], where + ", counts as");
      terms(item.rules.filter(isRuleName), ["special-rule"], where + ", rules");
    }
    if (item.kind === "race-profile") terms(item.rules.filter(isRuleName), ["special-rule"], where + ", rules");
    if (item.kind === "magic-item") {
      terms(item.countsAs, ["equipment"], where + ", counts as");
      terms(item.rules.filter(isRuleName), ["special-rule"], where + ", rules");
    }
    if (item.kind === "alias") item.item = index.find(item.name, [item.of], inPackage); // nothing is stubbed for it
    if (item.kind === "patch") {
      for (const change of item.changes) {
        // What a patch changes must already exist: no stub is made for it (the roster says it's missing).
        if (change.targetKind !== "composition-rule") change.target.item = index.find(change.target.name, [change.targetKind], inPackage);
        const u = change.unit;
        if (u) {
          u.equipment?.filter((t) => t.change !== "remove").forEach((t) => look(t, equipmentKinds(t), where + ", equipment"));
          terms(u.rules?.filter((t) => t.change !== "replace" && t.change !== "remove"), RULES, where + ", rules");
          resolveOptions(u.equipmentOptions, (o) => equipmentKinds(o), look, where + ", equipment options", condition);
          resolveOptions(u.rulesOptions, () => RULES, look, where + ", rules options", condition);
          u.slots?.slots.forEach((sl) => (sl.item = index.find(sl.code, ["slot-kind"], inPackage)));
        }
        terms(change.equipment?.rules?.filter(isRuleName), ["special-rule"], where + ", rules");
      }
    }
    if (item.kind === "slot-kind") terms(item.equipment, ["equipment"], where + ", equipment");
    if (item.kind === "spell") terms(item.rules.filter(isRuleName), ["special-rule"], where + ", rules");
    if (item.kind === "lore") item.spells.forEach((m) => look(m.spell, ["spell"], where + ", spells"));
    if (item.kind === "army-list") item.entries.forEach((e) => terms(e.rules?.filter(isRuleName), RULES, where + ", entry rules")); // Only(...) is a condition
  }
  return unmatched;
}

// Conditions and statuses (Only, MayBe) are not names of items.
function isRuleName(t: Term): boolean {
  return !/^(only|maybe)$/i.test(t.name);
}

function resolveOptions(
  cell: Options | undefined,
  kinds: (o: Option | Term) => Kind[],
  look: (t: Term | Option, kinds: Kind[], where: string) => void,
  where: string,
  condition: (t: Term, where: string) => void = () => {},
): void {
  if (!cell) return;
  cell.removeInherited?.forEach((t) => look(t, kinds(t), where));
  for (const group of cell.groups)
    for (const option of group.options) {
      look(option, kinds(option), where);
      option.conditions?.forEach((c) => condition(c, where)); // Only(Mounted)
      option.replaces?.forEach((t) => look(t, kinds(t), where));
      option.grants?.filter((g) => g.name !== "Troop Type").forEach((g) => look(g, ["special-rule"], where));
    }
}

// --- Dependencies found from references ---------------------------------------------------------

// For one package: every other package its members' names lead to, with the names that lead there.
// Worked out on read; never stored.
export function foundNeeds(pkg: Package, items: Item[]): Map<string, string[]> {
  const byKey = new Map(items.map((i) => [i.key, i]));
  const needs = new Map<string, Set<string>>();
  const note = (key: string | null | undefined) => {
    if (!key) return;
    const target = byKey.get(key);
    if (!target?.homePackage || target.homePackage === pkg.key) return;
    if (!needs.has(target.homePackage)) needs.set(target.homePackage, new Set());
    needs.get(target.homePackage)!.add(target.name);
  };
  for (const key of pkg.members) {
    const item = byKey.get(key);
    if (item) for (const ref of referencesOf(item, dimensionsOf(gameOf(pkg.key, items)))) note(ref);
  }
  return new Map([...needs].map(([k, names]) => [k, [...names].sort()]));
}

// Every item key an item refers to.
// `dims`: the game's race dimensions, to place a unit's race cells.
export function referencesOf(item: Item, dims: RaceDimension[] = DEFAULT_DIMENSIONS): string[] {
  const out: (string | null | undefined)[] = [];
  const terms = (list?: Term[]) => list?.forEach((t) => out.push(t.item));
  const options = (cell?: Options) => {
    cell?.removeInherited?.forEach((t) => out.push(t.item));
    cell?.groups.forEach((g) => g.options.forEach((o) => (out.push(o.item), terms(o.grants), terms(o.replaces))));
  };
  out.push(basisOf(item)?.item);
  if (item.kind === "unit") {
    out.push(item.inherits?.item);
    for (const row of (item as Unit).rows) {
      // A row's race cells (blanks filled: Tree Core, Rank Base) name a profile the unit draws on.
      if (row.profile?.[dims[0].name]) out.push(profileKey(item.key.split(".")[0], row.profile, dims));
      terms(row.equipment);
      terms(row.rules);
      options(row.equipmentOptions);
      options(row.rulesOptions);
      row.slots?.slots.forEach((s) => out.push(s.item));
    }
  }
  if (item.kind === "equipment" || item.kind === "magic-item") (terms(item.countsAs), terms(item.rules), item.otherProfiles?.forEach((p) => terms(p.rules)));
  if (item.kind === "race-profile") terms(item.rules);
  if (item.kind === "slot-kind") terms(item.equipment);
  if (item.kind === "spell") terms(item.rules);
  if (item.kind === "lore") terms(item.spells.map((m) => m.spell));
  if (item.kind === "patch")
    for (const change of item.changes) {
      out.push(change.target.item); // a patch needs what it changes
      terms(change.unit?.equipment);
      terms(change.unit?.rules);
      options(change.unit?.equipmentOptions);
      options(change.unit?.rulesOptions);
      terms(change.equipment?.rules);
    }
  if (item.kind === "army-list") (item.entries.forEach((e) => (out.push(e.unit), terms(e.rules))), item.composition.forEach((c) => out.push(c)));
  return out.filter((k): k is string => typeof k === "string");
}
