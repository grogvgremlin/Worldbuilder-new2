// The filter in a limit's square brackets: which units it counts. Written by the owner in the sheet,
// so it's read here rather than coded per rule (owner, 23 Nov: "general not specific coding").
//   units[not Character; Troop Type not Swarm,War Beasts,War Machine]
//   units[Not(Character);Not(Troop Type(Swarm,War Beasts,War Machine))]   (the same, in bracket form)
//   General[Character]
// Parts separated by ";" must all hold. A part is one of:
//   Character                 a character
//   Troop Type(A,B) / Troop Type A,B         its troop type is one of these
//   Category(A,B) / Category A,B             its army category is one of these (Core, Special …)
//   Unit(A,B) / Unit A,B                     it's one of these entries, by name
//   Rule(A,B) / Rule A,B                     it has one of these special rules (Rule(Wizard(3)): with that value)
//   Named / Named Character                  a named character
//   Limited                                  its entry already has a limit (own, or an army rule naming it)
//   Role(A,B) / Role A,B                     it holds one of these roles
//   a role's own name                        the same: "General" when the game has a General role
//                                            (Settra must be the General:
//                                            units[Unit(Settra the Imperishable); not General]~0~army)
// The roles are the game's (its role rows in command.csv, or game.yaml roles), passed in: no role is
// named in the code (sweep G27).
// and any of them can be negated: "not X", "X not A,B" or "Not(X)".
// Lists inside may use "," or "|". Design: build-log Part B decision 15 (limits: what~amount~per).
//
// Pure.

import { matchName } from "../items/keys";
import { splitTop } from "../notation/split";

// What a filter needs to know about a unit.
// `rules`: each rule's name and, where it has a value, "Name(value)" too (Rule(Wizard(3)) matches a
// Level 3 Wizard). `named`: a named character. `limited`: its entry already has a limit (its own, or an
// army rule naming it), for composition sets that only limit what isn't (Combined Arms).
export type Filterable = { name: string; character: boolean; troopType?: string; category: string; rules: string[]; named?: boolean; limited?: boolean; roles?: string[] };

type Test = { field: "character" | "troop type" | "category" | "unit" | "rule" | "named" | "limited" | "role"; values: string[]; not: boolean };

export type Filter = { tests: Test[]; problems: string[] };

const FIELDS: Record<string, Test["field"]> = { character: "character", "troop type": "troop type", category: "category", unit: "unit", rule: "rule", named: "named", "named character": "named", limited: "limited", role: "role" };

// `roles`: the game's roles, so a part may be a role's own name.
export function readFilter(where: string | undefined, roles: string[] = []): Filter {
  const filter: Filter = { tests: [], problems: [] };
  for (const part of splitTop(where ?? "", ";").map((p) => p.trim()).filter(Boolean)) {
    const test = readPart(part, roles);
    if (test) filter.tests.push(test);
    else filter.problems.push(`can't read “${part}” in a limit's filter (e.g. Not(Character); Troop Type(Infantry))`);
  }
  return filter;
}

function readPart(text: string, roles: string[], not = false): Test | null {
  const t = text.trim();
  // Not(X)
  const wrapped = /^not\s*\((.*)\)$/i.exec(t);
  if (wrapped) return readPart(wrapped[1], roles, !not);
  // not X
  const prefixed = /^not\s+(.*)$/i.exec(t);
  if (prefixed) return readPart(prefixed[1], roles, !not);
  // A role by its own name
  const role = roles.find((r) => matchName(r) === matchName(t));
  if (role) return { field: "role", values: [role], not };
  // Field(A,B)
  const bracketed = /^([a-z ]+?)\s*\((.*)\)$/i.exec(t);
  if (bracketed && FIELDS[bracketed[1].trim().toLowerCase()]) return { field: FIELDS[bracketed[1].trim().toLowerCase()], values: list(bracketed[2]), not };
  // Field not A,B  /  Field A,B  /  Field
  for (const [word, field] of Object.entries(FIELDS)) {
    if (t.toLowerCase() === word) return { field, values: [], not };
    if (t.toLowerCase().startsWith(word + " ")) {
      let rest = t.slice(word.length).trim();
      let negated = not;
      if (/^not\s+/i.test(rest)) (rest = rest.replace(/^not\s+/i, ""), (negated = !negated));
      return { field, values: list(rest), not: negated };
    }
  }
  return null;
}

function list(text: string): string[] {
  return text.split(/[,|]/).map((v) => v.trim()).filter(Boolean);
}

export function passesFilter(unit: Filterable, filter: Filter): boolean {
  return filter.tests.every((test) => holds(unit, test) !== test.not);
}

function holds(unit: Filterable, test: Test): boolean {
  const among = (value: string | undefined) => value !== undefined && test.values.some((v) => matchName(v) === matchName(value));
  if (test.field === "character") return unit.character;
  if (test.field === "named") return !!unit.named;
  if (test.field === "limited") return !!unit.limited;
  if (test.field === "role") return (unit.roles ?? []).some((r) => among(r));
  if (test.field === "troop type") return among(unit.troopType);
  if (test.field === "category") return among(unit.category);
  if (test.field === "unit") return among(unit.name);
  return unit.rules.some((r) => among(r));
}
