// The upload layout's cells, both ways: the book's words ("S+2 (charging)", "24in", "Armour Bane (1)",
// "Wizard or Regular Infantry") and the app's notation ("+2[Only(Charging)]", '24"', "Armour Bane(1)",
// "Only(Wizard|Regular Infantry)"). Reading one way and writing back the other gives the same items.
// Used by clean-layout.ts (upload) and clean-write.ts (download). Layout: the data repo's README.

// --- Book's words -> notation -------------------------------------------------------------------

// "Armour Bane (1); Quick Shot" -> "Armour Bane(1);Quick Shot".
export function rulesIn(text: string | undefined): string {
  return splitTerms(text ?? "")
    .map((t) => t.replace(/(\S)\s+\(/g, "$1("))
    .join(";");
}

// "Wizard or Regular Infantry" -> "Only(Wizard|Regular Infantry)"; several, "; "-separated, each its own.
// With `within` "; " the whole cell is one list of names (an allowance's Takes).
export function whoIn(text: string | undefined, within?: string): string {
  const cell = (text ?? "").trim();
  if (!cell) return "";
  if (within) return `Only(${cell.split(within).map((s) => s.trim()).filter(Boolean).join("|")})`;
  return splitTerms(cell)
    .map((t) => `Only(${t.split(/\s+or\s+/).map((s) => s.trim()).join("|")})`)
    .join(";");
}

// "S+2 (charging)" -> "+2[Only(Charging)]"; "S" stays; "4" stays.
export function strengthIn(text: string | undefined): string {
  const cell = chargingIn(text);
  return /^S[+-]\d/.test(cell) ? cell.slice(1) : cell;
}

export function chargingIn(text: string | undefined): string {
  return (text ?? "").trim().replace(/\s*\(charging\)$/i, "[Only(Charging)]");
}

// "24in" -> '24"'.
export function inchesIn(text: string | undefined): string {
  return (text ?? "").trim().replace(/(\d)in\b/g, '$1"');
}

// "M -1; A +1" -> { M: "-1", A: "+1" }.
export function modifiersIn(text: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of splitList(text)) {
    const m = part.match(/^(\w+)\s+(.+)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

// "6+" -> "6"; "+1 to armour value" -> "+1".
export function armourValueIn(text: string | undefined): string {
  return (text ?? "").trim().replace(/\s*to armour value$/, "").replace(/^(\d+)\+$/, "$1");
}

// --- Notation -> book's words -------------------------------------------------------------------

// A Rules cell split into who may take it (the Only terms) and its special rules.
export function rulesOut(cell: string | undefined): { rules: string; who: string } {
  const rules: string[] = [];
  const who: string[] = [];
  for (const t of splitTerms(cell ?? "")) {
    const only = t.match(/^Only\((.*)\)$/);
    if (only && !only[1].includes(";")) who.push(splitTop(only[1], "|").join(" or "));
    else rules.push(t.replace(/(\w)\(/g, "$1 ("));
  }
  return { rules: rules.join("; "), who: who.join("; ") };
}

// "Only(a|b|c)" -> "a; b; c" (an allowance's Takes).
export function takesOut(cell: string | undefined): string {
  const only = (cell ?? "").trim().match(/^Only\((.*)\)$/);
  return only ? splitTop(only[1], "|").join("; ") : (cell ?? "").trim();
}

export function strengthOut(cell: string | undefined): string {
  const c = chargingOut(cell);
  return /^[+-]\d/.test(c) ? "S" + c : c;
}

export function chargingOut(cell: string | undefined): string {
  return (cell ?? "").trim().replace(/\s*\[Only\(Charging\)\]$/, " (charging)");
}

export function inchesOut(cell: string | undefined): string {
  return (cell ?? "").trim().replace(/(\d)"/g, "$1in");
}

// The stat columns with a value, as "M -1; A +1" (all but those `except` names).
export function modifiersOut(row: Record<string, string>, stats: string[], except: string[] = []): string {
  return stats
    .filter((s) => !except.includes(s) && (row[s] ?? "").trim() !== "")
    .map((s) => `${s} ${row[s].trim()}`)
    .join("; ");
}

// "6" -> "6+"; "+1" -> "+1 to armour value"; anything else as it is.
export function armourValueOut(cell: string | undefined): string {
  const c = (cell ?? "").trim();
  if (/^\d+$/.test(c)) return c + "+";
  return /^[+-]\d+$/.test(c) ? c + " to armour value" : c;
}

// "a;b" or "a, b" -> "a; b".
export function listOut(cell: string | undefined, separator: RegExp = /\s*;\s*/): string {
  return (cell ?? "")
    .split(separator)
    .map((s) => s.trim())
    .filter(Boolean)
    .join("; ");
}

// --- References ---------------------------------------------------------------------------------

// A reference cell ("Forces of Fantasy;48") from a row's Page, and its Source when it isn't the book.
export function referenceIn(title: string, page: string | undefined, source?: string): string {
  const from = (source ?? "").trim() || title;
  const p = (page ?? "").trim();
  return p ? `${from};${p}` : from;
}

// A reference cell back into Page, and Source when it names another book than `title`.
export function referenceOut(cell: string | undefined, title: string): { Page: string; Source: string } {
  const c = (cell ?? "").trim();
  const at = c.lastIndexOf(";");
  const source = (at < 0 ? c : c.slice(0, at)).trim();
  const page = at < 0 ? "" : c.slice(at + 1).trim();
  return { Page: page, Source: source && source !== title ? source : "" };
}

// --- Small helpers ------------------------------------------------------------------------------

// Split on ";" outside brackets.
export function splitTerms(text: string): string[] {
  return splitTop(text, ";");
}

// Split on one character outside brackets.
export function splitTop(text: string, on: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of text) {
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth--;
    if (ch === on && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((t) => t.trim()).filter(Boolean);
}

export function splitList(text: string | undefined): string[] {
  return (text ?? "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
}
