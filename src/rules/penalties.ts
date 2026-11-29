// Kit penalties a unit ignores (owner, 29 Nov: the Bretonnian Warhorse isn't slowed by barding).
// A special rule whose type reads "Ignores <kit type> Penalties" ("Ignores Armour Penalties")
// lets whoever holds it skip that kit's penalties: the stat changes below zero on kit of that type
// (Barding, type armour: M -1). The rule may be the unit's own or its race cell's (a tree such as
// Horse · Bretonnian Warhorse). Nothing here names a game, a rule or a kit type.

import type { Item, RaceProfile, SpecialRule, Stats, Term } from "../items/items";
import { matchName } from "../items/keys";

const IGNORES = /^ignores\s+(.+?)\s+penalties$/i;

// The kit types whose penalties these rules let the holder ignore, with the rule that does it.
export function ignoredPenalties(rules: Term[], reach: Item[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const term of rules) {
    const rule = reach.find((i): i is SpecialRule => i.kind === "special-rule" && (i.key === term.item || matchName(i.name) === matchName(term.name)));
    const m = IGNORES.exec(rule?.ruleType?.trim() ?? "");
    if (rule && m) out.set(matchName(m[1]), rule.name);
  }
  return out;
}

// The rules a race cell gives: added to the unit's own when looking for penalties ignored.
export function raceCellRules(cell: RaceProfile | undefined): Term[] {
  return cell?.rules ?? [];
}

// A kit item's stat changes, less the penalties ignored for its type.
export function withoutIgnored(stats: Stats, kitType: string | undefined, ignored: Map<string, string>): Stats {
  if (!kitType || !ignored.has(matchName(kitType))) return stats;
  const out: Stats = {};
  for (const [name, stat] of Object.entries(stats)) {
    const penalty = typeof stat !== "number" && stat.change !== undefined && stat.change < 0;
    if (!penalty) out[name] = stat;
  }
  return out;
}
