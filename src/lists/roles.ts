// Roles in a list (sweep G27): the game's roles (its role rows in command.csv, or game.yaml `roles`),
// held by units of a roster. No role is named in the code.
// - A role with a Link Key (Battle Standard Bearer: BSB) is taken as that slot; the others (General)
//   are ticked on the unit (the roster unit's `roles`).
// - Who may hold a role, and how many, are the composition rules' limits counting it, written with the
//   role's name: "General[Character]~1~army" (the army has one General, a character). A unit is offered a
//   role when it passes the filter of every limit counting it; no limit, any unit.
// - The units filter reads a role's name too: units[Unit(Settra); not General]~0~army.
//
// Pure.

import { matchName } from "../items/keys";
import type { CompositionRule, Limit, RosterUnit } from "../items/items";
import { passesFilter, readFilter, type Filterable } from "./unit-filter";
import type { RoleChoice, UnitView } from "./roster";

// The game's role a name means (by its own spelling), or null.
export function roleNamed(name: string, roles: string[]): string | null {
  return roles.find((r) => matchName(r) === matchName(name.trim())) ?? null;
}

// The roles a unit holds: ticked, or a role's slot taken.
export function rolesHeld(ru: RosterUnit, roles: string[]): string[] {
  const fromSlots = ru.slots.map((s) => roleNamed(s, roles)).filter((r): r is string => r !== null);
  return [...new Set([...(ru.roles ?? []), ...fromSlots])];
}

// The roles ticked on a unit: those no slot kind with a code (BSB) takes.
export function tickedRoles(roles: string[], slotKinds: Map<string, string>): string[] {
  const bySlot = [...slotKinds].filter(([code]) => code.trim() !== "").map(([, name]) => matchName(name));
  return roles.filter((r) => !bySlot.includes(matchName(r)));
}

// The units holding a role.
export function holders(units: UnitView[], role: string): UnitView[] {
  return units.filter((u) => u.roles.some((r) => matchName(r) === matchName(role)));
}

// Each unit's role choices: the ticked roles whose limits' filters it passes, each with why another
// can't take it when it's taken as often as allowed.
export function offerRoles(units: UnitView[], rules: CompositionRule[], allowed: (limit: Limit) => { max: number | null }, ticked: string[]): void {
  for (const role of ticked) {
    const limits = rules.flatMap((rule) => rule.limits.limits.filter((l) => matchName(l.counts) === matchName(role)).map((limit) => ({ rule, limit })));
    const full = fullText(limits, holders(units, role).length, allowed);
    for (const u of units) {
      if (!u.taken) continue;
      const unit: Filterable = { name: u.taken.name, character: u.taken.character, troopType: u.taken.troopType?.type, category: u.category, rules: u.taken.rules.map((r) => r.name), named: u.taken.troopType?.named, roles: u.roles };
      const mayHold = limits.every(({ limit }) => passesFilter(unit, readFilter(limit.where, ticked)));
      const holds = u.roles.some((r) => matchName(r) === matchName(role));
      if (!mayHold && !holds) continue;
      const choice: RoleChoice = { name: role };
      if (!holds && full) choice.full = full;
      u.roleChoices.push(choice);
    }
  }
}

function fullText(limits: { rule: CompositionRule; limit: Limit }[], n: number, allowed: (limit: Limit) => { max: number | null }): string | undefined {
  for (const { rule, limit } of limits) {
    const max = allowed(limit).max;
    if (max !== null && n >= max) return `${rule.name}: ${n} taken, at most ${max}`;
  }
  return undefined;
}
