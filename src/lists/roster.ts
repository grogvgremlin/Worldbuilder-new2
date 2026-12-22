// A roster worked out: what each unit costs and why, totals by category against the composition
// limits, and the issues. Building never blocks: an illegal roster is kept and its issues shown.
// Design: design/rosters.md §1–5 (a roster stores choices; the target is set up front);
// design/army-lists.md §3 (composition: percentages of the target; every set in reach applies, the
// tightest wins); design/validation-and-fixes.md §1–2 (issues: illegal, warning, notice).
// Build-log Part B decision 15 (limits: what~amount~per 1,000 of the roster target; an army rule wins
// over a unit's own); rebuild build log (composition sets chosen per context).
//
// Pure: a roster and the library in, a view out. Magic items are picked through allowances
// (src/lists/magic-items.ts).

import { fillFromBasis } from "../library/based-on";
import type { Ally, ArmyList, CompositionRule, Context, Cost, Game, Item, Limit, MagicItem, OptionGroup, Patch, Roster, RosterUnit, SlotKind, Term, Unit } from "../items/items";
import { applyScaling, limitMode, settingForLimit, settingValue, type LimitMode } from "../settings/settings";
import { matchName } from "../items/keys";
import { readContext } from "../context/context";
import { patched, patchesInPlay } from "../rules/patches";
import { optionKey, unitAsTaken, type UnitAsTaken } from "./unit-as-taken";
import { headingFor } from "../items/race-dimensions";
import { passesFilter, readFilter, type Filterable } from "./unit-filter";
import { bareNames, labelsCarried, meetsOneOf, type Holder, type LabelWords } from "./conditions";
import { allyOptions, contingentsOf, kindNamed, rulesForContingent, type AllyOption } from "./contingents";
import { holders, offerRoles, roleNamed, rolesHeld, tickedRoles } from "./roles";
import { itemPick, itemRuleIssues, itemsForAllowance, notForBearer, readItemPick, type PickedItem } from "./magic-items";

// `units`: the units it's about (marked on the list); `categories`: the army categories it's about
// (their headings go red), e.g. "no General" on Characters, "fewer than three units" on Core, Special, Rare.
// `about: "items"`: an issue about magic items (the item picker won't offer what would cause one).
export type Issue = { severity: "illegal" | "warning"; message: string; units: string[]; categories?: string[]; about?: "items" };

// A choice the unit offers: an option in a group, or a command slot.
// `blocked`: greyed out, and why (the limit mode "grey").
// `counted`: a command slot taken by a number of models rather than once (its most: null = any).
// `excludes`: the names of options it can't be taken with (Excludes(A|B) on the option: the book's "Or:").
export type Choice = { pick: string; label: string; costText: string; cost?: Cost; blocked?: string; counted?: { most: number | null }; name?: string; excludes?: string[]; onlyIf?: string[]; onlyFor?: string[]; as?: string };
// `full`: the group's limit is reached by other units, so its choices aren't offered here (the reason).
// An allowance: points to spend on items of some types ("Magic Items: up to 50 pts").
export type Allowance = { name: string; budget: number | null; most: number | null; text: string };
export type ChoiceGroup = { where: string; title: string; required: boolean; oneOf: boolean; choices: Choice[]; allowance?: Allowance; full?: string };

export type UnitView = {
  rosterUnit: RosterUnit;
  taken: UnitAsTaken | null;
  category: string;
  points: number;
  breakdown: string[]; // "10 × 7 = 70", "Handguns instead of Crossbow: 10 × 1 = 10", "Sergeant +5"
  choices: ChoiceGroup[];
  issues: Issue[];
  limits: string[]; // the limits on it, in words, with how many are taken: "This entry: 0–1 per 1,000 pts · 1 taken, at most 1 at 1,000 pts"
  roles: string[]; // the roles it holds: ticked (General), or a role's slot taken (Battle Standard Bearer)
  roleChoices: RoleChoice[]; // the roles it may be ticked for (see src/lists/roles.ts)
};

// A role a unit may be ticked for, and, when the role is taken as often as allowed, why no other can.
export type RoleChoice = { name: string; full?: string };

export type CategoryView = { category: string; points: number; limit: string; ok: boolean };

export type RosterView = {
  roster: Roster;
  armyList: ArmyList | undefined;
  units: UnitView[];
  total: number;
  categories: CategoryView[];
  issues: Issue[]; // the roster's own (each unit's are on the unit too)
  full: Record<string, string>; // entries that can't be added now (their limit is reached): entry id (unit key|category) -> why
  limitMode: LimitMode; // what to do with a choice over a limit: hide it, grey it out, or allow it with a warning
  contingents: ContingentView[]; // the contingents it holds (src/lists/contingents.ts)
  allies: AllyOption[]; // the allies it may draw a contingent from
};

// A contingent held by a roster: its own roster and view, the ally row it was taken through, the
// category its points count towards, and the attitude rule it carries.
export type ContingentView = { roster: Roster; view: RosterView; ally?: Ally; category: string; attitude?: string };

// --- What's in reach --------------------------------------------------------------------------

// Every item in a package switched on in the roster's context.
// A card switched off in the set-up isn't; equipment, rules and composition rules come with the
// patches in play already made (units take theirs in unitAsTaken, after their own entry).
export function inReach(context: Context, items: Item[], patches: Patch[] = patchesInPlay(context, items).applied): Item[] {
  const on = readContext(context, items).on;
  const off = new Set(context.off ?? []);
  // Patched first, then items based on another filled again, so a patch to a basis reaches its variants.
  return fillFromBasis(items.filter((i) => i.homePackage !== undefined && on.has(i.homePackage) && !off.has(i.key)).map((i) => patched(i, patches)));
}

// The army lists a context offers.
export function armyListsIn(context: Context, items: Item[]): ArmyList[] {
  return inReach(context, items).filter((i): i is ArmyList => i.kind === "army-list" && !i.extends);
}

// An army list with the entries other packages switched on add to it (lists that extend it, by name).
export function withExtensions(list: ArmyList | undefined, reach: Item[]): ArmyList | undefined {
  if (!list) return list;
  const extensions = reach.filter((i): i is ArmyList => i.kind === "army-list" && !!i.extends && matchName(i.extends) === matchName(list.name));
  return extensions.length ? { ...list, entries: [...list.entries, ...extensions.flatMap((e) => e.entries)] } : list;
}

// --- The roster --------------------------------------------------------------------------------

export function viewRoster(roster: Roster, items: Item[]): RosterView {
  const context = items.find((i): i is Context => i.kind === "context" && i.key === roster.context);
  const patches = context ? patchesInPlay(context, items).applied : [];
  const reach = context ? inReach(context, items, patches) : [];
  const armyList = withExtensions(reach.find((i): i is ArmyList => i.kind === "army-list" && i.key === roster.armyList), reach);
  // A unit's category: the entry it was taken through, else its first entry.
  const firstCategory = new Map<string, string>();
  for (const e of armyList?.entries ?? []) if (!firstCategory.has(e.unit)) firstCategory.set(e.unit, e.category);
  const categoryOf = (ru: RosterUnit) => ru.category ?? firstCategory.get(ru.unit) ?? "Other";
  const entryOf = (ru: RosterUnit) => armyList?.entries.find((e) => e.unit === ru.unit && e.category === categoryOf(ru));
  const slotKinds = new Map(reach.filter((i): i is SlotKind => i.kind === "slot-kind").map((s) => [s.code, s.name]));

  const gameHere = items.find((i): i is Game => i.kind === "game" && i.shortName === context?.game);
  const heading = (column: string) => headingFor(gameHere, column);
  const givenRules = (ru: RosterUnit) => (entryOf(ru)?.rules ?? []).filter((t) => !/^only$/i.test(t.name));
  const words: GameWords = { labels: gameHere?.labelWords ?? {}, roles: gameHere?.roles ?? [] };
  const units = roster.units.map((ru) => viewUnit(ru, reach, patches, categoryOf(ru), givenRules(ru), slotKinds, heading, words));
  const contingents = roster.contingentOf ? [] : contingentsOf(roster, items).map((c) => viewContingent(c, items));
  const ownTotal = units.reduce((n, u) => n + u.points, 0);
  const total = ownTotal + contingents.reduce((n, c) => n + c.view.total, 0);
  // A contingent is a miniature army of the size it is: its percentages are of its own points.
  const target = roster.contingentOf ? ownTotal : roster.target;
  const issues: Issue[] = [];
  if (!context) issues.push({ severity: "warning", message: "its pick-up game isn't on the device", units: [] });
  else if (!armyList) issues.push({ severity: "warning", message: "its army list isn't switched on in the game", units: [] });
  if (!roster.contingentOf && total > roster.target) issues.push({ severity: "illegal", message: `over the points limit: ${total} of ${roster.target}`, units: [] });

  const game = items.find((i): i is Game => i.kind === "game" && i.shortName === context?.game);
  const kind = roster.contingentOf ? kindNamed(game, roster.contingentOf.kind) : undefined;
  const rules = roster.contingentOf ? rulesForContingent(compositionRules(armyList, reach), kind, items) : compositionRules(armyList, reach);
  const categories = categoryTotals(units, rules, target, issues, contingentPoints(contingents));
  const allowed = allowedBy(game, items, context, { ...roster, target }, issues, units, words.roles);
  const entries = entryUnits(armyList, reach, patches);
  const limited = limitedEntries(entries, rules);
  for (const rule of rules) for (const limit of rule.limits.limits) checkArmyLimit(rule.name, limit, units, entries, allowed, target, issues, words.roles, limited);
  const mode = limitMode(game, items, context, roster);
  checkEntryLimits(units, allowed, target, issues, mode);
  checkEntriesOwnLimits(units, entries, allowed, target, issues);
  issues.push(...contingentCountIssues(rules, contingents, game, allowed));
  for (const c of contingents) for (const i of c.view.issues) issues.push({ ...i, message: `${c.roster.name} (${c.roster.contingentOf?.kind}): ${i.message}`, units: [], categories: [c.category] });
  issues.push(...attachmentIssues(game, units));
  const unmet = entryConditions(armyList, units, words.roles);
  for (const found of itemRuleIssues(pickedItems(units, reach), rules)) issues.push({ severity: "illegal", ...found, about: "items" });
  const full = fullEntries(rules, units, entries, allowed, target);
  // An entry whose condition on the army isn't met: not offered, and units taken through it flagged.
  for (const [id, why] of Object.entries(unmet)) {
    full[id] ??= why;
    for (const u of units.filter((x) => entryId(x.rosterUnit.unit, x.category) === id))
      issues.push({ severity: "illegal", message: `${u.taken?.name} as ${u.category}: ${why}`, units: [u.rosterUnit.id] });
  }
  describeLimits(units, rules, allowed, target);
  offerRoles(units, rules, allowed, tickedRoles(words.roles, slotKinds));
  for (const u of units) issues.push(...u.issues);
  return { roster, armyList, units, total, categories, issues: dedupe(issues), full, limitMode: mode, contingents, allies: roster.contingentOf ? [] : allyOptions(armyList, reach, items, game) };
}

// `entryRules`: rules the army list entry gives units taken through it (mercenaries gain Mercenaries).
function viewUnit(ru: RosterUnit, reach: Item[], patches: Patch[], category: string, entryRules: Term[], slotKinds: Map<string, string>, heading: (column: string) => string, words: GameWords): UnitView {
  const unit = reach.find((i): i is Unit => i.kind === "unit" && i.key === ru.unit);
  const view: UnitView = { rosterUnit: ru, taken: null, category, points: 0, breakdown: [], choices: [], issues: [], limits: [], roles: rolesHeld(ru, words.roles), roleChoices: [] };
  if (!unit) {
    view.issues.push({ severity: "warning", message: "this unit isn't in any package switched on", units: [ru.id] });
    return view;
  }
  const taken = unitAsTaken(unit, reach, patches);
  // A new array: the one unitAsTaken gives may be the unit's own.
  taken.rules = [...taken.rules, ...entryRules.filter((r) => !taken.rules.some((t) => matchName(t.name) === matchName(r.name)))];
  view.taken = taken;
  view.choices = choicesFor(taken, slotKinds, heading);

  // The unit itself.
  if (taken.cost) {
    const each = taken.cost.points;
    const n = taken.cost.per === "model" ? ru.size : 1;
    view.points += each * n;
    view.breakdown.push(taken.cost.per === "model" ? `${ru.size} × ${each} = ${each * n}` : `${taken.name} ${each}`);
  }
  // What was picked.
  for (const pick of [...ru.slots.map((s) => `command|${s}`), ...ru.picks.filter((p) => !readItemPick(p))]) {
    const choice = findChoice(view.choices, pick);
    if (!choice) {
      view.issues.push({ severity: "warning", message: `“${pick.split("|")[1]}” isn't offered any more`, units: [ru.id] });
      continue;
    }
    const cost = choice.cost;
    if (choice.counted) view.issues.push(...countIssues(ru, choice));
    if (!cost || cost.points === 0) continue;
    if (choice.counted) {
      const n = slotCount(ru, choice.label);
      view.points += cost.points * n;
      view.breakdown.push(`${choice.label}: ${n} × ${cost.points} = ${cost.points * n}`);
      continue;
    }
    const n = cost.per === "model" ? ru.size : 1;
    view.points += cost.points * n;
    view.breakdown.push(cost.per === "model" ? `${choice.label}: ${ru.size} × ${cost.points} = ${cost.points * n}` : `${choice.label} +${cost.points}`);
  }
  costItems(view, reach);
  view.issues.push(...unitIssues(ru, taken, view.choices, view.category, words));
  return view;
}

// How many models take a command slot (1 unless counted).
export function slotCount(ru: RosterUnit, name: string): number {
  return ru.slotCounts?.[name] ?? 1;
}

// A counted slot can't have more models than the unit, or than its most.
function countIssues(ru: RosterUnit, choice: Choice): Issue[] {
  const n = slotCount(ru, choice.label);
  const most = choice.counted?.most ?? null;
  const out: Issue[] = [];
  if (n > ru.size) out.push({ severity: "illegal", message: `${n} ${choice.label}s in a unit of ${ru.size}`, units: [ru.id] });
  if (most !== null && n > most) out.push({ severity: "illegal", message: `${n} ${choice.label}s, at most ${most}`, units: [ru.id] });
  return out;
}

// The magic items picked: each costed, and each allowance kept to its budget and number of items.
function costItems(view: UnitView, reach: Item[]): void {
  const ru = view.rosterUnit;
  const spent = new Map<string, { allowance: Allowance; points: number; count: number }>();
  for (const pick of ru.picks) {
    const p = readItemPick(pick);
    if (!p) continue;
    const group = view.choices.find((g) => g.where === p.where && g.allowance?.name === p.allowance);
    const slotOff = p.where.startsWith("slot:") && !ru.slots.includes(p.where.slice(5));
    const item = reach.find((i): i is MagicItem => i.kind === "magic-item" && i.key === p.itemKey);
    if (!group || slotOff || !item) {
      view.issues.push({ severity: "warning", message: `“${item?.name ?? p.itemKey}” isn't offered any more (${p.allowance})`, units: [ru.id] });
      continue;
    }
    const points = item.cost?.points ?? 0;
    view.points += points;
    view.breakdown.push(`${item.name}${p.where.startsWith("slot:") ? ` (${p.where.slice(5)})` : ""} ${points}`);
    const key = `${p.where}|${p.allowance}`;
    const s = spent.get(key) ?? { allowance: group.allowance!, points: 0, count: 0 };
    spent.set(key, { ...s, points: s.points + points, count: s.count + 1 });
  }
  for (const [key, s] of spent) {
    const who = key.startsWith("slot:") ? ` (${key.split("|")[0].slice(5)})` : "";
    if (s.allowance.budget !== null && s.points > s.allowance.budget) view.issues.push({ severity: "illegal", message: `${view.taken?.name}${who}: ${s.points} pts of ${s.allowance.name}, up to ${s.allowance.budget}`, units: [ru.id], about: "items" });
    if (s.allowance.most !== null && s.count > s.allowance.most) view.issues.push({ severity: "illegal", message: `${view.taken?.name}${who}: ${s.count} ${s.allowance.name}, at most ${s.allowance.most}`, units: [ru.id], about: "items" });
  }
}

// Every magic item picked in the list, with who bears it.
function pickedItems(units: UnitView[], reach: Item[]): PickedItem[] {
  const out: PickedItem[] = [];
  for (const u of units)
    for (const pick of u.rosterUnit.picks) {
      const p = readItemPick(pick);
      const item = p && reach.find((i): i is MagicItem => i.kind === "magic-item" && i.key === p.itemKey);
      if (p && item) out.push({ unitId: u.rosterUnit.id, bearer: `${u.rosterUnit.id}|${p.where}`, item, namedBearer: !!u.taken?.troopType?.named });
    }
  return out;
}

// --- Choices a unit offers ----------------------------------------------------------------------

// Each group's title is its column's heading: the column's own name unless the game renames it
// (TOW: Slots -> Command, Equipment Options -> Options, Rules Options -> Special rules).
function choicesFor(taken: UnitAsTaken, slotKinds: Map<string, string>, heading: (column: string) => string): ChoiceGroup[] {
  const groups: ChoiceGroup[] = [];
  const command: Choice[] = [];
  for (const slot of taken.slots) {
    if (slot.type === "crew" || slot.type === "steed") continue; // comes with the unit
    const row = slot.fromUnitRows ? taken.slotRows.find((r) => r.slotCode === slot.code) : undefined;
    const name = row?.name ?? slotKinds.get(slot.code) ?? slot.code;
    const cost = row?.cost ?? slot.cost;
    const range = slot.count ?? row?.size; // "GS(0-;upgrade;+7)", or the row's Min/Max
    const counted = range && range.max !== 1 ? { most: range.max } : undefined;
    command.push({ pick: `command|${name}`, label: name, costText: costText(cost) + (counted ? " each" : ""), cost, counted });
  }
  if (command.length) groups.push({ where: "command", title: heading("Slots"), required: false, oneOf: false, choices: command });
  taken.options.forEach((g, i) => groups.push(groupChoices(g, "options", i === 0 ? heading("Equipment Options") : "")));
  taken.rulesOptions.forEach((g) => groups.push(groupChoices(g, "rules options", heading("Rules Options"))));
  for (const row of taken.slotRows) {
    for (const g of row.equipmentOptions?.groups ?? []) groups.push(groupChoices(g, `slot:${row.name}`, `${row.name}`));
  }
  return groups.filter((g) => g.choices.length > 0 || g.allowance);
}

function groupChoices(group: OptionGroup, where: string, title: string): ChoiceGroup {
  const choices: Choice[] = [];
  let allowance: Allowance | undefined;
  for (const option of group.options) {
    // An allowance to spend on items of some types (Magic Items up to 50 pts): items are picked for it.
    if (option.budget) {
      const most = option.count?.max ?? null;
      allowance = { name: option.name, budget: option.budget.max, most, text: `${option.name}: ${option.budget.max === null ? "any points" : `up to ${option.budget.max} pts`}${most === 1 ? ", one item" : most !== null ? `, up to ${most} items` : ""}` };
      continue;
    }
    const excludes = option.conditions?.filter((c) => /^excludes$/i.test(c.name)).flatMap((c) => (c.detail ?? "").split(/[|,]/).map((x) => x.trim()).filter(Boolean));
    const onlyIf = unitConditions(option);
    const onlyFor = bareConditions(option);
    choices.push({ pick: `${where}|${optionKey(option)}`, label: optionKey(option), costText: costText(option.cost), cost: option.cost, name: option.name, excludes: excludes?.length ? excludes : undefined, onlyIf: onlyIf.length ? onlyIf : undefined, onlyFor: onlyFor.length ? onlyFor : undefined, as: option.as });
  }
  return { where, title, required: group.required, oneOf: group.options.length > 1, choices, allowance };
}

// An option's conditions on its own unit (sweep G23): Only([filter]), a unit filter in square
// brackets, e.g. "Brayhorn(add;10;Only([General]))" for "General only". Without brackets, see
// bareConditions.
function unitConditions(option: OptionGroup["options"][number]): string[] {
  return (option.conditions ?? [])
    .filter((c) => /^only$/i.test(c.name) && /^\[.*\]$/.test((c.detail ?? "").trim()))
    .map((c) => c.detail!.trim().slice(1, -1));
}

// An option's bare Only(A|B) (sweep G26): a unit name, rule, troop type, role or label word, any one of
// which will do: "Only(Duke|Baron)", "Only(Mounted)" (src/lists/conditions.ts). Each Only must be met.
function bareConditions(option: OptionGroup["options"][number]): string[] {
  return (option.conditions ?? [])
    .filter((c) => /^only$/i.test(c.name) && bareNames(c.detail) !== null)
    .map((c) => c.detail!.trim());
}

function findChoice(groups: ChoiceGroup[], pick: string): Choice | null {
  for (const g of groups) {
    const choice = g.choices.find((c) => c.pick === pick);
    if (choice) return choice;
  }
  return null;
}

function costText(cost: Cost | undefined): string {
  if (!cost) return "";
  if (cost.points === 0) return "free";
  return `${cost.adds ? "+" : ""}${cost.points}${cost.per === "model" ? " per model" : ""}`;
}

// --- Issues on one unit -------------------------------------------------------------------------

function unitIssues(ru: RosterUnit, taken: UnitAsTaken, groups: ChoiceGroup[], category: string, words: GameWords): Issue[] {
  const issues: Issue[] = [];
  const at = (message: string): Issue => ({ severity: "illegal", message: `${taken.name}: ${message}`, units: [ru.id] });
  const { size } = taken;
  if (size?.min !== null && size?.min !== undefined && ru.size < size.min) issues.push(at(`at least ${size.min} models`));
  if (size?.max !== null && size?.max !== undefined && ru.size > size.max) issues.push(at(`at most ${size.max} models`));
  for (const g of groups) {
    if (g.where.startsWith("slot:") && !ru.slots.includes(g.where.slice(5))) continue; // only if that slot's taken
    const picked = g.choices.filter((c) => ru.picks.includes(c.pick) || ru.slots.includes(c.pick.split("|")[1]) && g.where === "command");
    if (g.required && picked.length === 0) issues.push(at(`choose one of ${g.choices.map((c) => c.label).join(", ")}`));
    if (g.oneOf && picked.length > 1) issues.push(at(`only one of ${g.choices.map((c) => c.label).join(", ")}`));
  }
  issues.push(...exclusionIssues(ru, groups).map(at));
  issues.push(...onlyIfIssues(ru, taken, groups, category, words.roles).map(at));
  issues.push(...onlyForIssues(ru, taken, groups, words).map(at));
  return issues;
}

// Options that exclude one another (Excludes(A|B) on an option: the book's "Or:" between groups of
// options). Taken together, an issue; while one is taken, the others are blocked with the reason
// (the limit mode decides whether a blocked choice is hidden, greyed or allowed).
function exclusionIssues(ru: RosterUnit, groups: ChoiceGroup[]): string[] {
  const all = groups.flatMap((g) => g.choices);
  const taken = all.filter((c) => ru.picks.includes(c.pick));
  const clash = (a: Choice, b: Choice) => !!(a.excludes?.some((n) => matchName(n) === matchName(b.name ?? "")) || b.excludes?.some((n) => matchName(n) === matchName(a.name ?? "")));
  const out: string[] = [];
  for (const c of all) {
    const against = taken.find((t) => t !== c && clash(c, t));
    if (!against) continue;
    if (taken.includes(c)) {
      if (taken.indexOf(c) < taken.indexOf(against)) out.push(`${c.label} can't be taken with ${against.label}`);
    } else c.blocked ??= `not with ${against.label}`;
  }
  return out;
}

// Options whose Only([filter]) this unit doesn't meet: taken, an issue; not taken, blocked with why.
function onlyIfIssues(ru: RosterUnit, taken: UnitAsTaken, groups: ChoiceGroup[], category: string, roles: string[]): string[] {
  const unit = filterable(taken, category, undefined, rolesHeld(ru, roles));
  const out: string[] = [];
  for (const c of groups.flatMap((g) => g.choices)) {
    const unmet = (c.onlyIf ?? []).find((f) => !passesFilter(unit, readFilter(f, roles)));
    if (!unmet) continue;
    if (ru.picks.includes(c.pick)) out.push(`${c.label} only if ${unmet}`);
    else c.blocked ??= `only if ${unmet}`;
  }
  return out;
}

// Options whose bare Only(A|B) this unit doesn't meet (sweep G26): taken, an issue; not taken, blocked.
// The unit's labels include the options taken, so Only(Mounted) is met once a ~Mount is picked.
function onlyForIssues(ru: RosterUnit, taken: UnitAsTaken, groups: ChoiceGroup[], words: GameWords): string[] {
  const all = groups.flatMap((g) => g.choices);
  const picked = all.filter((c) => ru.picks.includes(c.pick));
  const holder: Holder = { name: taken.name, rules: taken.rules.map((r) => r.name), troopType: taken.troopType?.type, roles: rolesHeld(ru, words.roles), labels: labelsCarried(taken.equipment, picked) };
  const out: string[] = [];
  for (const c of all) {
    const unmet = (c.onlyFor ?? []).find((only) => !meetsOneOf(bareNames(only)!, holder, words.labels));
    if (!unmet) continue;
    const why = `only ${unmet.split(/[|,]/).map((n) => n.trim()).join(" or ")}`;
    if (picked.includes(c)) out.push(`${c.label} ${why}`);
    else c.blocked ??= why;
  }
  return out;
}

// The game's words a unit's checks read: its label words (Mounted) and its roles (General).
type GameWords = { labels: LabelWords; roles: string[] };

// --- Contingents ---------------------------------------------------------------------------------

// A contingent as its roster sees it, with the ally row it was taken through.
function viewContingent(c: Roster, items: Item[]): ContingentView {
  const ally = items.find((i): i is Ally => i.kind === "ally" && i.key === c.contingentOf?.ally);
  return { roster: c, view: viewRoster(c, items), ally, category: ally?.category ?? "", attitude: ally?.attitude };
}

function contingentPoints(contingents: ContingentView[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of contingents) out[c.category] = (out[c.category] ?? 0) + c.view.total;
  return out;
}

// Limits counting a contingent kind by name: "allied contingent~0-1~army" (a single allied contingent).
function contingentCountIssues(rules: CompositionRule[], contingents: ContingentView[], game: Game | undefined, allowed: Allowed): Issue[] {
  const out: Issue[] = [];
  for (const rule of rules)
    for (const limit of rule.limits.limits) {
      const kind = kindNamed(game, limit.counts);
      if (!kind) continue;
      const n = contingents.filter((c) => matchName(c.roster.contingentOf?.kind ?? "") === matchName(kind.name)).length;
      const { min, max } = allowed(limit);
      if (max !== null && n > max) out.push({ severity: "illegal", message: `${rule.name}: ${n} ${kind.name}s, at most ${max}`, units: [] });
      if (min !== null && n < min) out.push({ severity: "illegal", message: `${rule.name}: ${n} ${kind.name}s, needs ${min}`, units: [] });
    }
  return out;
}

// --- Composition --------------------------------------------------------------------------------

// The army list's own rules, and every composition rule in a package switched on (the context's
// composition sets, the book-wide rules).
function compositionRules(armyList: ArmyList | undefined, reach: Item[]): CompositionRule[] {
  const own = new Set(armyList?.composition ?? []);
  const all = reach.filter((i): i is CompositionRule => i.kind === "composition-rule");
  const listsElsewhere = reach.filter((i): i is ArmyList => i.kind === "army-list" && i.key !== armyList?.key).flatMap((l) => l.composition);
  // Another army list's own rules don't apply to this one.
  const applying = all.filter((r) => own.has(r.key) || !listsElsewhere.includes(r.key));
  // A category's points limit written in the army list itself (an Army of Infamy's "Special up to
  // 33%") replaces the composition set's for that category: the nearest declaration wins
  // (spec/foundations/order.md). Other limits all apply, the tightest winning.
  const ownCategories = new Set(applying.filter((r) => own.has(r.key) && r.category && hasPointsLimit(r)).map((r) => r.category));
  return applying.filter((r) => own.has(r.key) || !(r.category && ownCategories.has(r.category) && hasPointsLimit(r)));
}

function hasPointsLimit(rule: CompositionRule): boolean {
  return rule.limits.limits.some((l) => l.counts === "points");
}

// `extra`: points from the contingents held, by the category they count towards.
function categoryTotals(units: UnitView[], rules: CompositionRule[], target: number, issues: Issue[], extra: Record<string, number> = {}): CategoryView[] {
  const views: CategoryView[] = [];
  for (const rule of rules) {
    if (!rule.category) continue;
    for (const limit of rule.limits.limits.filter((l) => l.counts === "points")) {
      const inCategory = units.filter((u) => u.category === rule.category);
      const points = inCategory.reduce((n, u) => n + u.points, 0) + (extra[rule.category] ?? 0);
      const { min, max } = bounds(limit, target);
      const ok = (min === null || points >= min) && (max === null || points <= max);
      const limitText = limit.percent ? percentText(limit) : `${min ?? 0}–${max ?? "any"}`;
      views.push({ category: rule.category, points, limit: limitText + (min !== null || max !== null ? ` (${[min !== null ? `at least ${min}` : "", max !== null ? `up to ${max}` : ""].filter(Boolean).join(", ")})` : ""), ok });
      // A category short or over is the list's issue, not any one unit's.
      if (!ok) issues.push({ severity: "illegal", message: `${rule.category}: ${points} pts, ${limitText}`, units: [] });
    }
  }
  return views;
}

function percentText(limit: Limit): string {
  const { min, max } = limit.amount;
  if (min !== null && max !== null) return `${min}–${max}%`;
  return min !== null ? `at least ${min}%` : `up to ${max}%`;
}

// Points bounds for a limit at this target: a minimum rounds up, a maximum rounds down.
function bounds(limit: Limit, target: number): { min: number | null; max: number | null } {
  const scale = (n: number | null, round: (x: number) => number) => (n === null ? null : limit.percent ? round((n * target) / 100) : n);
  return { min: scale(limit.amount.min, Math.ceil), max: scale(limit.amount.max, Math.floor) };
}

// How many a limit allows at this target. A "per 1,000 points" limit reads the game's setting of
// that name, from the most specific place that sets it (src/settings/settings.ts); with no setting,
// full thousands.
// `setting`: the setting that scaled it, when it isn't the game's default ("Per 1,000 points:
// full(target / 100), set in this set-up"), so a card can say where a surprising number comes from.
type Allowed = (limit: Limit) => { min: number | null; max: number | null; setting?: string };

// `units`: the roster's units, for a limit per other units taken ("~each unit(A,B)").
function allowedBy(game: Game | undefined, items: Item[], context: Context | undefined, roster: Roster, issues: Issue[], units: UnitView[] = [], roles: string[] = []): Allowed {
  return (limit) => {
    const per = perUnitsTaken(limit.basis, units, roles);
    if (per) return { min: limit.amount.min === null ? null : limit.amount.min * per.count, max: limit.amount.max === null ? null : limit.amount.max * per.count, setting: per.text };
    const name = settingForLimit(limit.perPoints, limit.basis);
    if (!name) return limit.amount;
    const found = settingValue(name, game, items, context, roster);
    const value = found?.value ?? (limit.perPoints ? `full(target / ${limit.perPoints})` : null);
    if (!value) {
      issues.push({ severity: "warning", message: `no setting called “${name}”: the limit is read as written`, units: [] });
      return limit.amount;
    }
    const scaled = applyScaling(value, roster.target, limit.amount);
    if ("error" in scaled) {
      issues.push({ severity: "warning", message: `${name} (${found?.from}): ${scaled.error}`, units: [] });
      return limit.amount;
    }
    const setting = found && found.from !== "the game's default" ? `${name}: ${found.value}, set in ${found.from}` : undefined;
    return { ...scaled, setting };
  };
}

// A limit per other units taken (sweep F3): "0-1 Knights Errant per unit of Knights of the Realm",
// "0-1 Hammerers per King or Thane", "one Grail Reliquae per character or unit with the Grail Vow".
// Written as the limit's per: "each unit(A,B)" (by name) or "each unit[filter]" (the units filter:
// Rule(The Grail Vow), Character …). The limit's range is multiplied by how many such units are taken.
export function perUnitsTaken(basis: string | undefined, units: UnitView[], roles: string[] = []): { count: number; text: string } | null {
  const m = /^each\s+units?\s*(?:\(([^)]*)\))?\s*(?:\[(.*)\])?\s*$/i.exec(basis ?? "");
  if (!m) return null;
  const names = m[1]?.split(/[,|]/).map((n) => matchName(n.trim())).filter(Boolean);
  const filter = readFilter(m[2], roles);
  const count = units.filter((u) => {
    if (!u.taken) return false;
    if (names?.length && !names.includes(matchName(u.taken.name))) return false;
    return passesFilter(filterable(u.taken, u.category, undefined, u.roles), filter);
  }).length;
  const what = names?.length ? m[1].split(/[,|]/).map((n) => n.trim()).join(" or ") : m[2] ?? "unit";
  return { count, text: `per ${what} taken (${count})` };
}

// Every entry of the army list as it can be taken, with its category: what a limit's filter is
// checked against when no unit of that entry is in the list yet.
// An army list entry as offered: its unit's own limits, and the entry's (counted within its category).
type Entry = Filterable & { key: string; id: string; limits: Limit[]; entryLimits: Limit[] };

// An entry's id: its unit and category ("tow.unit.rangers|Core").
export function entryId(unit: string, category: string): string {
  return `${unit}|${category}`;
}

function entryUnits(armyList: ArmyList | undefined, reach: Item[], patches: Patch[]): Entry[] {
  const out: Entry[] = [];
  for (const e of armyList?.entries ?? []) {
    const unit = reach.find((i): i is Unit => i.kind === "unit" && i.key === e.unit);
    if (!unit) continue;
    const taken = unitAsTaken(unit, reach, patches);
    out.push({ ...filterable(taken, e.category), key: unit.key, id: entryId(unit.key, e.category), limits: taken.limits, entryLimits: e.limits?.limits ?? [] });
  }
  return out;
}

// Entries whose limit is already reached, so another can't be added (owner, 23 Nov: "the second
// shouldn't even be an option"): the entry's own "unit~0-1~…", or an army rule naming it, unit(A,B).
function fullEntries(rules: CompositionRule[], units: UnitView[], entries: Entry[], allowed: Allowed, target: number): Record<string, string> {
  const full: Record<string, string> = {};
  const mark = (keys: string[], what: string, n: number, limit: Limit) => {
    const range = allowed(limit);
    if (range.max === null || n < range.max) return;
    for (const key of keys) full[key] ??= `${what}: ${n} taken, ${allowedText(range.max, limit, target)}`;
  };
  const ofUnit = (key: string) => entries.filter((x) => x.key === key).map((x) => x.id);
  for (const e of entries) {
    // The unit's own limit counts it in every category; an entry's own, only units taken through it.
    for (const limit of e.limits.filter((l) => l.counts === "unit"))
      mark(ofUnit(e.key), e.name, units.filter((u) => u.rosterUnit.unit === e.key).length, limit);
    for (const limit of e.entryLimits.filter((l) => l.counts === "unit"))
      mark([e.id], `${e.name} as ${e.category}`, units.filter((u) => u.rosterUnit.unit === e.key && u.category === e.category).length, limit);
  }
  for (const rule of rules)
    for (const limit of rule.limits.limits.filter((l) => l.counts === "unit" && l.of)) {
      const named = (name: string) => limit.of!.some((n) => matchName(n) === matchName(name));
      const n = units.filter((u) => u.taken && named(u.taken.name)).length;
      mark(entries.filter((e) => named(e.name)).map((e) => e.id), rule.name, n, limit);
    }
  return full;
}

// `limited`: entry keys that already have a limit (their own, or an army rule naming them).
function filterable(taken: UnitAsTaken, category: string, limited?: Set<string>, roles?: string[]): Filterable {
  const rules = [...taken.rules.map((r) => r.name), ...taken.rules.filter((r) => r.detail).map((r) => `${r.name}(${r.detail})`)];
  return { name: taken.name, character: taken.character, troopType: taken.troopType?.type, category, rules, named: taken.troopType?.named, limited: limited?.has(taken.unit.key), roles };
}

// The entries that already have a limit: their own "unit~…", or an army rule naming them "unit(A,B)~…".
function limitedEntries(entries: Entry[], rules: CompositionRule[]): Set<string> {
  const named = (name: string) => rules.some((r) => r.limits.limits.some((l) => l.counts === "unit" && l.of?.some((n) => matchName(n) === matchName(name))));
  return new Set(entries.filter((e) => e.limits.some((l) => l.counts === "unit") || e.entryLimits.length > 0 || named(e.name)).map((e) => e.key));
}

function checkArmyLimit(ruleName: string, limit: Limit, units: UnitView[], entries: Entry[], allowed: Allowed, target: number, issues: Issue[], roles: string[], limited?: Set<string>): void {
  if (limit.counts === "points") return; // category percentages: done above
  if (matchName(limit.counts) === "each unit" || matchName(limit.counts) === "unit points") return checkEachUnit(ruleName, limit, units, allowed, target, issues, roles, limited);
  const slotTakers = unitsWithSlot(units, limit.counts);
  if (slotTakers.length) return report(ruleName, slotTakers, allowed(limit), limit, target, issues);
  const role = roleNamed(limit.counts, roles); // a role's holders: "General[Character]~1~army"
  const countsUnits = limit.counts === "unit" || limit.counts === "units" || role !== null;
  if (!countsUnits) return; // magic items and the like: checked elsewhere
  const filter = readFilter(limit.where, roles);
  for (const problem of filter.problems) issues.push({ severity: "warning", message: `${ruleName}: ${problem}`, units: [] });
  const passes = (f: Filterable) => passesFilter(f, filter) && (!limit.of || limit.of.some((n) => matchName(n) === matchName(f.name)));
  const asFilterable = (u: UnitView) => (u.taken ? filterable(u.taken, u.category, undefined, u.roles) : null);
  let counted: UnitView[];
  if (limit.counts === "unit" && !limit.of) return; // "unit" names its entries: unit(A,B)
  if (limit.counts === "unit" || limit.counts === "units") counted = units.filter((u) => asFilterable(u) && passes(asFilterable(u)!));
  else if (role) counted = holders(units, role);
  else return;
  // The categories it's about: those holding entries it could count.
  const categories = [...new Set(entries.filter(passes).map((e) => e.category))];
  if (role)
    for (const u of counted) {
      const f = asFilterable(u);
      if (f && !passesFilter(f, filter)) issues.push({ severity: "illegal", message: `${u.taken?.name}: the ${role} must be ${limit.where}`, units: [u.rosterUnit.id] });
    }
  report(ruleName, counted, allowed(limit), limit, target, issues, categories);
}

// Composition sets' limits on each entry or each unit (sweep F6; Matched Play Guide):
//   each unit[filter]~0-4~army              no more than 4 units of any one entry passing the filter
//                                           (Combined Arms: "each unit[Category(Core); not Limited]")
//   unit points[filter]~-25%~roster target  no single unit passing the filter over 25% of the points
//                                           (Grand Melee: "unit points[not Named]")
function checkEachUnit(ruleName: string, limit: Limit, units: UnitView[], allowed: Allowed, target: number, issues: Issue[], roles: string[], limited?: Set<string>): void {
  const filter = readFilter(limit.where, roles);
  for (const problem of filter.problems) issues.push({ severity: "warning", message: `${ruleName}: ${problem}`, units: [] });
  const counted = units.filter((u) => u.taken && passesFilter(filterable(u.taken, u.category, limited, u.roles), filter));
  if (matchName(limit.counts) === "unit points") {
    const { max } = limit.percent ? { max: limit.amount.max === null ? null : Math.floor((limit.amount.max * target) / 100) } : allowed(limit);
    if (max === null) return;
    for (const u of counted.filter((x) => x.points > max))
      issues.push({ severity: "illegal", message: `${ruleName}: ${u.taken?.name} is ${u.points} pts, at most ${max}`, units: [u.rosterUnit.id] });
    return;
  }
  const byEntry = new Map<string, UnitView[]>();
  for (const u of counted) byEntry.set(u.rosterUnit.unit, [...(byEntry.get(u.rosterUnit.unit) ?? []), u]);
  for (const group of byEntry.values()) report(`${ruleName}: ${group[0].taken?.name}`, group, allowed(limit), limit, target, issues);
}

// Units that took a command slot of this code (a Grail Reliquae, GR), counted by an army rule.
function unitsWithSlot(units: UnitView[], code: string): UnitView[] {
  return units.filter((u) => u.taken?.slotRows.some((r) => matchName(r.slotCode ?? "") === matchName(code) && r.name && u.rosterUnit.slots.includes(r.name)));
}

// A unit's own limits: "unit~0-1~1000 roster target" (this entry), "rules options~0-1~…" (this entry
// taking any special-rule option). An army rule about the same units is checked as well; the
// tighter one shows.
function checkEntryLimits(units: UnitView[], allowed: Allowed, target: number, issues: Issue[], mode: LimitMode): void {
  const byEntry = new Map<string, UnitView[]>();
  for (const u of units) if (u.taken) byEntry.set(u.taken.unit.key, [...(byEntry.get(u.taken.unit.key) ?? []), u]);
  for (const entry of byEntry.values()) {
    const taken = entry[0].taken!;
    for (const limit of taken.limits) {
      let counted: UnitView[] = [];
      if (limit.counts === "unit") counted = entry;
      else if (limit.counts === "rules options") counted = entry.filter((u) => u.rosterUnit.picks.some((p) => p.startsWith("rules options|")));
      else if (limit.of) counted = entry.filter((u) => hasSlotItem(u, limit.counts, limit.of!)); // SB(Magic Standard): units whose SB took one
      else continue;
      const range = allowed(limit);
      const what = limit.counts === "rules options" ? `${taken.name} with a special rule option` : taken.name;
      report(what, counted, range, limit, target, issues);
      // Full: the other units of this entry aren't offered its special-rule options any more.
      if (limit.counts === "rules options" && range.max !== null && counted.length >= range.max)
        for (const u of entry.filter((x) => !counted.includes(x))) {
          const groups = u.choices.filter((c) => c.where === "rules options");
          if (groups.length === 0) continue;
          const labels = groups.flatMap((g) => g.choices.map((c) => c.label)).join(", ");
          const why = `${counted.length ? "already taken by another unit" : "none allowed"}, ${allowedText(range.max, limit, target)}`;
          // The limit mode: hide the choices, grey them out, or leave them with a warning.
          if (mode === "hide") {
            groups[0].full = `${labels}: ${why}`;
            for (const g of groups) g.choices = [];
          } else if (mode === "grey") {
            groups[0].full = `${labels}: ${why}`;
            for (const g of groups) for (const c of g.choices) c.blocked = why;
          } else groups[0].full = `⚠ ${labels}: ${why} (allowed here, but the list will show an issue)`;
        }
    }
  }
}

// Units accompanying another (sweep G12: detachments), as the game's "attachments" say. A unit with an
// attachment's rule may be attached to a unit with its parent rule; attached, it's checked for its
// size (least, and most as a share of the parent's), command models, and how many per parent.
export function attachmentIssues(game: Game | undefined, units: UnitView[]): Issue[] {
  const out: Issue[] = [];
  const has = (u: UnitView, rule: string) => !!u.taken?.rules.some((r) => matchName(r.name) === matchName(rule));
  for (const a of game?.attachments ?? []) {
    const perParent = new Map<string, UnitView[]>();
    for (const u of units.filter((x) => x.rosterUnit.attachedTo)) {
      const parent = units.find((p) => p.rosterUnit.id === u.rosterUnit.attachedTo);
      if (!has(u, a.rule)) continue;
      const name = u.taken?.name ?? "";
      const at = (message: string) => out.push({ severity: "illegal", message: `${name} (${a.name}): ${message}`, units: [u.rosterUnit.id] });
      if (!parent) { at("the unit it accompanies isn't in the list"); continue; }
      if (!has(parent, a.parentRule)) at(`${parent.taken?.name} doesn't have ${a.parentRule}`);
      if (a.leastSize !== undefined && u.rosterUnit.size < a.leastSize) at(`at least ${a.leastSize} models`);
      if (a.mostShareOfParent !== undefined) {
        const most = Math.floor(parent.rosterUnit.size * a.mostShareOfParent + 1e-9);
        if (u.rosterUnit.size > most) at(`at most ${most} models (${a.mostShareOfParent * 100}% of ${parent.taken?.name}'s ${parent.rosterUnit.size})`);
      }
      if (a.command === false && u.rosterUnit.slots.length > 0) at(`no command models (${u.rosterUnit.slots.join(", ")})`);
      perParent.set(parent.rosterUnit.id, [...(perParent.get(parent.rosterUnit.id) ?? []), u]);
    }
    for (const [parentId, attached] of perParent)
      if (a.mostPerParent !== undefined && attached.length > a.mostPerParent) {
        const parent = units.find((p) => p.rosterUnit.id === parentId);
        out.push({ severity: "illegal", message: `${parent?.taken?.name}: ${attached.length} ${a.name.toLowerCase()}s, at most ${a.mostPerParent}`, units: [parentId, ...attached.map((u) => u.rosterUnit.id)] });
      }
  }
  return out;
}

// The units a unit could accompany, for each of the game's attachments it qualifies for.
export function attachmentChoices(game: Game | undefined, view: RosterView, unitId: string): { name: string; parents: UnitView[] }[] {
  const u = view.units.find((x) => x.rosterUnit.id === unitId);
  const has = (x: UnitView, rule: string) => !!x.taken?.rules.some((r) => matchName(r.name) === matchName(rule));
  if (!u) return [];
  return (game?.attachments ?? []).filter((a) => has(u, a.rule)).map((a) => ({ name: a.name, parents: view.units.filter((p) => p !== u && has(p, a.parentRule)) }));
}

// An entry's condition on the army (sweep G1): Only(...) in the Entry row's Rules, read with the units
// filter. "General[Unit(King)]": the unit holding that role (any of the game's roles) passes the filter
// ("if your General is a King"); "units[Rule(The Grail Vow)]": the army has at least one such unit.
// Entries whose condition isn't met: entry id -> why.
function entryConditions(armyList: ArmyList | undefined, units: UnitView[], roles: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of armyList?.entries ?? [])
    for (const only of (e.rules ?? []).filter((t) => /^only$/i.test(t.name) && t.detail)) {
      const m = /^([^[]+?)\s*\[(.*)\]\s*$/.exec(only.detail!.trim());
      if (!m) continue;
      const role = roleNamed(m[1], roles);
      if (!role && !/^units?$/i.test(m[1])) continue;
      const filter = readFilter(m[2], roles);
      const pool = role ? holders(units, role) : units;
      const met = pool.some((u) => u.taken && passesFilter(filterable(u.taken, u.category, undefined, u.roles), filter));
      if (!met) out[entryId(e.unit, e.category)] = `only if ${role ? `the ${role} is` : "the army has"} ${m[2]}`;
    }
  return out;
}

// An entry's own limits ("0-1 unit of Rangers may be taken as a Core choice"): only the units taken
// through that entry count.
function checkEntriesOwnLimits(units: UnitView[], entries: Entry[], allowed: Allowed, target: number, issues: Issue[]): void {
  for (const e of entries)
    for (const limit of e.entryLimits.filter((l) => l.counts === "unit")) {
      const counted = units.filter((u) => u.rosterUnit.unit === e.key && u.category === e.category);
      report(`${e.name} as ${e.category}`, counted, allowed(limit), limit, target, issues);
    }
}

// Has this unit's command row with this code (SB) taken an item through one of these allowances?
function hasSlotItem(u: UnitView, code: string, allowances: string[]): boolean {
  const rowName = u.taken?.slotRows.find((r) => matchName(r.slotCode ?? "") === matchName(code))?.name;
  return !!rowName && u.rosterUnit.picks.some((pick) => {
    const p = readItemPick(pick);
    return !!p && p.where === `slot:${rowName}` && allowances.some((a) => matchName(a) === matchName(p.allowance));
  });
}

function report(what: string, counted: UnitView[], range: { min: number | null; max: number | null }, limit: Limit, target: number, issues: Issue[], categories: string[] = []): void {
  const n = counted.length;
  if (range.max !== null && n > range.max) issues.push({ severity: "illegal", message: `${what}: ${n} taken, ${allowedText(range.max, limit, target)}`, units: counted.map((u) => u.rosterUnit.id), categories });
  if (range.min !== null && n < range.min) issues.push({ severity: "illegal", message: `${what}: ${n} taken, needs ${range.min}`, units: [], categories });
}

// Each unit's limits in words, for its card (owner, 23 Nov: "limits and such like in the units"):
// its entry's own, and army rules that name it.
function describeLimits(units: UnitView[], rules: CompositionRule[], allowed: Allowed, target: number): void {
  for (const u of units) {
    if (!u.taken) continue;
    const sameEntry = units.filter((x) => x.taken?.unit.key === u.taken!.unit.key);
    const line = (label: string, limit: Limit, n: number | null) => {
      const { max, setting } = allowed(limit);
      const now = n === null ? "not checked yet" : `${n} taken${max !== null ? `, ${allowedText(max, limit, target)}` : ""}`;
      u.limits.push(`${label}: ${amountText(limit)} · ${now}${setting ? ` (${setting})` : ""}`);
    };
    for (const limit of u.taken.limits) {
      if (limit.counts === "unit") line("This entry", limit, sameEntry.length);
      else if (limit.counts === "rules options") line("Units with a special rule option", limit, sameEntry.filter((x) => x.rosterUnit.picks.some((p) => p.startsWith("rules options|"))).length);
      else if (limit.of) line(`${limit.counts} (${limit.of.join(", ")})`, limit, sameEntry.filter((x) => hasSlotItem(x, limit.counts, limit.of!)).length);
      else line(limit.counts, limit, null);
    }
    for (const rule of rules)
      for (const limit of rule.limits.limits.filter((l) => l.counts === "unit" && l.of?.some((n) => matchName(n) === matchName(u.taken!.name)))) {
        const named = (name: string) => limit.of!.some((n) => matchName(n) === matchName(name));
        line(`${rule.name} (${limit.of!.join(", ")})`, limit, units.filter((x) => x.taken && named(x.taken.name)).length);
      }
  }
}

// "0–1 per 1,000 pts", "3", "at least 3".
function amountText(limit: Limit): string {
  const { min, max } = limit.amount;
  const amount = min !== null && max !== null ? (min === max ? `${min}` : `${min}–${max}`) : min !== null ? `at least ${min}` : `up to ${max}`;
  const each = /^each\s+(.*)$/i.exec(limit.basis ?? "")?.[1];
  if (each) return `${amount} per ${each.replace(/^units?\s*/i, "").replace(/[()]/g, "").replace(/,/g, " or ") || "unit"} taken`;
  return amount + (limit.perPoints ? ` per ${limit.perPoints.toLocaleString("en-GB")} pts` : "");
}

// "at most 1 at 1,000 pts (0–1 per 1,000 pts)"; "at most 3".
function allowedText(max: number, limit: Limit, target: number): string {
  if (/^each\s/i.test(limit.basis ?? "")) return `at most ${max} (${amountText(limit)})`;
  if (!limit.perPoints) return `at most ${max}`;
  return `at most ${max} at ${target.toLocaleString("en-GB")} pts (${amountText(limit)})`;
}

function dedupe(issues: Issue[]): Issue[] {
  const seen = new Set<string>();
  return issues.filter((i) => (seen.has(i.message) ? false : (seen.add(i.message), true)));
}

// --- Changing a roster ----------------------------------------------------------------------------

export function newRoster(name: string, context: Context, armyList: ArmyList, target: number, items: Item[]): Roster {
  const taken = new Set(items.map((i) => i.key));
  const base = `roster.${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "list"}`;
  let key = base;
  for (let n = 2; taken.has(key); n++) key = `${base}-${n}`;
  return { key, kind: "roster", name, context: context.key, armyList: armyList.key, target, units: [] };
}

// Adds a unit at its smallest size, with any required choice that has only one option taken.
// `category`: the army list entry it's taken through, where its unit is an entry more than once.
export function addUnit(roster: Roster, unit: Unit, items: Item[], category?: string): Roster {
  const context = items.find((i): i is Context => i.kind === "context" && i.key === roster.context);
  const taken = unitAsTaken(unit, items, context ? patchesInPlay(context, items).applied : []);
  const size = taken.size?.min ?? 1;
  let n = roster.units.length + 1;
  while (roster.units.some((u) => u.id === `u${n}`)) n++;
  const added: RosterUnit = { id: `u${n}`, unit: unit.key, size, picks: [], slots: [] };
  if (category) added.category = category;
  return { ...roster, units: [...roster.units, added] };
}

export function updateUnit(roster: Roster, id: string, change: Partial<RosterUnit>): Roster {
  return { ...roster, units: roster.units.map((u) => (u.id === id ? { ...u, ...change } : u)) };
}

// Ticks a role on a unit, or takes it off.
export function toggleRole(roster: Roster, id: string, role: string): Roster {
  const ru = roster.units.find((u) => u.id === id);
  const held = ru?.roles ?? [];
  const roles = held.includes(role) ? held.filter((r) => r !== role) : [...held, role];
  return updateUnit(roster, id, { roles: roles.length ? roles : undefined });
}

export function removeUnit(roster: Roster, id: string): Roster {
  return { ...roster, units: roster.units.filter((u) => u.id !== id) };
}

// Ticks or unticks a choice; in a one-of group, ticking one unticks the others.
export function toggleChoice(roster: Roster, id: string, group: ChoiceGroup, choice: Choice): Roster {
  const ru = roster.units.find((u) => u.id === id);
  if (!ru) return roster;
  if (group.where === "command") {
    const name = choice.pick.split("|")[1];
    const off = ru.slots.includes(name);
    const slots = off ? ru.slots.filter((s) => s !== name) : [...ru.slots, name];
    // Taking a command model off takes its magic items off too.
    const picks = off ? ru.picks.filter((p) => !p.startsWith(`item:slot:${name}|`)) : ru.picks;
    return updateUnit(roster, id, { slots, picks });
  }
  const on = ru.picks.includes(choice.pick);
  let picks = ru.picks.filter((p) => p !== choice.pick);
  if (!on) {
    if (group.oneOf) picks = picks.filter((p) => !group.choices.some((c) => c.pick === p));
    picks.push(choice.pick);
  }
  return updateUnit(roster, id, { picks });
}

// Sets how many models take a counted command slot: 0 takes it off (with its items).
export function setSlotCount(roster: Roster, id: string, name: string, n: number): Roster {
  const ru = roster.units.find((u) => u.id === id);
  if (!ru) return roster;
  const counts = { ...(ru.slotCounts ?? {}) };
  delete counts[name];
  if (n <= 0) {
    const picks = ru.picks.filter((p) => !p.startsWith(`item:slot:${name}|`));
    return updateUnit(roster, id, { slots: ru.slots.filter((s) => s !== name), picks, slotCounts: Object.keys(counts).length ? counts : undefined });
  }
  if (n > 1) counts[name] = n;
  const slots = ru.slots.includes(name) ? ru.slots : [...ru.slots, name];
  return updateUnit(roster, id, { slots, slotCounts: Object.keys(counts).length ? counts : undefined });
}

// --- Picking magic items --------------------------------------------------------------------------

// why: not offered, and the reason. count: how many times taken (an item that repeats can be taken
// again: again says why not, or is absent when it can).
export type ItemChoice = { item: MagicItem; picked: boolean; why?: string; count?: number; again?: string };

// The items an allowance offers this unit, each with whether it's picked and, if it can't be added,
// why: it isn't for this bearer, it's over the budget, or a magic-item rule would be broken.
export function itemChoices(roster: Roster, items: Item[], unitId: string, where: string, allowanceName: string): ItemChoice[] {
  const view = viewRoster(roster, items);
  const u = view.units.find((x) => x.rosterUnit.id === unitId);
  const group = u?.choices.find((g) => g.where === where && g.allowance?.name === allowanceName);
  const context = items.find((i): i is Context => i.kind === "context" && i.key === roster.context);
  if (!u?.taken || !group?.allowance || !context) return [];
  const reach = inReach(context, items);
  const mine = u.rosterUnit.picks.filter((p) => p.startsWith(`item:${where}|${allowanceName}|`));
  const spent = mine.reduce((n, p) => n + ((reach.find((i) => i.key === readItemPick(p)!.itemKey) as MagicItem | undefined)?.cost?.points ?? 0), 0);
  const row = where.startsWith("slot:") ? u.taken.slotRows.find((r) => r.name === where.slice(5)) : undefined;
  const picked = u.choices.flatMap((g) => g.choices).filter((c) => u.rosterUnit.picks.includes(c.pick));
  const bearer: Holder = { name: row?.name ?? u.taken.name, rules: u.taken.rules.map((r) => r.name), troopType: u.taken.troopType?.type, labels: labelsCarried(u.taken.equipment, picked) };
  const game = items.find((i): i is Game => i.kind === "game" && i.shortName === context.game);
  const before = new Set(view.issues.filter((i) => i.about === "items").map((i) => i.message));
  // Why this item can't be added (once more): not for the bearer, over the budget, too many, or a rule.
  const whyNot = (item: MagicItem, pick: string): string | undefined => {
    const notFor = notForBearer(item, bearer, game?.labelWords);
    if (notFor) return notFor;
    const cost = item.cost?.points ?? 0;
    const { budget, most } = group.allowance!;
    if (budget !== null && spent + cost > budget) return `${spent + cost} pts would be over ${budget}`;
    if (most !== null && mine.length >= most) return most === 1 ? "one item only: take the other off first" : `at most ${most} items`;
    const tried = withPick(roster, unitId, pick);
    const broken = viewRoster(tried, items.map((i) => (i.key === roster.key ? tried : i))).issues.find((i) => i.about === "items" && !before.has(i.message));
    return broken?.message;
  };
  return itemsForAllowance(allowanceName, reach).map((item) => {
    const pick = itemPick(where, allowanceName, item.key);
    const count = mine.filter((p) => p === pick).length;
    // An item that repeats (runes marked *) or is extremely common ("no limit to how many duplicates a
    // character can carry", rulebook p. 337) may be taken again by the same bearer.
    const repeats = item.repeats || item.extremelyCommon;
    if (count > 0) return repeats ? { item, picked: true, count, again: whyNot(item, pick) } : { item, picked: true, count };
    const why = whyNot(item, pick);
    return why ? { item, picked: false, why } : { item, picked: false };
  });
}

function withPick(roster: Roster, unitId: string, pick: string): Roster {
  return { ...roster, units: roster.units.map((u) => (u.id === unitId ? { ...u, picks: [...u.picks, pick] } : u)) };
}

// Takes an item that repeats once more (a second Rune of Might on the same weapon).
export function addItemAgain(roster: Roster, unitId: string, where: string, allowanceName: string, itemKey: string): Roster {
  const ru = roster.units.find((u) => u.id === unitId);
  return ru ? updateUnit(roster, unitId, { picks: [...ru.picks, itemPick(where, allowanceName, itemKey)] }) : roster;
}

// Takes one of an item off (the last one taken off takes it off altogether).
export function takeOneOff(roster: Roster, unitId: string, where: string, allowanceName: string, itemKey: string): Roster {
  const pick = itemPick(where, allowanceName, itemKey);
  const ru = roster.units.find((u) => u.id === unitId);
  if (!ru) return roster;
  const at = ru.picks.lastIndexOf(pick);
  return at < 0 ? roster : updateUnit(roster, unitId, { picks: ru.picks.filter((_, i) => i !== at) });
}

// Takes an item, or takes it off (every copy of it).
export function toggleItem(roster: Roster, unitId: string, where: string, allowanceName: string, itemKey: string): Roster {
  const pick = itemPick(where, allowanceName, itemKey);
  const ru = roster.units.find((u) => u.id === unitId);
  if (!ru) return roster;
  return updateUnit(roster, unitId, { picks: ru.picks.includes(pick) ? ru.picks.filter((p) => p !== pick) : [...ru.picks, pick] });
}
