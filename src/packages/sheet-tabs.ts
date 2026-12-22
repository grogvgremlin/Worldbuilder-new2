// Each sheet tab, both ways: rows as typed -> stored items, and stored items -> rows.
// Tabs and columns are the owner's sheet format (format/schemae.csv in the data repo); one CSV per tab.
// Data structure: rebuild/data-structure.md §4.
//
// Reading only reads cells: names are matched to items afterwards (resolve.ts).

import type { AliasList, Ally, ArmyList, CompositionRule, Equipment, Lore, MagicItem, RaceProfile, Spell, WeaponProfile, SettingValue, SlotKind, Source, SpecialRule, Stats, TroopType, Unit, UnitRow } from "../items/items";
import { itemKey } from "../items/keys";
import type { Row } from "../sheets/csv";
import { readOptions, writeOptions } from "../notation/options";
import { readLimits, readSlots, writeLimits, writeSlots } from "../notation/slots-and-limits";
import { readTerms, writeTerms } from "../notation/terms";
import * as v from "../notation/values";
import type { RaceDimension } from "../items/items";
import { DEFAULT_DIMENSIONS, profileKey, profileName } from "../items/race-dimensions";

// Where a problem was found, and what it was.
export type Problem = { where: string; message: string };

// What every reader needs to know.
export type TabContext = {
  game: string; // tow
  packageKey: string; // tow.the-empire
  packageName: string; // The Empire of Man
  file: string; // forces-of-fantasy/the-empire/units.csv (for problems)
  problems: Problem[];
  dimensions?: RaceDimension[]; // the game's race dimensions (absent: Race, Tree, Rank)
  stats?: string[]; // the game's stat columns (game.yaml statlines.model; absent: M … Ld) (sweep G13)
};

// The race dimensions' values as written in a row: { Race: Human, Rank: Veteran } (blanks left out).
function readProfile(row: Row, ctx: TabContext): Record<string, string> {
  const profile: Record<string, string> = {};
  for (const d of ctx.dimensions ?? DEFAULT_DIMENSIONS) {
    const value = v.readText(row[d.name]);
    if (value) profile[d.name] = value;
  }
  return profile;
}

// The stat columns when a game doesn't name its own (statlines.model in game.yaml).
export const STATS = ["M", "WS", "BS", "S", "T", "W", "I", "A", "Ld"];

export const COLUMNS = {
  bibliography: ["Source", "Kind", "By", "Published", "Link", "Tags", "Notes"],
  settings: ["Setting", "Value", "Notes"],
  races: ["Race", "Tree", "Rank", ...STATS, "Rules", "Reference", "Notes"],
  equipment: ["Equipment", "Match Key", ...STATS, "Save", "Rules", "Alias", "Rules 2", "Type", "R", "AP", "Cost", "Reference", "Profile"],
  magicItems: ["Magic Item", "Type", "Match Key", ...STATS, "Save", "Rules", "Rules 2", "R", "AP", "Cost", "Reference", "Repeats", "Profile"],
  rules: ["Rule", "Type", "Rules", "Rules 2", "Reference"],
  spells: ["Spell", "Type", "Casting Value", "Range", "Rules", "Rules 2", "Reference"],
  lores: ["Lore", "Spell", "Signature", "Group", "Rules 2", "Reference"],
  commonLinks: ["Link Key", "Name", "Equipment", "Alias", "Reference"],
  aliases: ["Name", "Kind", "Also Called", "Reference", "Notes"],
  allies: ["Ally", "Lists", "Attitude", "Category", "Contingent", "Reference", "Notes"],
  troopTypes: ["Troop Type", "Also Called", "Category", "Models per Rank", "Maximum Rank Bonus", "Unit Strength per Model", "Rules", "Reference", "Notes"],
  armyEntry: [
    "Package", "SubPackage", "Rule Type", "Unit", "Key", "Type", "Link Key", "Name", "Tier", ...STATS,
    "Cost", "Equipment", "Min/Max", "Troop Type", "Base Size", "Slots", "Equipment Options", "Reference",
    "Unit Limit", "Rules", "Rules Options", "Status", "Race", "Rank", "Tree", "Save", "Notes",
  ],
};

// The text that marks a rulebook item not yet entered (the data repo's convention).
export const NOT_ENTERED = "rulebook: not entered";

// Reads cells with a problem list that knows the row and column it's in.
export function cellReader(ctx: TabContext, rowNumber: number) {
  return function at<T>(column: string, read: (problems: string[]) => T): T {
    const local: string[] = [];
    const value = read(local);
    for (const message of local) ctx.problems.push({ where: `${ctx.file} row ${rowNumber}, ${column}`, message });
    return value;
  };
}

// A row's stats, from the game's stat columns.
export function readStats(row: Row, ctx?: TabContext): Stats {
  const stats: Stats = {};
  for (const s of ctx?.stats ?? STATS) {
    const stat = v.readStat(row[s]);
    if (stat) stats[s] = stat;
  }
  return stats;
}

// Every stat an item has is written, in the default columns or after them (a game with stats of
// its own gets its columns; see columnsFor).
export function writeStats(stats: Stats, row: Row): void {
  for (const s of new Set([...STATS, ...Object.keys(stats)])) row[s] = v.writeStat(stats[s]);
}

// The cells of columns a tab doesn't read (a column the owner added, the book's words the app doesn't
// use), kept on the item so a download writes them back. Blank cells are left out.
export function readOtherColumns(row: Row, known: readonly string[], ctx?: TabContext): Record<string, string> | undefined {
  const skip = new Set([...known, ...(ctx?.stats ?? []), ...(ctx?.dimensions ?? []).map((d) => d.name)]);
  const out: Record<string, string> = {};
  for (const [column, cell] of Object.entries(row)) if (!skip.has(column) && (cell ?? "").trim() !== "") out[column] = cell.trim();
  return Object.keys(out).length ? out : undefined;
}

export function writeOtherColumns(item: { otherColumns?: Record<string, string> }, row: Row): Row {
  for (const [column, cell] of Object.entries(item.otherColumns ?? {})) if (!row[column]) row[column] = cell;
  return row;
}

// Only fields that have a value: a blank cell is an absent field.
export function compact<T extends object>(record: T): T {
  for (const k of Object.keys(record) as (keyof T)[]) if (record[k] === undefined) delete record[k];
  return record;
}

// --- Settings: a package's values for the game's settings ---------------------------------------

export function readSettingRows(rows: Row[], ctx: TabContext): SettingValue[] {
  return rows.map((row) => {
    const setting = row["Setting"].trim();
    return compact<SettingValue>({
      key: itemKey(ctx.game, "setting", ctx.packageKey.split(".").pop()!, setting),
      kind: "setting",
      name: setting,
      homePackage: ctx.packageKey,
      setting,
      value: row["Value"].trim(),
      notes: v.readText(row["Notes"]),
    });
  });
}

export function writeSettingRow(item: SettingValue): Row {
  return { Setting: item.setting, Value: item.value, Notes: item.notes ?? "" };
}

// --- Bibliography -----------------------------------------------------------------------------

export function readSourceRows(rows: Row[], ctx: TabContext): Source[] {
  return rows.map((row) => {
    const name = row["Source"].trim();
    return compact<Source>({
      key: itemKey(ctx.game, "source", name),
      kind: "source",
      name,
      homePackage: ctx.packageKey,
      sourceKind: v.readText(row["Kind"]),
      by: v.readText(row["By"]),
      published: v.readText(row["Published"]),
      link: v.readText(row["Link"]),
      tags: readTags(row["Tags"]),
      notes: v.readText(row["Notes"]),
    });
  });
}

export function writeSourceRow(item: Source): Row {
  return { Source: item.name, Kind: item.sourceKind ?? "", By: item.by ?? "", Published: item.published ?? "", Link: item.link ?? "", Tags: (item.tags ?? []).join("; "), Notes: item.notes ?? "" };
}

// Tags, "Empire; Forces of Fantasy": a list, or nothing.
function readTags(cell: string | undefined): string[] | undefined {
  const tags = (cell ?? "").split(";").map((t) => t.trim()).filter(Boolean);
  return tags.length ? tags : undefined;
}

// --- Races ------------------------------------------------------------------------------------

export function readRaceRows(rows: Row[], ctx: TabContext): RaceProfile[] {
  return rows.map((row, i) => {
    const at = cellReader(ctx, i + 2);
    const dims = ctx.dimensions ?? DEFAULT_DIMENSIONS;
    const profile = readProfile(row, ctx);
    return compact<RaceProfile>({
      key: profileKey(ctx.game, profile, dims),
      kind: "race-profile",
      name: profileName(profile, dims),
      homePackage: ctx.packageKey,
      profile,
      stats: readStats(row, ctx),
      rules: at("Rules", (p) => readTerms(row["Rules"], p)),
      reference: v.readReference(row["Reference"]),
      notes: v.readText(row["Notes"]),
    });
  });
}

export function writeRaceRow(item: RaceProfile): Row {
  const row: Row = { ...item.profile };
  writeStats(item.stats, row);
  row["Rules"] = writeTerms(item.rules);
  row["Reference"] = v.writeReference(item.reference);
  row["Notes"] = item.notes ?? "";
  return row;
}

// --- Equipment --------------------------------------------------------------------------------

export function readEquipmentRows(allRows: Row[], ctx: TabContext): Equipment[] {
  const { rows, profiles } = splitProfiles(allRows, "Equipment", ctx);
  return rows.map(({ row, i }) => {
    const at = cellReader(ctx, i + 2);
    const name = row["Equipment"].trim();
    const text = v.readText(row["Rules 2"]);
    return compact<Equipment>({
      key: itemKey(ctx.game, "equipment", name),
      kind: "equipment",
      name,
      homePackage: ctx.packageKey,
      status: text === NOT_ENTERED ? "stub" : undefined,
      type: v.readText(row["Type"]),
      countsAs: at("Match Key", (p) => readTerms(row["Match Key"], p)),
      aliases: v.readNameList(row["Alias"]),
      stats: readStats(row, ctx),
      save: v.readStat(row["Save"]),
      range: v.readText(row["R"]),
      armourPiercing: v.readText(row["AP"]),
      rules: at("Rules", (p) => readTerms(row["Rules"], p)),
      text: text === NOT_ENTERED ? undefined : text,
      cost: at("Cost", (p) => v.readCost(row["Cost"], p)),
      reference: v.readReference(row["Reference"]),
      profileName: v.readText(row["Profile"]),
      otherProfiles: profiles.get(name),
      otherColumns: readOtherColumns(row, COLUMNS.equipment, ctx),
    });
  });
}

export function writeEquipmentRow(item: Equipment): Row {
  const row: Row = { Equipment: item.name, "Match Key": writeTerms(item.countsAs) };
  writeStats(item.stats, row);
  row["Save"] = v.writeStat(item.save);
  row["Rules"] = writeTerms(item.rules);
  row["Alias"] = v.writeNameList(item.aliases);
  row["Rules 2"] = item.status === "stub" && item.text === undefined ? NOT_ENTERED : item.text ?? "";
  row["Type"] = item.type ?? "";
  row["R"] = item.range ?? "";
  row["AP"] = item.armourPiercing ?? "";
  row["Cost"] = v.writeCost(item.cost);
  row["Reference"] = v.writeReference(item.reference);
  row["Profile"] = item.profileName ?? "";
  return writeOtherColumns(item, row);
}

// --- Magic items ------------------------------------------------------------------------------
// "Jade Amulet*": the * marks an extremely common item (may be taken more than once); it's kept as a
// field, and the name without it, so the name matches where it's written elsewhere.

export function readMagicItemRows(allRows: Row[], ctx: TabContext): MagicItem[] {
  const { rows, profiles } = splitProfiles(allRows, "Magic Item", ctx);
  return rows.map(({ row, i }) => {
    const at = cellReader(ctx, i + 2);
    const written = row["Magic Item"].trim();
    const name = written.replace(/\s*\*$/, "");
    const type = v.readText(row["Type"]) ?? "";
    if (!type) at("Type", (p) => p.push(`"${name}" needs a type (magic weapon, talisman …): the rules about magic items go by type`));
    return compact<MagicItem>({
      key: itemKey(ctx.game, "magic-item", name),
      kind: "magic-item",
      name,
      homePackage: ctx.packageKey,
      type,
      extremelyCommon: written.endsWith("*"),
      repeats: readYes(row["Repeats"]),
      countsAs: at("Match Key", (p) => readTerms(row["Match Key"], p)),
      stats: readStats(row, ctx),
      save: v.readStat(row["Save"]),
      range: v.readText(row["R"]),
      armourPiercing: v.readText(row["AP"]),
      rules: at("Rules", (p) => readTerms(row["Rules"], p)),
      text: v.readText(row["Rules 2"]),
      cost: at("Cost", (p) => v.readCost(row["Cost"], p)),
      reference: v.readReference(row["Reference"]),
      profileName: v.readText(row["Profile"]),
      otherProfiles: profiles.get(name),
      otherColumns: readOtherColumns(row, COLUMNS.magicItems, ctx),
    });
  });
}

export function writeMagicItemRow(item: MagicItem): Row {
  const row: Row = { "Magic Item": item.name + (item.extremelyCommon ? "*" : ""), Type: item.type, "Match Key": writeTerms(item.countsAs) };
  writeStats(item.stats, row);
  row["Save"] = v.writeStat(item.save);
  row["Rules"] = writeTerms(item.rules);
  row["Rules 2"] = item.text ?? "";
  row["Repeats"] = item.repeats ? "yes" : "";
  row["R"] = item.range ?? "";
  row["AP"] = item.armourPiercing ?? "";
  row["Cost"] = v.writeCost(item.cost);
  row["Reference"] = v.writeReference(item.reference);
  row["Profile"] = item.profileName ?? "";
  return writeOtherColumns(item, row);
}

// --- Weapon profiles (sweep F5) -----------------------------------------------------------------
// A weapon with more than one profile is written as rows sharing its name: the first row is the item
// (its Profile column may name that profile); each later row with the same name and a Profile is
// another profile (R, S, AP, Rules only). A second row of the same name with no Profile is left as an
// item of its own (and reported as a duplicate, as before).

type Indexed = { row: Row; i: number };

export function splitProfiles(rows: Row[], nameColumn: string, ctx: TabContext): { rows: Indexed[]; profiles: Map<string, WeaponProfile[]> } {
  const firstOf = new Map<string, number>();
  const items: Indexed[] = [];
  const profiles = new Map<string, WeaponProfile[]>();
  rows.forEach((row, i) => {
    const name = row[nameColumn].trim().replace(/\s*\*$/, "");
    const label = v.readText(row["Profile"]);
    if (firstOf.has(name) && label) {
      const at = cellReader(ctx, i + 2);
      const list = profiles.get(name) ?? [];
      list.push(compact<WeaponProfile>({ name: label, range: v.readText(row["R"]), strength: v.readStat(row["S"]), armourPiercing: v.readText(row["AP"]), rules: at("Rules", (p) => readTerms(row["Rules"], p)) ?? [] }));
      profiles.set(name, list);
      return;
    }
    if (!firstOf.has(name)) firstOf.set(name, i);
    items.push({ row, i });
  });
  return { rows: items, profiles };
}

// The rows for a weapon's other profiles, after its own row.
export function profileRows(item: Equipment | MagicItem): Row[] {
  const nameColumn = item.kind === "equipment" ? "Equipment" : "Magic Item";
  const name = item.kind === "magic-item" && item.extremelyCommon ? item.name + "*" : item.name;
  return (item.otherProfiles ?? []).map((p) => ({ [nameColumn]: name, Profile: p.name, R: p.range ?? "", S: v.writeStat(p.strength), AP: p.armourPiercing ?? "", Rules: writeTerms(p.rules) }));
}

// --- Special rules ----------------------------------------------------------------------------

export function readRuleRows(rows: Row[], ctx: TabContext): SpecialRule[] {
  return rows.map((row) => {
    const name = row["Rule"].trim();
    const text = v.readText(row["Rules 2"]);
    return compact<SpecialRule>({
      key: itemKey(ctx.game, "special-rule", name),
      kind: "special-rule",
      name,
      homePackage: ctx.packageKey,
      status: text === NOT_ENTERED ? "stub" : undefined,
      text: text === NOT_ENTERED ? undefined : text,
      ruleType: v.readText(row["Type"]),
      effectsAsWritten: v.readText(row["Rules"]),
      reference: v.readReference(row["Reference"]),
      otherColumns: readOtherColumns(row, COLUMNS.rules, ctx),
    });
  });
}

export function writeRuleRow(item: SpecialRule): Row {
  return writeOtherColumns(item, {
    Rule: item.name,
    Type: item.ruleType ?? "",
    Rules: item.effectsAsWritten ?? "",
    "Rules 2": item.status === "stub" && item.text === undefined ? NOT_ENTERED : item.text ?? "",
    Reference: v.writeReference(item.reference),
  });
}

// --- Common links (slot kinds) ----------------------------------------------------------------

export function readCommonLinkRows(rows: Row[], ctx: TabContext): SlotKind[] {
  return rows.map((row, i) => {
    const at = cellReader(ctx, i + 2);
    const code = row["Link Key"].trim();
    return compact<SlotKind>({
      key: itemKey(ctx.game, "slot-kind", code || row["Name"].trim()), // a role (General) has no code
      kind: "slot-kind",
      name: row["Name"].trim(),
      homePackage: ctx.packageKey,
      code,
      equipment: at("Equipment", (p) => readTerms(row["Equipment"], p)),
      aliases: v.readNameList(row["Alias"]),
      reference: v.readReference(row["Reference"]),
      otherColumns: readOtherColumns(row, COLUMNS.commonLinks, ctx),
    });
  });
}

export function writeCommonLinkRow(item: SlotKind): Row {
  return writeOtherColumns(item, {
    "Link Key": item.code,
    Name: item.name,
    Equipment: writeTerms(item.equipment),
    Alias: v.writeNameList(item.aliases),
    Reference: v.writeReference(item.reference),
  });
}

// --- Troop types ------------------------------------------------------------------------------

// Aliases: more names for an item, perhaps in another book. Kind is the item's kind, in the app's words.
const ALIAS_KINDS = ["equipment", "magic-item", "special-rule", "spell", "unit"] as const;

export function readAliasRows(rows: Row[], ctx: TabContext): AliasList[] {
  return rows.flatMap((row, n) => {
    const name = (row["Name"] ?? "").trim();
    const of = (row["Kind"] ?? "").trim() as AliasList["of"];
    if (!ALIAS_KINDS.includes(of)) {
      ctx.problems.push({ where: `${ctx.file} row ${n + 2}, Kind`, message: `"${row["Kind"]}" isn't a kind an alias can name (${ALIAS_KINDS.join(", ")})` });
      return [];
    }
    return [
      compact<AliasList>({
        key: itemKey(ctx.game, "alias", ctx.packageKey.split(".").slice(1).join("-"), of, name),
        kind: "alias",
        name,
        homePackage: ctx.packageKey,
        of,
        names: v.readNameList(row["Also Called"]),
        reference: v.readReference(row["Reference"]),
        notes: v.readText(row["Notes"]),
        otherColumns: readOtherColumns(row, COLUMNS.aliases, ctx),
      }),
    ];
  });
}

export function writeAliasRow(item: AliasList): Row {
  return writeOtherColumns(item, {
    Name: item.name,
    Kind: item.of,
    "Also Called": v.writeNameList(item.names),
    Reference: v.writeReference(item.reference),
    Notes: item.notes ?? "",
  });
}

// An army's allies (sweep G8): the army list an allied contingent may be drawn from, its own list or
// the lists built on it ("Lists": "own" or "built on it"), its attitude (a rule: "Uneasy Allies"; blank:
// trusted) and the category its points count towards.
export function readAllyRows(rows: Row[], ctx: TabContext): Ally[] {
  return rows.flatMap((row, n) => {
    const name = (row["Ally"] ?? "").trim();
    const lists = (row["Lists"] ?? "").trim().toLowerCase();
    if (lists !== "" && lists !== "own" && lists !== "built on it") {
      ctx.problems.push({ where: `${ctx.file} row ${n + 2}, Lists`, message: `"${row["Lists"]}": write "own" (the ally's own list) or "built on it" (the lists built on it)` });
      return [];
    }
    return [
      compact<Ally>({
        key: itemKey(ctx.game, "ally", ctx.packageKey.split(".").slice(1).join("-"), name, ...(lists === "built on it" ? ["built-on"] : [])),
        kind: "ally",
        name,
        homePackage: ctx.packageKey,
        builtOn: lists === "built on it" ? true : undefined,
        attitude: v.readText(row["Attitude"]),
        category: (row["Category"] ?? "").trim(),
        contingent: v.readText(row["Contingent"]),
        reference: v.readReference(row["Reference"]),
        notes: v.readText(row["Notes"]),
        otherColumns: readOtherColumns(row, COLUMNS.allies, ctx),
      }),
    ];
  });
}

export function writeAllyRow(item: Ally): Row {
  return writeOtherColumns(item, {
    Ally: item.name,
    Lists: item.builtOn ? "built on it" : "own",
    Attitude: item.attitude ?? "",
    Category: item.category,
    Contingent: item.contingent ?? "",
    Reference: v.writeReference(item.reference),
    Notes: item.notes ?? "",
  });
}

export function readTroopTypeRows(rows: Row[], ctx: TabContext): TroopType[] {
  return rows.map((row) => {
    const name = row["Troop Type"].trim();
    return compact<TroopType>({
      key: itemKey(ctx.game, "troop-type", name),
      kind: "troop-type",
      name,
      homePackage: ctx.packageKey,
      alsoCalled: v.readNameList(row["Also Called"]),
      category: v.readText(row["Category"]),
      modelsPerRank: v.readText(row["Models per Rank"]),
      maximumRankBonus: v.readText(row["Maximum Rank Bonus"]),
      unitStrengthPerModel: v.readText(row["Unit Strength per Model"]),
      rules: v.readText(row["Rules"]),
      reference: v.readReference(row["Reference"]),
      notes: v.readText(row["Notes"]),
      otherColumns: readOtherColumns(row, COLUMNS.troopTypes, ctx),
    });
  });
}

export function writeTroopTypeRow(item: TroopType): Row {
  return writeOtherColumns(item, {
    "Troop Type": item.name,
    "Also Called": v.writeNameList(item.alsoCalled),
    Category: item.category ?? "",
    "Models per Rank": item.modelsPerRank ?? "",
    "Maximum Rank Bonus": item.maximumRankBonus ?? "",
    "Unit Strength per Model": item.unitStrengthPerModel ?? "",
    Rules: item.rules ?? "",
    Reference: v.writeReference(item.reference),
    Notes: item.notes ?? "",
  });
}

// --- Army Entry: units, an army list, composition rules -----------------------------------------

// `extending`: lists adding entries to another package's army list (Entry rows with a Link Key).
export type ArmyEntryResult = { units: Unit[]; armyList: ArmyList | null; composition: CompositionRule[]; extending: ArmyList[] };

// `categories` are the game's army categories; a Tier of "Mount" marks a mount (rebuild data-structure §4.2).
export function readArmyEntryRows(rows: Row[], ctx: TabContext, categories: string[]): ArmyEntryResult {
  const units: Unit[] = [];
  const composition: CompositionRule[] = [];
  const entries: ArmyList["entries"] = [];
  const extensions: Record<string, ArmyList["entries"]> = {}; // target list name -> entries added to it
  const byName = new Map<string, Unit>();

  rows.forEach((row, i) => {
    const at = cellReader(ctx, i + 2);
    const type = row["Type"].trim();
    // An Entry row: a unit (any book's, by name) taken in this list in a category, with its own
    // limits and the rules it gives (an Army of Infamy's entries; mercenaries; "0-1 as Core").
    if (type === "Entry") {
      const tier = v.readText(row["Tier"]) ?? "";
      if (!categories.includes(tier)) at("Tier", (p) => p.push(`"${tier}" isn't one of the game's categories (${categories.join(", ")})`));
      const limits = at("Unit Limit", (p) => readLimits(row["Unit Limit"], p));
      const rules = at("Rules", (p) => readTerms(row["Rules"], p));
      const target = v.readText(row["Link Key"]); // another army list this entry is added to (G21)
      (target ? (extensions[target] ??= []) : entries).push(
        compact({
          unit: itemKey(ctx.game, "unit", row["Unit"].trim()),
          category: tier,
          limits: limits?.limits.length ? limits : undefined,
          rules: rules?.length ? rules : undefined,
          reference: v.readReference(row["Reference"]),
          notes: v.readText(row["Notes"]),
        }),
      );
      return;
    }

    if (type === "Composition" || row["Rule Type"].trim() === "Composition") {
      const name = row["Name"].trim();
      composition.push(
        compact<CompositionRule>({
          key: itemKey(ctx.game, "composition-rule", ctx.packageName, name),
          kind: "composition-rule",
          name,
          homePackage: ctx.packageKey,
          category: v.readText(row["Tier"]),
          limits: at("Unit Limit", (p) => readLimits(row["Unit Limit"], p)) ?? { limits: [] },
          reference: v.readReference(row["Reference"]),
          notes: v.readText(row["Notes"]),
          otherColumns: readOtherColumns(row, COLUMNS.armyEntry, ctx),
        }),
      );
      return;
    }

    const unitName = row["Unit"].trim();
    const unitRow = readUnitRow(row, at, ctx);
    let unit = byName.get(unitName);
    if (!unit) {
      if (type !== "Unit") at("Type", (p) => p.push(`the first row of "${unitName}" is a ${type} row, not a Unit row`));
      const tier = v.readText(row["Tier"]);
      unit = compact<Unit>({
        key: itemKey(ctx.game, "unit", unitName),
        kind: "unit",
        name: unitName,
        homePackage: ctx.packageKey,
        class: tier === "Mount" ? "mount" : "unit",
        inherits: v.readText(row["Link Key"]) ? readTerms(row["Link Key"])[0] : undefined,
        rows: [unitRow],
      });
      byName.set(unitName, unit);
      units.push(unit);
      if (tier && tier !== "Mount") {
        if (!categories.includes(tier)) at("Tier", (p) => p.push(`"${tier}" isn't one of the game's categories (${categories.join(", ")})`));
        entries.push({ unit: unit.key, category: tier });
      }
    } else {
      unitRow.slotCode = v.readText(row["Link Key"]);
      unit.rows.push(compact(unitRow));
    }
  });

  // An army list: the units with a Tier, and Entry rows (an Army of Infamy may have only Entry rows).
  const armyList: ArmyList | null =
    entries.length === 0
      ? null
      : {
          key: itemKey(ctx.game, "army-list", ctx.packageName),
          kind: "army-list",
          name: ctx.packageName,
          homePackage: ctx.packageKey,
          entries,
          composition: [],
        };
  const extending: ArmyList[] = Object.entries(extensions).map(([target, added]) => ({
    key: itemKey(ctx.game, "army-list", ctx.packageName, "for", target),
    kind: "army-list",
    name: `${ctx.packageName} (for ${target})`,
    homePackage: ctx.packageKey,
    entries: added,
    composition: [],
    extends: target,
  }));
  return { units, armyList, composition, extending };
}

export function readUnitRow(row: Row, at: ReturnType<typeof cellReader>, ctx: TabContext): UnitRow {
  const profile = readProfile(row, ctx);
  return compact<UnitRow>({
    type: row["Type"].trim(),
    name: v.readText(row["Name"]),
    stats: readStats(row, ctx),
    save: v.readStat(row["Save"]),
    cost: at("Cost", (p) => v.readCost(row["Cost"], p)),
    equipment: at("Equipment", (p) => readTerms(row["Equipment"], p)),
    size: at("Min/Max", (p) => v.readRange(row["Min/Max"], p)),
    troopType: v.readTroopType(row["Troop Type"]),
    baseSize: v.readBaseSize(row["Base Size"]),
    slots: at("Slots", (p) => readSlots(row["Slots"], p)),
    equipmentOptions: at("Equipment Options", (p) => readOptions(row["Equipment Options"], p)),
    rulesOptions: at("Rules Options", (p) => readOptions(row["Rules Options"], p)),
    limits: at("Unit Limit", (p) => readLimits(row["Unit Limit"], p)),
    rules: at("Rules", (p) => readTerms(row["Rules"], p)),
    statuses: at("Status", (p) => readTerms(row["Status"], p)),
    profile: Object.keys(profile).length ? profile : undefined,
    reference: v.readReference(row["Reference"]),
    notes: v.readText(row["Notes"]),
  });
}

// What the Package and SubPackage columns say for a package: a book's army sits under the book.
export type PackageColumns = { Package: string; SubPackage: string };

export function writeUnitRows(unit: Unit, category: string | undefined, columns: PackageColumns): Row[] {
  return unit.rows.map((r, i) => {
    const row: Row = { ...columns, "Rule Type": "Army List", Unit: unit.name, Key: "", Type: r.type };
    row["Link Key"] = i === 0 ? (unit.inherits ? writeTerms([unit.inherits]) : "") : r.slotCode ?? "";
    row["Name"] = r.name ?? "";
    row["Tier"] = i === 0 ? (unit.class === "mount" ? "Mount" : category ?? "") : "";
    writeStats(r.stats, row);
    row["Cost"] = v.writeCost(r.cost);
    row["Equipment"] = writeTerms(r.equipment);
    row["Min/Max"] = v.writeRange(r.size);
    row["Troop Type"] = v.writeTroopType(r.troopType);
    row["Base Size"] = v.writeBaseSize(r.baseSize);
    row["Slots"] = writeSlots(r.slots);
    row["Equipment Options"] = writeOptions(r.equipmentOptions);
    row["Reference"] = v.writeReference(r.reference);
    row["Unit Limit"] = writeLimits(r.limits);
    row["Rules"] = writeTerms(r.rules, "rules");
    row["Rules Options"] = writeOptions(r.rulesOptions);
    row["Status"] = writeTerms(r.statuses);
    Object.assign(row, r.profile ?? {});
    row["Save"] = v.writeStat(r.save);
    row["Notes"] = r.notes ?? "";
    return row;
  });
}

export function writeCompositionRow(rule: CompositionRule, columns: PackageColumns): Row {
  return writeOtherColumns(rule, {
    ...columns,
    "Rule Type": "Composition",
    Type: "Composition",
    Name: rule.name,
    Tier: rule.category ?? "",
    Reference: v.writeReference(rule.reference),
    "Unit Limit": writeLimits(rule.limits),
    Notes: rule.notes ?? "",
  });
}

// A yes / no column: "yes" (or "y", "true", "x") is yes; blank is no.
function readYes(cell: string | undefined): true | undefined {
  return /^(yes|y|true|x)$/i.test((cell ?? "").trim()) ? true : undefined;
}

// --- Spells and lores (design/options-items-and-rules.md §5) -----------------------------------

export function readSpellRows(rows: Row[], ctx: TabContext): Spell[] {
  return rows.map((row, i) => {
    const at = cellReader(ctx, i + 2);
    const name = row["Spell"].trim();
    return compact<Spell>({
      key: itemKey(ctx.game, "spell", name),
      kind: "spell",
      name,
      homePackage: ctx.packageKey,
      spellType: v.readText(row["Type"]),
      castingValue: v.readText(row["Casting Value"]),
      range: v.readText(row["Range"]),
      rules: at("Rules", (p) => readTerms(row["Rules"], p)),
      text: v.readText(row["Rules 2"]),
      reference: v.readReference(row["Reference"]),
      otherColumns: readOtherColumns(row, COLUMNS.spells, ctx),
    });
  });
}

export function writeSpellRow(item: Spell): Row {
  return writeOtherColumns(item, {
    Spell: item.name,
    Type: item.spellType ?? "",
    "Casting Value": item.castingValue ?? "",
    Range: item.range ?? "",
    Rules: writeTerms(item.rules),
    "Rules 2": item.text ?? "",
    Reference: v.writeReference(item.reference),
  });
}

// One row per spell in a lore; rows sharing a Lore name are one lore, in order. A row with no Spell
// carries the lore's own text. Its text and reference are the first given.
export function readLoreRows(rows: Row[], ctx: TabContext): Lore[] {
  const lores = new Map<string, Lore>();
  for (const row of rows) {
    const name = row["Lore"].trim();
    if (!name) continue;
    const lore = lores.get(name) ?? { key: itemKey(ctx.game, "lore", name), kind: "lore" as const, name, homePackage: ctx.packageKey, spells: [] };
    lores.set(name, lore);
    lore.text ??= v.readText(row["Rules 2"]);
    lore.reference ??= v.readReference(row["Reference"]);
    const spell = v.readText(row["Spell"]);
    if (spell) lore.spells.push(compact({ spell: { name: spell }, signature: readYes(row["Signature"]), group: v.readText(row["Group"]) }));
  }
  return [...lores.values()].map((l) => compact(l));
}

export function writeLoreRows(item: Lore): Row[] {
  const head = { Lore: item.name, "Rules 2": item.text ?? "", Reference: v.writeReference(item.reference) };
  if (item.spells.length === 0) return [{ ...head, Spell: "", Signature: "", Group: "" }];
  return item.spells.map((m, i) => ({
    ...(i === 0 ? head : { Lore: item.name, "Rules 2": "", Reference: "" }),
    Spell: m.spell.name,
    Signature: m.signature ? "yes" : "",
    Group: m.group ?? "",
  }));
}

// An army list's entries that aren't its own units' Tier: written as Entry rows on the Composition tab.
// A unit of this package keeps its first category in its Tier column; any other entry is a row.
export function entryRows(list: ArmyList, ownUnits: Set<string>, nameOf: (key: string) => string, columns: PackageColumns): Row[] {
  const tierWritten = new Set<string>();
  const rows: Row[] = [];
  for (const e of list.entries) {
    if (ownUnits.has(e.unit) && !tierWritten.has(e.unit) && !e.limits && !e.rules && !e.reference) {
      tierWritten.add(e.unit);
      continue;
    }
    rows.push({ ...columns, "Rule Type": "Composition", Type: "Entry", Unit: nameOf(e.unit), "Link Key": list.extends ?? "", Tier: e.category, "Unit Limit": writeLimits(e.limits), Rules: writeTerms(e.rules ?? []), Reference: v.writeReference(e.reference), Notes: e.notes ?? "" });
  }
  return rows;
}
