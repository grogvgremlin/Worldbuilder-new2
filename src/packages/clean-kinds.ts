// Each kind of file in the upload layout, both ways: its rows (the book's words) into the app's tabs,
// and the app's tabs back into its rows. A download is the same files an upload reads.
//
// Every file ends Book, Page, Notes (Source too where a row comes from another book than its folder's).
// A column a kind doesn't read is kept as written (on the item: otherColumns) and written back.
// Folders, game.yaml and book.yaml: clean-layout.ts. Cells: clean-cells.ts. Layout: the data repo's README.

import type { Row } from "../sheets/csv";
import { readLimits } from "../notation/slots-and-limits";
import { COLUMNS, STATS } from "./sheet-tabs";
import { PATCH_COLUMNS } from "./patch-tabs";
import type { TabId } from "./package-sheets";
import * as cells from "./clean-cells";
import { readNameList, writeNameList } from "../notation/values";

// What a file's reader may add to: its package's tabs, a composition set, the game's lists.
export type ReadContext = {
  add: (tab: TabId, rows: Row[]) => void;
  addToSet: (set: string, row: Row) => void;
  troopTypes: string[];
  roles: string[];
  ref: (row: Row) => string; // the row's reference: "<book title>;<page>"
  stats: string[]; // the game's stat columns
};

export type FileKind = {
  file: string;
  about: string;
  columns: string[]; // in order, before Book, Page, Notes
  reads: string[]; // the columns the reader uses (any other is kept as written)
  read: (rows: Row[], c: ReadContext) => void;
};

// The columns every row ends with.
export const LAST_COLUMNS = ["Book", "Page", "Notes"];
const OWN = ["Book", "Page", "Source"]; // read by every kind

// The owner's army layout, less what the folder says.
const ARMY_COLUMNS = COLUMNS.armyEntry.filter((c) => !["Package", "SubPackage", "Rule Type", "Key", "Reference", "Notes"].includes(c));

const PATCH_KINDS = [
  { file: "unit-patches.csv", tab: "unit patches", kind: "unit" },
  { file: "equipment-patches.csv", tab: "equipment patches", kind: "equipment" },
  { file: "rule-patches.csv", tab: "rule patches", kind: "special-rule" },
  { file: "composition-patches.csv", tab: "composition patches", kind: "composition-rule" },
  { file: "magic-item-patches.csv", tab: "magic item patches", kind: "magic-item" },
  { file: "spell-patches.csv", tab: "spell patches", kind: "spell" },
] as const;

export const FILE_KINDS: FileKind[] = [
  {
    file: "special-rules.csv",
    about: "special rules",
    columns: ["Rule", "Category", "Effects", "Text"],
    reads: ["Rule", "Category", "Effects", "Text"],
    read: (rows, c) => c.add("rules", rows.map((r) => keep(r, ["Rule", "Category", "Effects", "Text"], { Rule: ruleName(r["Rule"]), ...(ruleName(r["Rule"]) !== r["Rule"].trim() ? { "Rule As Printed": r["Rule"].trim() } : {}), Type: r["Category"] ?? "", Rules: r["Effects"] ?? "", "Rules 2": r["Text"] ?? "", Reference: c.ref(r) }))),
  },
  {
    file: "spell-types.csv",
    about: "the spell types",
    columns: ["Spell Type", "Text"],
    reads: ["Spell Type", "Text"],
    read: (rows, c) => c.add("rules", rows.map((r) => keep(r, ["Spell Type", "Text"], { Rule: r["Spell Type"].trim(), Type: "Spell type", "Rules 2": r["Text"] ?? "", Reference: c.ref(r) }))),
  },
  {
    file: "troop-types.csv",
    about: "troop types and the rules each has",
    columns: ["Troop Type", "Also Called", "Category", "Models per Rank", "Maximum Rank Bonus", "Unit Strength per Model", "Rules"],
    reads: ["Troop Type", "Also Called"],
    read: (rows, c) => {
      for (const r of rows) c.troopTypes.push(r["Troop Type"].trim(), ...cells.splitList(r["Also Called"]));
      c.add("troop types", rows.map((r) => keep(r, ["Troop Type", "Also Called"], { "Troop Type": r["Troop Type"].trim(), "Also Called": writeNameList(cells.splitList(r["Also Called"])), Reference: c.ref(r) })));
    },
  },
  {
    file: "aliases.csv",
    about: "more names for an item, in this book or another (Name, its Kind, Also Called)",
    columns: ["Name", "Kind", "Also Called"],
    reads: ["Name", "Kind", "Also Called"],
    read: (rows, c) => c.add("aliases", rows.map((r) => keep(r, ["Name", "Kind", "Also Called"], { Name: r["Name"].trim(), Kind: aliasKindIn(r["Kind"]), "Also Called": writeNameList(cells.splitList(r["Also Called"])), Reference: c.ref(r) }))),
  },
  {
    file: "command.csv",
    about: "command models, crew, steeds and roles",
    columns: ["Command", "Link Key", "Kind", "Carries", "Rules", "Text"],
    reads: ["Command", "Link Key", "Carries", "Also Called"],
    read: (rows, c) => command(rows, c),
  },
  {
    file: "weapons.csv",
    about: "weapons, one row per profile",
    columns: ["Weapon", "Profile", "Type", "Range", "Strength", "AP", "Modifiers", "Special Rules", "Also Called", "Counts As", "Who may take", "Points", "Text"],
    reads: ["Weapon", "Profile", "Type", "Range", "Strength", "AP", "Modifiers", "Armour Value", "Special Rules", "Also Called", "Counts As", "Who may take", "Points", "Text"],
    read: (rows, c) => c.add("equipment", rows.map((r) => weaponIn(r, c))),
  },
  {
    file: "armour.csv",
    about: "armour, shields and barding",
    columns: ["Armour", "Armour Value", "Modifiers", "Counts As", "Who may take", "Special Rules", "Text"],
    reads: ["Armour", "Armour Value", "Modifiers", "Counts As", "Who may take", "Special Rules", "Text"],
    read: (rows, c) => c.add("equipment", rows.map((r) => keep(r, FILE_READS["armour.csv"], { Equipment: r["Armour"].trim(), Type: "armour", Save: cells.armourValueIn(r["Armour Value"]), ...cells.modifiersIn(r["Modifiers"]), Rules: joinTerms(cells.rulesIn(r["Special Rules"]), cells.whoIn(r["Who may take"])), "Match Key": cells.splitList(r["Counts As"]).join(";"), "Rules 2": r["Text"] ?? "", Reference: c.ref(r) }))),
  },
  {
    file: "upgrades.csv",
    about: "upgrades a unit may take, and what command models carry (Type: command)",
    columns: ["Upgrade", "Type", "Special Rules", "Text"],
    reads: ["Upgrade", "Type", "Special Rules", "Text"],
    read: (rows, c) => c.add("equipment", rows.map((r) => keep(r, ["Upgrade", "Type", "Special Rules", "Text"], { Equipment: r["Upgrade"].trim(), Type: (r["Type"] ?? "").trim() || "unit upgrade", Rules: cells.rulesIn(r["Special Rules"]), "Rules 2": r["Text"] ?? "", Reference: c.ref(r) }))),
  },
  {
    file: "allowances.csv",
    about: "allowances: what a 'Magic Items' or similar budget may buy",
    columns: ["Allowance", "Takes", "Text"],
    reads: ["Allowance", "Takes", "Text"],
    read: (rows, c) => c.add("equipment", rows.map((r) => keep(r, ["Allowance", "Takes", "Text"], { Equipment: r["Allowance"].trim(), Type: "allowance", Rules: cells.whoIn(r["Takes"], "; "), "Rules 2": r["Text"] ?? "", Reference: c.ref(r) }))),
  },
  {
    file: "magic-items.csv",
    about: "magic items",
    columns: ["Magic Item", "Profile", "Type", "Points", "Extremely Common", "Repeats", "Who may take", "Range", "Strength", "AP", "Modifiers", "Armour Value", "Counts As", "Special Rules", "Text"],
    reads: ["Magic Item", "Profile", "Type", "Points", "Extremely Common", "Repeats", "Who may take", "Range", "Strength", "AP", "Modifiers", "Armour Value", "Counts As", "Special Rules", "Text"],
    read: (rows, c) => c.add("magic items", rows.map((r) => magicItemIn(r, c))),
  },
  {
    file: "spells.csv",
    about: "lores, signature spell then spells 1-6",
    columns: ["Lore", "Number", "Spell", "Type", "Casting Value", "Range", "Special Rules", "Text"],
    reads: ["Lore", "Number", "Spell", "Group", "Lore Text", "Type", "Casting Value", "Range", "Special Rules", "Text"],
    read: (rows, c) => spells(rows, c),
  },
  {
    file: "army-building.csv",
    about: "army-building limits (a Set names a composition set chosen for a list)",
    columns: ["Limit", "Set", "Applies To", "Counts", "At Least", "At Most", "Unit Limit", "Text"],
    reads: ["Limit", "Set", "Category", "Unit Limit"],
    read: (rows, c) => armyBuilding(rows, c),
  },
  {
    file: "races.csv",
    about: "the races grid (Race, Tree, Rank)",
    columns: ["Race", "Tree", "Rank", ...STATS, "Rules", "Worked Out From"],
    reads: ["Worked Out From"],
    read: (rows, c) => c.add("races", rows.map((r) => keep(r, ["Worked Out From"], { Reference: workedOutFromIn(r["Worked Out From"]) }))),
  },
  {
    file: "units.csv",
    about: "the army's units, in the owner's army layout",
    columns: ARMY_COLUMNS,
    reads: [],
    read: (rows, c) => c.add("units", rows.map((r) => keep(r, [], { "Rule Type": "Army List", Reference: c.ref(r) }))),
  },
  {
    file: "composition.csv",
    about: "the army list's own limits and entries, in the owner's army layout",
    columns: ARMY_COLUMNS,
    reads: [],
    read: (rows, c) => c.add("composition", rows.map((r) => keep(r, [], { "Rule Type": "Composition", Reference: c.ref(r) }))),
  },
  {
    file: "allies.csv",
    about: "the armies an allied contingent may be drawn from (Lists: own, or built on it), its attitude and category",
    columns: ["Ally", "Lists", "Attitude", "Category", "Contingent"],
    reads: [],
    read: (rows, c) => c.add("allies", rows.map((r) => keep(r, [], { Reference: c.ref(r) }))),
  },
  ...PATCH_KINDS.map((p) => ({
    file: p.file,
    about: `changes to ${p.kind.replace("-", " ")}s already entered (a patch: an FAQ's erratum, a house rule)`,
    columns: PATCH_COLUMNS[p.kind].filter((col) => col !== "Reference" && col !== "Notes"),
    reads: [],
    read: (rows: Row[], c: ReadContext) => c.add(p.tab, rows.map((r) => keep(r, [], { Reference: c.ref(r) }))),
  })),
];

const FILE_READS: Record<string, string[]> = Object.fromEntries(FILE_KINDS.map((k) => [k.file, k.reads]));

export function fileKind(name: string): FileKind | undefined {
  return FILE_KINDS.find((k) => k.file === name);
}

// A file name as downloaded on its own ("the-empire-units.csv"): the kind its name ends with.
export function fileKindOfName(name: string): FileKind | undefined {
  const n = name.toLowerCase();
  return [...FILE_KINDS].sort((a, b) => b.file.length - a.file.length).find((k) => n === k.file || n.endsWith("-" + k.file));
}

// --- Reading ------------------------------------------------------------------------------------

// The row the app's tab gets: what the reader worked out, then every column it didn't read, as written.
// An alias's Kind in the book's words (weapon, armour, rule, magic item …) and the app's.
const ALIAS_KIND_IN: Record<string, string> = { weapon: "equipment", armour: "equipment", upgrade: "equipment", equipment: "equipment", rule: "special-rule", "special rule": "special-rule", "magic item": "magic-item", spell: "spell", unit: "unit" };
const ALIAS_KIND_OUT: Record<string, string> = { equipment: "equipment", "special-rule": "rule", "magic-item": "magic item", spell: "spell", unit: "unit" };

function aliasKindIn(text: string | undefined): string {
  const word = (text ?? "").trim().toLowerCase();
  return ALIAS_KIND_IN[word] ?? word;
}

function keep(row: Row, reads: string[], mapped: Row): Row {
  const out: Row = { ...mapped };
  for (const [column, cell] of Object.entries(row)) {
    if (reads.includes(column) || OWN.includes(column) || column in out) continue;
    if ((cell ?? "").trim() !== "") out[column] = cell;
  }
  return out;
}

// "Armour Bane (X)" in a rule's own entry is "Armour Bane" where units name it ("Armour Bane(1)").
function ruleName(written: string): string {
  return written.trim().replace(/\s*\(([^()]*\bX\b[^()]*)\)$/, "");
}

// Command models, crew and steeds (with a Link Key: what an army's Slots name) and roles (no Link
// Key). What one carries (a Standard) is named in Carries; the thing itself is entered in upgrades.csv.
// A Kind of "command" (or "unit model", where it has no other name) is the usual and isn't kept.
function command(rows: Row[], c: ReadContext): void {
  const links = rows.map((r) => {
    const name = r["Command"].trim();
    const kind = (r["Kind"] ?? "").trim();
    const carries = cells.splitList(r["Carries"]);
    if (kind === "role") c.roles.push(name);
    const also = (r["Also Called"] ?? "").trim() === "" ? (kind === "unit model" ? "" : name) : writeNameList(cells.splitList(r["Also Called"]));
    const row = keep(r, FILE_READS["command.csv"], { "Link Key": (r["Link Key"] ?? "").trim(), Name: name, Equipment: carries.map((e) => "+" + e).join(";"), Alias: also, Reference: c.ref(r) });
    if (kind === usualKind(also)) delete row["Kind"];
    return row;
  });
  c.add("common links", links);
}

// The Kind a command row has when none is kept: "unit model" with no other name, else "command".
function usualKind(aliases: string): string {
  return aliases.trim() === "" ? "unit model" : "command";
}

function weaponIn(r: Row, c: ReadContext): Row {
  return keep(r, FILE_READS["weapons.csv"], {
    Equipment: r["Weapon"].trim(),
    Profile: r["Profile"] ?? "",
    Type: r["Type"] ?? "",
    R: cells.inchesIn(r["Range"]),
    ...cells.modifiersIn(r["Modifiers"]),
    S: cells.strengthIn(r["Strength"]),
    AP: cells.chargingIn(r["AP"]),
    Save: cells.armourValueIn(r["Armour Value"]),
    Rules: joinTerms(cells.rulesIn(r["Special Rules"]), cells.whoIn(r["Who may take"])),
    Alias: writeNameList(cells.splitList(r["Also Called"])),
    "Match Key": cells.splitList(r["Counts As"]).join(";"),
    Cost: r["Points"] ?? "",
    "Rules 2": r["Text"] ?? "",
    Reference: c.ref(r),
  });
}

function magicItemIn(r: Row, c: ReadContext): Row {
  const yes = /^(yes|y|true|x)$/i.test((r["Extremely Common"] ?? "").trim());
  return keep(r, FILE_READS["magic-items.csv"], {
    "Magic Item": r["Magic Item"].trim() + (yes ? "*" : ""),
    Profile: r["Profile"] ?? "",
    Type: r["Type"] ?? "",
    Cost: r["Points"] ?? "",
    Repeats: r["Repeats"] ?? "",
    R: cells.inchesIn(r["Range"]),
    ...cells.modifiersIn(r["Modifiers"]),
    S: cells.strengthIn(r["Strength"]),
    AP: cells.chargingIn(r["AP"]),
    Save: r["Armour Value"] ?? "",
    "Match Key": cells.splitList(r["Counts As"]).join(";"),
    Rules: joinTerms(cells.rulesIn(r["Special Rules"]), cells.whoIn(r["Who may take"])),
    "Rules 2": r["Text"] ?? "",
    Reference: c.ref(r),
  });
}

const SPELL_COLUMNS = ["Type", "Casting Value", "Range", "Special Rules", "Text"];

// One row per spell, by lore. A spell is entered by the first row that gives any of its cells (a lore
// may name a spell entered in another book); a row with no Lore is a spell in no lore here.
function spells(rows: Row[], c: ReadContext): void {
  const seen = new Set<string>();
  const spellRows: Row[] = [];
  const loreRows: Row[] = [];
  const loreText = new Map<string, string>();
  for (const r of rows) {
    const name = r["Spell"].trim();
    const lore = (r["Lore"] ?? "").trim();
    if (!seen.has(name) && SPELL_COLUMNS.some((col) => (r[col] ?? "").trim() !== "")) {
      seen.add(name);
      spellRows.push(keep(r, FILE_READS["spells.csv"], { Spell: name, Type: r["Type"] ?? "", "Casting Value": r["Casting Value"] ?? "", Range: cells.inchesIn(r["Range"]), Rules: cells.rulesIn(r["Special Rules"]), "Rules 2": r["Text"] ?? "", Reference: c.ref(r) }));
    }
    if (!lore) continue;
    const text = loreText.has(lore) ? "" : (r["Lore Text"] ?? "").trim();
    loreText.set(lore, text);
    loreRows.push({ Lore: lore, Spell: name, Signature: /^signature$/i.test((r["Number"] ?? "").trim()) ? "yes" : "", Group: r["Group"] ?? "", "Rules 2": text, Reference: c.ref(r) });
  }
  c.add("spells", spellRows);
  c.add("lores", loreRows);
}

// Army-building limits: a row's Unit Limit if written; otherwise a category's share of the points
// (Applies To "category", Counts "points", At Least, At Most). A row with neither is the book's words
// only (kept, limiting nothing). Rows with a Set make a composition set of that name.
function armyBuilding(rows: Row[], c: ReadContext): void {
  for (const r of rows) {
    const name = r["Limit"].trim();
    const isCategory = (r["Applies To"] ?? "").trim() === "category";
    const limit = (r["Unit Limit"] ?? "").trim() || shareOf(r);
    const category = (r["Category"] ?? "").trim() || (isCategory ? name : "");
    const row = keep(r, FILE_READS["army-building.csv"], { "Rule Type": "Composition", Type: "Composition", Name: name, Tier: category, "Unit Limit": cells.splitTerms(limit).join(";"), Reference: c.ref(r) });
    const set = (r["Set"] ?? "").trim();
    if (set) c.addToSet(set, row);
    else c.add("composition", [row]);
  }
}

// A category's share of the points, from the book's words: "points~25%-~roster target".
export function shareOf(r: Row): string {
  if ((r["Applies To"] ?? "").trim() !== "category" || (r["Counts"] ?? "").trim() !== "points") return "";
  const lo = (r["At Least"] ?? "").trim();
  const hi = (r["At Most"] ?? "").trim();
  if (!lo && !hi) return "";
  return `points~${lo}-${hi}~roster target`;
}

// "Forces of Fantasy, p. 48" -> "Forces of Fantasy;48".
function workedOutFromIn(text: string | undefined): string {
  const t = (text ?? "").trim();
  const m = t.match(/^(.*?),\s*pp?\.\s*(.+)$/);
  return m ? `${m[1]};${m[2]}` : t;
}

function joinTerms(...parts: string[]): string {
  return parts.filter(Boolean).join(";");
}

// --- Writing ------------------------------------------------------------------------------------
// From a package's tabs (as exportPackage writes them) to its files' rows, without Book, Page and
// Source (clean-layout.ts adds those from Reference).

export type WriteContext = {
  isArmy: boolean; // an army inside a book: its composition rules go in composition.csv
  setOf: (row: Row) => string; // the Set a composition row is written with ("" outside a set)
  stats: string[];
};

type Files = Map<string, Row[]>;

// The tab columns each kind writes from: any other column is the item's own (otherColumns) and is
// written back as it is.
const USES: Record<string, string[]> = {
  rules: ["Rule", "Rule As Printed", "Type", "Rules", "Rules 2"],
  equipment: ["Equipment", "Match Key", "Save", "Rules", "Alias", "Rules 2", "Type", "R", "AP", "Cost", "Profile"],
  "magic items": ["Magic Item", "Type", "Match Key", "Save", "Rules", "Rules 2", "R", "AP", "Cost", "Repeats", "Profile"],
  spells: ["Spell", "Type", "Casting Value", "Range", "Rules", "Rules 2"],
  "common links": ["Link Key", "Name", "Equipment", "Alias"],
  "troop types": ["Troop Type", "Also Called"],
  aliases: ["Name", "Kind", "Also Called"],
  allies: [],
  composition: ["Package", "SubPackage", "Rule Type", "Key", "Type", "Name", "Tier", "Unit Limit"],
};

export function writeTabs(tabs: Partial<Record<TabId, Row[]>>, c: WriteContext): Files {
  const files: Files = new Map();
  const put = (file: string, row: Row) => files.set(file, [...(files.get(file) ?? []), row]);

  for (const r of tabs.rules ?? []) {
    if (r["Type"] === "Spell type") put("spell-types.csv", pass(r, USES.rules, { "Spell Type": r["Rule"], Text: r["Rules 2"] ?? "" }));
    else put("special-rules.csv", pass(r, USES.rules, { Rule: r["Rule As Printed"] || r["Rule"], Category: r["Type"] ?? "", Effects: r["Rules"] ?? "", Text: r["Rules 2"] ?? "" }));
  }
  for (const r of tabs["troop types"] ?? []) put("troop-types.csv", pass(r, USES["troop types"], { "Troop Type": r["Troop Type"], "Also Called": readNameList(r["Also Called"]).join("; ") }));
  for (const r of tabs.aliases ?? []) put("aliases.csv", pass(r, USES.aliases, { Name: r["Name"], Kind: ALIAS_KIND_OUT[r["Kind"]] ?? r["Kind"], "Also Called": readNameList(r["Also Called"]).join("; ") }));
  for (const r of tabs["common links"] ?? []) put("command.csv", commandOut(r));
  for (const r of tabs.allies ?? []) put("allies.csv", pass(r, USES.allies, {}));
  writeEquipment(tabs.equipment ?? [], c, put);
  for (const r of tabs["magic items"] ?? []) put("magic-items.csv", magicItemOut(r, c));
  for (const r of spellsOut(tabs.spells ?? [], tabs.lores ?? [])) put("spells.csv", r);
  for (const r of tabs.races ?? []) put("races.csv", pass(r, [], { "Worked Out From": workedOutFromOut(r["Reference"]), Reference: "" }));
  for (const r of tabs.units ?? []) put("units.csv", pass(r, USES.composition.slice(0, 4), { Unit: r["Unit"], Type: r["Type"], Name: r["Name"] ?? "", Tier: r["Tier"] ?? "", "Unit Limit": r["Unit Limit"] ?? "" }));
  for (const r of tabs.composition ?? []) {
    if (!c.isArmy && r["Type"] === "Composition") put("army-building.csv", armyBuildingOut(r, c.setOf(r)));
    else put("composition.csv", pass(r, USES.composition.slice(0, 4), { Unit: r["Unit"] ?? "", Type: r["Type"], Name: r["Name"] ?? "", Tier: r["Tier"] ?? "", "Unit Limit": r["Unit Limit"] ?? "" }));
  }
  for (const p of PATCH_KINDS) for (const r of tabs[p.tab] ?? []) put(p.file, pass(r, [], {}));
  return files;
}

// The row as written: what the kind worked out, then the tab's other columns as they are. Reference
// is kept for clean-layout.ts to turn into Page (and Source).
function pass(r: Row, uses: string[], mapped: Row): Row {
  const out: Row = { ...mapped };
  for (const [column, cell] of Object.entries(r)) {
    if (uses.includes(column) || column in out) continue;
    if ((cell ?? "").trim() !== "" || column === "Reference") out[column] = cell;
  }
  return out;
}

function commandOut(r: Row): Row {
  const name = r["Name"];
  const aliases = readNameList(r["Alias"]);
  const kind = r["Kind"] || usualKind(aliases.join(","));
  const usual = kind === "unit model" ? [] : [name];
  const out = pass(r, USES["common links"], { Command: name, "Link Key": r["Link Key"] ?? "", Kind: kind, Carries: cells.splitList(r["Equipment"]).map((e) => e.replace(/^\+/, "")).join("; ") });
  if (aliases.join(",") !== usual.join(",")) out["Also Called"] = aliases.join("; ");
  return out;
}

// Equipment by type: armour, upgrades (and what command models carry) and allowances have files of
// their own when what's written fits them; everything else (weapons, and anything with more to say)
// goes in weapons.csv.
function writeEquipment(rows: Row[], c: WriteContext, put: (file: string, row: Row) => void): void {
  const lastFile = new Map<string, string>(); // an item's file: its other profiles follow it
  let current = "";
  for (const r of rows) {
    const isProfile = r["Equipment"] === current && (r["Profile"] ?? "") !== "" && !("Type" in r);
    current = r["Equipment"];
    const file = isProfile ? lastFile.get(current) ?? "weapons.csv" : equipmentFile(r, c);
    lastFile.set(current, file);
    if (file === "armour.csv") {
      const who = cells.rulesOut(r["Rules"]);
      put(file, pass(r, [...USES.equipment, ...c.stats], { Armour: r["Equipment"], "Armour Value": cells.armourValueOut(r["Save"]), Modifiers: cells.modifiersOut(r, c.stats), "Counts As": cells.listOut(r["Match Key"]), "Who may take": who.who, "Special Rules": who.rules, Text: r["Rules 2"] ?? "" }));
    } else if (file === "upgrades.csv") {
      put(file, pass(r, USES.equipment, { Upgrade: r["Equipment"], Type: r["Type"] === "unit upgrade" ? "" : r["Type"], "Special Rules": cells.rulesOut(r["Rules"]).rules, Text: r["Rules 2"] ?? "" }));
    } else if (file === "allowances.csv") {
      put(file, pass(r, USES.equipment, { Allowance: r["Equipment"], Takes: cells.takesOut(r["Rules"]), Text: r["Rules 2"] ?? "" }));
    } else {
      put(file, weaponOut(r, c));
    }
  }
}
function equipmentFile(r: Row, c: WriteContext): string {
  const type = r["Type"] ?? "";
  if (type === "armour" && fitsOnly(r, ["Equipment", "Type", "Save", "Match Key", "Rules", "Rules 2", "Reference", ...c.stats.filter((s) => s !== "S")], c)) return "armour.csv";
  if ((type === "unit upgrade" || type === "command") && fitsOnly(r, ["Equipment", "Type", "Rules", "Rules 2", "Reference"], c) && !cells.rulesOut(r["Rules"]).who) return "upgrades.csv";
  if (type === "allowance" && fitsOnly(r, ["Equipment", "Type", "Rules", "Rules 2", "Reference"], c) && /^Only\([^;]*\)$/.test((r["Rules"] ?? "").trim())) return "allowances.csv";
  return "weapons.csv";
}

// Has the row nothing but these (of the equipment tab's own columns)?
function fitsOnly(r: Row, allowed: string[], c: WriteContext): boolean {
  const own = [...USES.equipment, ...c.stats];
  return own.every((col) => allowed.includes(col) || (r[col] ?? "").trim() === "");
}

function weaponOut(r: Row, c: WriteContext): Row {
  const who = cells.rulesOut(r["Rules"]);
  const out = pass(r, [...USES.equipment, ...c.stats], {
    Weapon: r["Equipment"],
    Profile: r["Profile"] ?? "",
    Type: r["Type"] ?? "",
    Range: cells.inchesOut(r["R"]),
    Strength: cells.strengthOut(r["S"]),
    AP: cells.chargingOut(r["AP"]),
    Modifiers: cells.modifiersOut(r, c.stats, ["S"]),
    "Special Rules": who.rules,
    "Also Called": readNameList(r["Alias"]).join("; "),
    "Counts As": cells.listOut(r["Match Key"]),
    "Who may take": who.who,
    Points: r["Cost"] ?? "",
    Text: r["Rules 2"] ?? "",
  });
  if ((r["Save"] ?? "").trim()) out["Armour Value"] = cells.armourValueOut(r["Save"]);
  return out;
}

function magicItemOut(r: Row, c: WriteContext): Row {
  const who = cells.rulesOut(r["Rules"]);
  const written = r["Magic Item"];
  return pass(r, [...USES["magic items"], ...c.stats], {
    "Magic Item": written.replace(/\s*\*$/, ""),
    Profile: r["Profile"] ?? "",
    Type: r["Type"] ?? "",
    Points: r["Cost"] ?? "",
    "Extremely Common": /\*$/.test(written.trim()) ? "yes" : "",
    Repeats: r["Repeats"] ?? "",
    "Who may take": who.who,
    Range: cells.inchesOut(r["R"]),
    Strength: cells.strengthOut(r["S"]),
    AP: cells.chargingOut(r["AP"]),
    Modifiers: cells.modifiersOut(r, c.stats, ["S"]),
    "Armour Value": r["Save"] ?? "",
    "Counts As": cells.listOut(r["Match Key"]),
    "Special Rules": who.rules,
    Text: r["Rules 2"] ?? "",
  });
}

// spells.csv: each lore's spells in order (the signature spell, then 1, 2 …), each spell's cells the
// first time it's written; then spells in no lore here.
function spellsOut(spellRows: Row[], loreRows: Row[]): Row[] {
  const byName = new Map(spellRows.map((r) => [r["Spell"], r]));
  const written = new Set<string>();
  const out: Row[] = [];
  const spellCells = (name: string, reference: string): Row => {
    const s = byName.get(name);
    if (!s || written.has(name)) return { Reference: reference };
    written.add(name);
    return pass(s, USES.spells, { Type: s["Type"] ?? "", "Casting Value": s["Casting Value"] ?? "", Range: cells.inchesOut(s["Range"]), "Special Rules": cells.rulesOut(s["Rules"]).rules, Text: s["Rules 2"] ?? "" });
  };
  const numbers = new Map<string, number>();
  for (const l of loreRows) {
    if (!l["Spell"]) continue;
    const signature = l["Signature"] === "yes";
    const n = signature ? 0 : (numbers.get(l["Lore"]) ?? 0) + 1;
    if (!signature) numbers.set(l["Lore"], n);
    const row: Row = { Lore: l["Lore"], Number: signature ? "Signature" : String(n), Spell: l["Spell"], ...spellCells(l["Spell"], l["Reference"]) };
    if (l["Group"]) row["Group"] = l["Group"];
    if (l["Rules 2"]) row["Lore Text"] = l["Rules 2"];
    out.push(row);
  }
  for (const s of spellRows) if (!written.has(s["Spell"])) out.push({ Lore: "", Number: "", Spell: s["Spell"], ...spellCells(s["Spell"], s["Reference"]) });
  return out;
}

// A composition rule as an army-building row. The limit is left to the book's words when they give
// the same one (a category's share of the points).
function armyBuildingOut(r: Row, set: string): Row {
  const out = pass(r, USES.composition, { Limit: r["Name"], Set: set, "Unit Limit": r["Unit Limit"] ?? "" });
  if (sameLimit(shareOf(out), r["Unit Limit"])) out["Unit Limit"] = "";
  const usual = (r["Applies To"] ?? "").trim() === "category" ? r["Name"] : "";
  if ((r["Tier"] ?? "") !== usual) out["Category"] = r["Tier"] ?? "";
  return out;
}

function sameLimit(a: string, b: string | undefined): boolean {
  if (!a || !b) return false;
  return JSON.stringify(readLimits(a, [])) === JSON.stringify(readLimits(b, []));
}

function workedOutFromOut(reference: string | undefined): string {
  const r = (reference ?? "").trim();
  const at = r.lastIndexOf(";");
  return at < 0 ? r : `${r.slice(0, at)}, p. ${r.slice(at + 1)}`;
}
