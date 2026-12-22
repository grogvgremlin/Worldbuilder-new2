// Contingents: rosters held inside a roster (design/army-lists.md §4, grand armies; §5 TOW allies;
// sweep G8). An allied contingent is "a miniature army in its own right": a roster of its own, from its
// own army list, linked to the roster it's part of (`contingentOf`). Every roster check runs on it as on
// any list; the roster it's part of counts its points towards a category and shows its issues.
// What's the game's, not the code's:
//   - which armies may ally, and how: an army's allies rows (allies.csv: the ally's list, its own or
//     the lists built on it, its attitude rule, the category it's spent from);
//   - the kinds of contingent (game.yaml `contingents`): each brings a composition set of its own
//     limits ("Allied General": General[Character]~1~army) and leaves out the main army's rules, by
//     name, that it doesn't keep ("The General", "Minimum Three Units");
//   - how many contingents a list may hold: a limit counting the kind by name
//     ("allied contingent~0-1~army").
//
// Pure.

import { matchName } from "../items/keys";
import type { Ally, ArmyList, CompositionRule, Game, Item, Package, Roster } from "../items/items";

export type ContingentKind = NonNullable<Game["contingents"]>[number];

// An ally the list may draw a contingent from: its row, the army lists it allows (in reach), and the
// lists it names that aren't switched on in the game.
export type AllyOption = { ally: Ally; kind: ContingentKind | undefined; lists: ArmyList[]; notOn: string[] };

// The game's contingent kind an ally row makes (its own, or the game's first).
export function kindOf(game: Game | undefined, ally: Ally | undefined): ContingentKind | undefined {
  const kinds = game?.contingents ?? [];
  if (ally?.contingent) return kinds.find((k) => matchName(k.name) === matchName(ally.contingent!));
  return kinds[0];
}

// The contingent kind by name.
export function kindNamed(game: Game | undefined, name: string): ContingentKind | undefined {
  return game?.contingents?.find((k) => matchName(k.name) === matchName(name));
}

// The contingents a roster holds.
export function contingentsOf(roster: Roster, items: Item[]): Roster[] {
  return items.filter((i): i is Roster => i.kind === "roster" && i.contingentOf?.roster === roster.key);
}

// The allies a list may draw a contingent from, with the army lists each allows. `reach`: what's in the
// roster's game; `armyList`: the list it's built from (its allies are its package's rows).
export function allyOptions(armyList: ArmyList | undefined, reach: Item[], items: Item[], game: Game | undefined): AllyOption[] {
  if (!armyList) return [];
  const allies = reach.filter((i): i is Ally => i.kind === "ally" && i.homePackage === armyList.homePackage);
  const lists = reach.filter((i): i is ArmyList => i.kind === "army-list" && !i.extends);
  return allies.map((ally) => {
    const named = items.filter((i): i is ArmyList => i.kind === "army-list" && !i.extends && matchName(i.name) === matchName(ally.name));
    const allowed = ally.builtOn ? lists.filter((l) => named.some((n) => builtOn(l, n, items))) : lists.filter((l) => matchName(l.name) === matchName(ally.name));
    const notOn = allowed.length || ally.builtOn ? [] : [ally.name];
    return { ally, kind: kindOf(game, ally), lists: allowed, notOn };
  });
}

// Is a list built on another: its book needs the other's book (an Army of Infamy needs its army's)?
function builtOn(list: ArmyList, base: ArmyList, items: Item[]): boolean {
  if (list.key === base.key || !list.homePackage || !base.homePackage) return false;
  const pkg = items.find((i): i is Package => i.kind === "package" && i.key === list.homePackage);
  return !!pkg?.needsStated?.includes(base.homePackage);
}

// A new contingent for a roster, from an ally's list: a roster of its own in the same game.
export function newContingent(host: Roster, ally: Ally, list: ArmyList, kind: string, items: Item[]): Roster {
  const taken = new Set(items.map((i) => i.key));
  const base = `${host.key}.contingent`;
  let key = base;
  for (let n = 2; taken.has(key); n++) key = `${base}-${n}`;
  return { key, kind: "roster", name: list.name, context: host.context, armyList: list.key, target: 0, units: [], contingentOf: { roster: host.key, ally: ally.key, kind } };
}

// The composition rules for a contingent of this kind: the list's own and the game's, less those the
// kind leaves out, plus the kind's own set.
export function rulesForContingent(rules: CompositionRule[], kind: ContingentKind | undefined, items: Item[]): CompositionRule[] {
  if (!kind) return rules;
  const leftOut = (kind.leavesOut ?? []).map(matchName);
  const kept = rules.filter((r) => !leftOut.includes(matchName(r.name)));
  return [...kept, ...setRules(kind.set, items).filter((r) => !kept.some((k) => k.key === r.key))];
}

// The composition rules of a composition set, by its name.
function setRules(set: string | undefined, items: Item[]): CompositionRule[] {
  if (!set) return [];
  const pkg = items.find((i): i is Package => i.kind === "package" && !!i.setIn && matchName(i.name) === matchName(set));
  const members = new Set(pkg?.members ?? []);
  return items.filter((i): i is CompositionRule => i.kind === "composition-rule" && members.has(i.key));
}

// The composition sets a contingent kind brings: not offered as a choice for a whole list.
export function contingentSets(game: Game | undefined): string[] {
  return (game?.contingents ?? []).map((k) => k.set).filter((s): s is string => !!s);
}

// Removes a roster and its contingents.
export function withContingents(roster: Roster, items: Item[]): Roster[] {
  return [roster, ...contingentsOf(roster, items)];
}
