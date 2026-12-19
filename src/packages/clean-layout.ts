// The upload layout (worldbuilder-data-clean): a game folder of books, read into the in-between shape
// every format converts to (GameSheets), then imported like any other.
//
//   tow/game.yaml                 the game itself
//   tow/app/                      what the app adds (book.yaml kind: app; settings.yaml, races.csv)
//   tow/rulebook/book.yaml        a book: id, title, game, kind, needs; one CSV per kind of thing
//   tow/forces-of-fantasy/the-empire/army.yaml   an army inside a book: its own files
//
// File names say what's in them, the same in every book (FILE_KINDS). Every row ends Book, Page, Notes.
// Rules, weapons, magic items and spells are written in the book's words ("S+2 (charging)",
// "Armour Bane (1)", "Who may take"); an army's units.csv and composition.csv are in the owner's army
// layout (options, slots and limits in the app's notation). Data structure: rebuild/data-structure.md
// §0 and §8; the layout itself: the data repo's README.

import type { Item, Package } from "../items/items";
import { slug } from "../items/keys";
import { readCsv, type Row } from "../sheets/csv";
import { parseYaml, type Files, type Problem } from "./formats";
import type { GameSheets, PackageSheets, TabId } from "./package-sheets";

// --- What a folder holds ------------------------------------------------------------------------

// A book or an army, as its yaml says.
type Book = {
  id: string;
  title: string;
  folder: string; // tow-relative: forces-of-fantasy/the-empire
  kind: string; // rulebook · army book · supplement · journal · faq · house rules · campaign · app · army
  partOf?: string; // an army's book (id)
  needs: string[]; // ids
  info: Record<string, any>;
};

// The book kinds and the package layer each is read into.
const LAYERS: Record<string, Package["layer"]> = {
  rulebook: "core",
  app: "core",
  "army book": "book",
  army: "book",
  supplement: "book",
  journal: "book",
  book: "book",
  faq: "faq",
  "house rules": "house",
  campaign: "campaign",
};

// Each kind of file, and the tab it's read into.
const FILE_KINDS: Record<string, (rows: Row[], c: FileContext) => void> = {
  "special-rules.csv": (rows, c) => c.add("rules", rows.map((r) => ruleRow(r, c))),
  "spell-types.csv": (rows, c) => c.add("rules", rows.map((r) => ({ Rule: r["Spell Type"], Type: "Spell type", "Rules 2": r["Text"], Reference: c.ref(r) }))),
  "troop-types.csv": (rows, c) => troopTypes(rows, c),
  "command.csv": (rows, c) => command(rows, c),
  "weapons.csv": (rows, c) => c.add("equipment", rows.map((r) => weaponRow(r, c))),
  "armour.csv": (rows, c) => c.add("equipment", rows.map((r) => armourRow(r, c))),
  "upgrades.csv": (rows, c) => c.add("equipment", rows.map((r) => ({ Equipment: r["Upgrade"], Type: "unit upgrade", Rules: rulesCell(r["Special Rules"]), "Rules 2": r["Text"], Reference: c.ref(r) }))),
  "allowances.csv": (rows, c) => c.add("equipment", rows.map((r) => ({ Equipment: r["Allowance"], Type: "allowance", Rules: onlyCell(r["Takes"], "; "), "Rules 2": r["Text"], Reference: c.ref(r) }))),
  "magic-items.csv": (rows, c) => c.add("magic items", rows.map((r) => magicItemRow(r, c))),
  "spells.csv": (rows, c) => spells(rows, c),
  "army-building.csv": (rows, c) => armyBuilding(rows, c),
  "races.csv": (rows, c) => c.add("races", rows.map((r) => raceRow(r))),
  "units.csv": (rows, c) => c.add("units", rows.map((r) => armyRow(r, c, "Army List"))),
  "composition.csv": (rows, c) => c.add("composition", rows.map((r) => armyRow(r, c, "Composition"))),
};

// What a file's reader may add to: its package's tabs, a composition set, the game's lists.
type FileContext = {
  book: Book;
  file: string;
  problems: Problem[];
  add: (tab: TabId, rows: Row[]) => void;
  addToSet: (set: string, row: Row) => void;
  troopTypes: string[];
  roles: string[];
  ref: (row: Row) => string; // the row's reference: "<book title>;<page>"
};

// --- Reading a game folder ------------------------------------------------------------------------

// Is this a folder (or zip) in the clean layout? It is when it has a book.yaml or army.yaml.
export function isCleanLayout(files: Files): boolean {
  return Object.keys(files).some((p) => /(^|\/)(book|army)\.yaml$/.test(p));
}

// `known` are the items already on the device: a book uploaded alone finds the books it needs there.
export function cleanFolderToSheets(files: Files, known: Item[], problems: Problem[]): GameSheets {
  const books = readBooks(files, problems);
  const titles = titlesById(books, known);
  const titleOf = (id: string, where: string): string => {
    const title = titles.get(id);
    if (!title) problems.push({ where, message: `no book with the id "${id}" (in this upload or on the device)` });
    return title ?? id;
  };

  const troopTypes: string[] = [];
  const roles: string[] = [];
  const sheets: GameSheets = { packages: [] };
  for (const book of books) {
    const where = yamlPath(book);
    const layer = LAYERS[book.kind];
    if (!layer) problems.push({ where, message: `"${book.kind}" isn't a kind of book the app knows (${Object.keys(LAYERS).join(", ")})` });
    const partOf = book.partOf ? titleOf(book.partOf, where) : undefined;
    const sheet: PackageSheets = {
      folder: book.folder,
      info: compactInfo({
        package: book.title,
        id: book.id,
        game: book.info["game"],
        layer: layer ?? "book",
        "part of": partOf,
        needs: [...(book.partOf ? [book.partOf] : []), ...book.needs].map((id) => titleOf(id, where)),
        reference: book.kind === "app" ? undefined : partOf ?? book.title,
        section: book.kind === "app" ? "App specific" : undefined,
        version: book.info["version"],
        notes: book.info["notes"],
      }),
      tabs: {},
    };
    if (book.kind !== "app" && !book.partOf) sheet.tabs.bibliography = [sourceRow(book)];
    const sets = new Map<string, Row[]>();
    for (const [path, text] of Object.entries(files)) {
      if (folderOf(path) !== book.folder || !path.endsWith(".csv")) continue;
      const name = path.slice(path.lastIndexOf("/") + 1);
      const read = FILE_KINDS[name];
      if (!read) {
        problems.push({ where: path, message: `not a kind of file the app reads (${Object.keys(FILE_KINDS).join(", ")})` });
        continue;
      }
      const rows = readCsv(text).rows;
      checkBookColumn(rows, book, path, problems);
      read(rows, {
        book,
        file: path,
        problems,
        add: (tab, more) => (sheet.tabs[tab] = [...(sheet.tabs[tab] ?? []), ...more]),
        addToSet: (set, row) => sets.set(set, [...(sets.get(set) ?? []), row]),
        troopTypes,
        roles,
        ref: (row) => reference(partOf ?? book.title, row["Page"], book.kind),
      });
    }
    sheets.packages.push(sheet);
    for (const [set, rows] of sets) sheets.packages.push(compositionSet(set, rows, book, layer ?? "book"));
  }

  if (files["game.yaml"] !== undefined) {
    const game = parseYaml(files["game.yaml"], "game.yaml", problems);
    const app = books.find((b) => b.kind === "app");
    const settingsPath = app ? joinPath(app.folder, "settings.yaml") : undefined;
    const settings = settingsPath && files[settingsPath] !== undefined ? parseYaml(files[settingsPath], settingsPath, problems) ?? {} : {};
    // A preset may name books not loaded yet (shown as missing): their ids are kept, without a problem.
    if (game) sheets.game = gameRecord(game, settings, troopTypes, roles, (id) => titleOf(id, "game.yaml"), (id) => titles.get(id) ?? id);
  }
  return sheets;
}

function readBooks(files: Files, problems: Problem[]): Book[] {
  const books: Book[] = [];
  for (const [path, text] of Object.entries(files)) {
    const m = path.match(/(^|\/)(book|army)\.yaml$/);
    if (!m) continue;
    const y = parseYaml(text, path, problems);
    if (!y) continue;
    const isArmy = m[2] === "army";
    const id = String(y["id"] ?? "");
    const title = String(y["title"] ?? "");
    if (!id || !title) {
      problems.push({ where: path, message: "a book needs an id and a title" });
      continue;
    }
    if (isArmy && !y["book"]) problems.push({ where: path, message: "an army needs the id of its book (book: ...)" });
    books.push({
      id,
      title,
      folder: folderOf(path),
      kind: isArmy ? "army" : String(y["kind"] ?? "book"),
      partOf: isArmy ? String(y["book"]) : undefined,
      needs: asList(y["needs"]),
      info: y,
    });
  }
  // Books before their armies, then by folder.
  return books.sort((a, b) => a.folder.localeCompare(b.folder));
}

function titlesById(books: Book[], known: Item[]): Map<string, string> {
  const titles = new Map<string, string>();
  for (const i of known) if (i.kind === "package" && i.bookId) titles.set(i.bookId, i.name);
  for (const b of books) titles.set(b.id, b.title);
  return titles;
}

// A row's Book column says which book it belongs to; in a book's folder it must be that book.
function checkBookColumn(rows: Row[], book: Book, path: string, problems: Problem[]): void {
  rows.forEach((r, i) => {
    const said = (r["Book"] ?? "").trim();
    if (said && said !== book.id) problems.push({ where: `${path} row ${i + 2}`, message: `Book is "${said}", but the file is in ${book.id}'s folder` });
  });
}

function sourceRow(book: Book): Row {
  return {
    Source: book.title,
    Kind: "book",
    By: String(book.info["publisher"] ?? ""),
    Published: book.info["published"] === undefined ? "" : String(book.info["published"]),
    Link: "",
    Notes: "",
  };
}

// A composition set (army-building rows with a Set): its own package, so a list can choose it.
function compositionSet(set: string, rows: Row[], book: Book, layer: Package["layer"]): PackageSheets {
  return { folder: joinPath(book.folder, slug(set)), info: { package: set, game: book.info["game"], layer, reference: book.title }, tabs: { composition: rows } };
}

// --- The game -----------------------------------------------------------------------------------

function gameRecord(y: Record<string, any>, app: Record<string, any>, troopTypes: string[], roles: string[], titleOf: (id: string) => string, titleIfKnown: (id: string) => string): Record<string, unknown> {
  const chars = y["characteristics"] ?? {};
  const extra: Record<string, Record<string, unknown>> = {};
  for (const [name, save] of Object.entries<Record<string, unknown>>(chars["saves"] ?? {})) {
    const { none, ...rest } = save ?? {};
    extra[name] = none === undefined ? rest : { base: none, ...rest };
  }
  const limits = y["limits"] ?? {};
  return compactInfo({
    game: y["name"],
    "short name": y["id"],
    statlines: compactInfo({ model: chars["model"] ?? [], extra: Object.keys(extra).length ? extra : undefined, weapon: chars["weapon"] }),
    bounds: limits["characteristics"] ? compactInfo({ all: limits["characteristics"], applied: limits["applied"] }) : undefined,
    measures: y["measures"],
    categories: y["categories"],
    sections: y["sections"],
    "troop types": troopTypes.length ? troopTypes : y["troop types"],
    roles: roles.length ? roles : y["roles"],
    attachments: y["attachments"],
    "race dimensions": y["race dimensions"],
    core: asList(y["core books"]).map(titleOf),
    "default composition": y["default composition"],
    "bag order": app["bag order"],
    settings: app["settings"],
    presets: Array.isArray(app["presets"]) ? app["presets"].map((p: any) => ({ ...p, books: p.books === undefined ? undefined : asList(p.books).map(titleIfKnown) })) : undefined,
    headings: app["headings"],
    summaries: app["summaries"],
    "bearer types": app["bearer types"],
  });
}

// --- Each kind of file --------------------------------------------------------------------------

// A rule's name as the books print it in its own entry, "Armour Bane (X)", is "Armour Bane" where
// units name it ("Armour Bane(1)").
function ruleRow(r: Row, c: FileContext): Row {
  return { Rule: r["Rule"].trim().replace(/\s*\(([^()]*\bX\b[^()]*)\)$/, ""), Type: r["Category"] ?? "", Rules: r["Effects"] ?? "", "Rules 2": r["Text"] ?? "", Reference: c.ref(r) };
}

function troopTypes(rows: Row[], c: FileContext): void {
  for (const r of rows) c.troopTypes.push(r["Troop Type"].trim(), ...splitList(r["Also Called"]));
}

// Command models, crew and steeds (with a Link Key: what an army's Slots name) and roles. What a
// command model carries (a Standard, a Musician) is equipment of its own, the first time it's named.
function command(rows: Row[], c: FileContext): void {
  const links: Row[] = [];
  const kit: Row[] = [];
  for (const r of rows) {
    const name = r["Command"].trim();
    const carries = splitList(r["Carries"]);
    if ((r["Kind"] ?? "").trim() === "role") c.roles.push(name);
    if (r["Link Key"]?.trim()) links.push({ "Link Key": r["Link Key"].trim(), Name: name, Equipment: carries.map((e) => "+" + e).join(";"), Alias: (r["Kind"] ?? "").trim() === "unit model" ? "" : name, Reference: c.ref(r) });
    for (const e of carries) if (!kit.some((k) => k.Equipment === e)) kit.push({ Equipment: e, Type: "command", "Rules 2": r["Text"] ?? "", Reference: c.ref(r) });
  }
  c.add("common links", links);
  c.add("equipment", kit);
}

function weaponRow(r: Row, c: FileContext): Row {
  return {
    Equipment: r["Weapon"].trim(),
    Profile: r["Profile"] ?? "",
    Type: r["Type"] ?? "",
    R: fromInches(r["Range"]),
    S: strengthCell(r["Strength"]),
    AP: chargingCell(r["AP"]),
    ...modifiers(r["Modifiers"]),
    Rules: joinTerms(rulesCell(r["Special Rules"]), onlyCell(r["Who may take"])),
    Alias: splitList(r["Also Called"]).join(","),
    "Match Key": splitList(r["Counts As"]).join(";"),
    Cost: r["Points"] ?? "",
    "Rules 2": r["Text"] ?? "",
    Reference: c.ref(r),
  };
}

function armourRow(r: Row, c: FileContext): Row {
  const value = (r["Armour Value"] ?? "").trim();
  return {
    Equipment: r["Armour"].trim(),
    Type: "armour",
    Save: value.replace(/\s*to armour value$/, "").replace(/^(\d+)\+$/, "$1"),
    ...modifiers(r["Modifiers"]),
    Rules: joinTerms(rulesCell(r["Special Rules"]), onlyCell(r["Who may take"])),
    "Match Key": splitList(r["Counts As"]).join(";"),
    "Rules 2": r["Text"] ?? "",
    Reference: c.ref(r),
  };
}

function magicItemRow(r: Row, c: FileContext): Row {
  const yes = /^(yes|y|true|x)$/i.test((r["Extremely Common"] ?? "").trim());
  return {
    "Magic Item": r["Magic Item"].trim() + (yes ? "*" : ""),
    Profile: r["Profile"] ?? "",
    Type: r["Type"] ?? "",
    Cost: r["Points"] ?? "",
    Repeats: r["Repeats"] ?? "",
    R: fromInches(r["Range"]),
    S: strengthCell(r["Strength"]),
    AP: chargingCell(r["AP"]),
    ...modifiers(r["Modifiers"]),
    Save: r["Armour Value"] ?? "",
    "Match Key": splitList(r["Counts As"]).join(";"),
    Rules: joinTerms(rulesCell(r["Special Rules"]), onlyCell(r["Who may take"])),
    "Rules 2": r["Text"] ?? "",
    Reference: c.ref(r),
  };
}

// One row per spell, by lore: the spells tab gets each spell once, the lores tab each lore's spells in order.
function spells(rows: Row[], c: FileContext): void {
  const seen = new Set<string>();
  const spellRows: Row[] = [];
  const loreRows: Row[] = [];
  for (const r of rows) {
    const name = r["Spell"].trim();
    if (!seen.has(name)) {
      seen.add(name);
      spellRows.push({ Spell: name, Type: r["Type"] ?? "", "Casting Value": r["Casting Value"] ?? "", Range: fromInches(r["Range"]), Rules: rulesCell(r["Special Rules"]), "Rules 2": r["Text"] ?? "", Reference: c.ref(r) });
    }
    loreRows.push({ Lore: r["Lore"].trim(), Spell: name, Signature: /^signature$/i.test((r["Number"] ?? "").trim()) ? "yes" : "", Group: "", "Rules 2": "", Reference: c.ref(r) });
  }
  c.add("spells", spellRows);
  c.add("lores", loreRows);
}

// Army-building limits: a row's Unit Limit if written; otherwise a category's share of the points
// (Applies To "category", Counts "points"). A row with neither is the book's words only. Rows with a
// Set make a composition set of that name.
function armyBuilding(rows: Row[], c: FileContext): void {
  for (const r of rows) {
    const name = r["Limit"].trim();
    const isCategory = (r["Applies To"] ?? "").trim() === "category";
    const limit = (r["Unit Limit"] ?? "").trim() || (isCategory && (r["Counts"] ?? "").trim() === "points" ? share(r["At Least"], r["At Most"]) : "");
    if (!limit) continue;
    const row: Row = { "Rule Type": "Composition", Type: "Composition", Name: name, Tier: isCategory ? name : "", "Unit Limit": limit.replace(/;\s+/g, ";"), Reference: c.ref(r), Notes: r["Notes"] ?? "" };
    const set = (r["Set"] ?? "").trim();
    if (set) c.addToSet(set, row);
    else c.add("composition", [row]);
  }
}

// "25%", "" -> points~25%-~roster target; "", "50%" -> points~-50%~roster target.
function share(least: string | undefined, most: string | undefined): string {
  const lo = (least ?? "").trim();
  const hi = (most ?? "").trim();
  if (!lo && !hi) return "";
  return `points~${lo}-${hi}~roster target`;
}

function raceRow(r: Row): Row {
  const from = (r["Worked Out From"] ?? "").trim().match(/^(.*?),\s*pp?\.\s*(.+)$/);
  return { ...r, Reference: from ? `${from[1]};${from[2]}` : (r["Worked Out From"] ?? "").trim() };
}

// The owner's army layout: the same columns, less those the folder says (Package, SubPackage, Rule
// Type, Reference: from the book and the Page).
function armyRow(r: Row, c: FileContext, ruleType: string): Row {
  return { ...r, Package: c.book.partOf ? "" : c.book.title, SubPackage: c.book.title, "Rule Type": ruleType, Key: "", Reference: c.ref(r) };
}

// --- Cells: the book's words -> the app's notation --------------------------------------------------

// "Armour Bane (1); Quick Shot" -> "Armour Bane(1);Quick Shot".
function rulesCell(text: string | undefined): string {
  return splitTerms(text ?? "")
    .map((t) => t.replace(/(\S)\s+\(/g, "$1("))
    .join(";");
}

// "Wizard or Regular Infantry" -> "Only(Wizard|Regular Infantry)"; several, "; "-separated, each its own.
// With `within` "; " the whole cell is one list of names (an allowance's Takes).
function onlyCell(text: string | undefined, within?: string): string {
  const cell = (text ?? "").trim();
  if (!cell) return "";
  if (within) return `Only(${cell.split(within).map((s) => s.trim()).filter(Boolean).join("|")})`;
  return splitTerms(cell)
    .map((t) => `Only(${t.split(/\s+or\s+/).map((s) => s.trim()).join("|")})`)
    .join(";");
}

function joinTerms(...cells: string[]): string {
  return cells.filter(Boolean).join(";");
}

// "S+2 (charging)" -> "+2[Only(Charging)]"; "S" stays; "4" stays.
function strengthCell(text: string | undefined): string {
  const cell = chargingCell(text);
  return /^S[+-]\d/.test(cell) ? cell.slice(1) : cell;
}

function chargingCell(text: string | undefined): string {
  return (text ?? "").trim().replace(/\s*\(charging\)$/i, "[Only(Charging)]");
}

// "24in" -> '24"'.
function fromInches(text: string | undefined): string {
  return (text ?? "").trim().replace(/(\d)in\b/g, '$1"');
}

// "M -1; A +1" -> { M: "-1", A: "+1" }.
function modifiers(text: string | undefined): Row {
  const out: Row = {};
  for (const part of splitList(text)) {
    const m = part.match(/^(\w+)\s+(.+)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

// --- Small helpers ------------------------------------------------------------------------------

// Split on ";" outside brackets.
function splitTerms(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of text) {
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth--;
    if (ch === ";" && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((t) => t.trim()).filter(Boolean);
}

function splitList(text: string | undefined): string[] {
  return (text ?? "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
}

function asList(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value.map(String) : [String(value)];
}

function reference(title: string, page: string | undefined, kind: string): string {
  if (kind === "app") return "";
  const p = (page ?? "").trim();
  return p ? `${title};${p}` : title;
}

function folderOf(path: string): string {
  const at = path.lastIndexOf("/");
  return at < 0 ? "" : path.slice(0, at);
}

function joinPath(folder: string, name: string): string {
  return folder ? `${folder}/${name}` : name;
}

function yamlPath(book: Book): string {
  return joinPath(book.folder, book.kind === "army" ? "army.yaml" : "book.yaml");
}

function compactInfo(record: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([, v]) => v !== undefined && v !== null));
}
