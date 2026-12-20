// "none" in a based-on row: the cell is left blank on purpose, not taken from the basis (owner,
// 20 Dec). In a row with a Based On cell a blank cell means "the basis's", so "none" says "nothing
// here": its field is the row's own, and blank. Read before a row's cells are read (so "none" is
// never read as a rule or a cost); written back where the item's own field is blank.
// Between the file layer and the items, the fields go in a "Left Blank" column (stored field names).
// Build log, 20 Dec.

import type { Row } from "../sheets/csv";

export const NONE = "none";
export const LEFT_BLANK_COLUMN = "Left Blank";
const BASED_ON_COLUMN = "Based On";

// For each file, which stored field each column fills (a field may take two columns: a weapon's
// special rules and who may take it are both its rules).
const FIELD_OF_COLUMN: Record<string, Record<string, string>> = {
  "weapons.csv": { Range: "range", Strength: "stats", AP: "armourPiercing", Modifiers: "stats", "Special Rules": "rules", "Who may take": "rules", "Counts As": "countsAs", Points: "cost", Text: "text" },
  "armour.csv": { "Armour Value": "save", Modifiers: "stats", "Counts As": "countsAs", "Who may take": "rules", "Special Rules": "rules", Text: "text" },
  "upgrades.csv": { "Special Rules": "rules", Text: "text" },
  "magic-items.csv": { Points: "cost", "Extremely Common": "extremelyCommon", Repeats: "repeats", "Who may take": "rules", Range: "range", Strength: "stats", AP: "armourPiercing", Modifiers: "stats", "Armour Value": "save", "Counts As": "countsAs", "Special Rules": "rules", Text: "text" },
  "special-rules.csv": { Category: "ruleType", Effects: "effectsAsWritten", Text: "text" },
  "spells.csv": { Type: "spellType", "Casting Value": "castingValue", Range: "range", "Special Rules": "rules", Text: "text" },
};

// A row as read: its "none" cells blanked, and the fields they fill listed in Left Blank.
export function noneIn(row: Row, file: string): Row {
  const columns = FIELD_OF_COLUMN[file];
  if (!columns || !(row[BASED_ON_COLUMN] ?? "").trim()) return row;
  const out: Row = { ...row };
  const fields: string[] = [];
  for (const [column, field] of Object.entries(columns)) {
    if ((row[column] ?? "").trim().toLowerCase() !== NONE) continue;
    out[column] = "";
    if (!fields.includes(field)) fields.push(field);
  }
  if (fields.length) out[LEFT_BLANK_COLUMN] = fields.join("; ");
  return out;
}

// A row as written: the columns of its Left Blank fields say "none" (where nothing else filled them).
export function noneOut(row: Row, file: string): Row {
  const fields = (row[LEFT_BLANK_COLUMN] ?? "").split(";").map((f) => f.trim()).filter(Boolean);
  if (fields.length === 0) return row;
  const { [LEFT_BLANK_COLUMN]: _, ...out } = row;
  for (const [column, field] of Object.entries(FIELD_OF_COLUMN[file] ?? {})) if (fields.includes(field) && !(out[column] ?? "").trim()) out[column] = NONE;
  return out;
}
