// The upload layout (worldbuilder-data-clean), both ways: a game folder of books <-> the in-between
// shape every format converts to (GameSheets). Uploads read it; downloads write it, so what's
// downloaded can be uploaded again as it is.
//
//   tow/game.yaml                 the game itself
//   tow/app/                      what the app adds (book.yaml kind: app; settings.yaml, races.csv)
//   tow/rulebook/book.yaml        a book: id, title, game, kind, needs; one CSV per kind of thing
//   tow/forces-of-fantasy/the-empire/army.yaml   an army inside a book: its own files
//
// File names say what's in them, the same in every book (clean-kinds.ts). Every row ends Book, Page,
// Notes. Data structure: rebuild/data-structure.md §0 and §8; the layout itself: the data repo's README.

import { noneIn, noneOut } from "./none-marker";
import type { Item, Package } from "../items/items";
import { slug } from "../items/keys";
import { readCsv, writeCsv, type Row } from "../sheets/csv";
import { parseYaml, type Files, type Problem } from "./formats";
import type { GameSheets, PackageSheets, TabId } from "./package-sheets";
import { FILE_KINDS, LAST_COLUMNS, fileKind, writeTabs } from "./clean-kinds";
import { referenceIn, referenceOut } from "./clean-cells";
import { STATS } from "./sheet-tabs";
import { yamlText } from "./clean-yaml";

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

// --- Reading ------------------------------------------------------------------------------------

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
  const gameYaml = files["game.yaml"] !== undefined ? parseYaml(files["game.yaml"], "game.yaml", problems) : null;
  const stats: string[] = gameYaml?.["characteristics"]?.["model"] ?? STATS;

  const troopTypes: string[] = [];
  const roles: string[] = [];
  const sheets: GameSheets = { packages: [] };
  for (const book of books) {
    const where = yamlPath(book);
    const layer = LAYERS[book.kind];
    if (!layer) problems.push({ where, message: `"${book.kind}" isn't a kind of book the app knows (${Object.keys(LAYERS).join(", ")})` });
    const partOf = book.partOf ? titleOf(book.partOf, where) : undefined;
    const title = partOf ?? book.title; // the book its rows' pages are in
    const sheet: PackageSheets = { folder: book.folder, info: bookInfo(book, layer, partOf, (id) => titleOf(id, where), (id) => titles.get(id) ?? id), tabs: {} };
    const add = (tab: TabId, more: Row[]) => (sheet.tabs[tab] = [...(sheet.tabs[tab] ?? []), ...more]);
    add("bibliography", sourceRows(book));
    add("settings", settingRows(book));
    const sets = new Map<string, Row[]>();
    // Files in the order of their kinds (so a book reads the same whatever order its files come in).
    const paths = Object.keys(files).filter((path) => folderOf(path) === book.folder && path.endsWith(".csv"));
    paths.sort((x, y) => kindOrder(x) - kindOrder(y));
    for (const path of paths) {
      const text = files[path];
      const kind = fileKind(path.slice(path.lastIndexOf("/") + 1));
      if (!kind) {
        problems.push({ where: path, message: `not a kind of file the app reads (${FILE_KINDS.map((k) => k.file).join(", ")})` });
        continue;
      }
      const fileName = path.slice(path.lastIndexOf("/") + 1);
      const rows = readCsv(text).rows.map((r) => noneIn(r, fileName)); // "none" in a based-on row
      checkBookColumn(rows, book, path, problems);
      kind.read(rows, {
        add,
        addToSet: (set, row) => sets.set(set, [...(sets.get(set) ?? []), row]),
        troopTypes,
        roles,
        ref: (row) => referenceIn(title, row["Page"], row["Source"]),
        stats,
      });
    }
    for (const tab of Object.keys(sheet.tabs) as TabId[]) if (sheet.tabs[tab]!.length === 0) delete sheet.tabs[tab];
    sheets.packages.push(sheet);
    for (const [set, rows] of sets) sheets.packages.push(compositionSet(set, rows, book, layer ?? "book"));
  }

  if (gameYaml) {
    const app = books.find((b) => b.kind === "app");
    const settingsPath = app ? joinPath(app.folder, "settings.yaml") : undefined;
    const settings = settingsPath && files[settingsPath] !== undefined ? parseYaml(files[settingsPath], settingsPath, problems) ?? {} : {};
    // A preset may name books not loaded yet (shown as missing): their ids are kept, without a problem.
    sheets.game = gameRecord(gameYaml, settings, troopTypes, roles, (id) => titleOf(id, "game.yaml"), (id) => titles.get(id) ?? id);
  }
  return sheets;
}

function kindOrder(path: string): number {
  const at = FILE_KINDS.findIndex((k) => path.endsWith("/" + k.file) || path === k.file);
  return at < 0 ? FILE_KINDS.length : at;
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
    books.push({ id, title, folder: folderOf(path), kind: isArmy ? "army" : String(y["kind"] ?? "book"), partOf: isArmy ? String(y["book"]) : undefined, needs: asList(y["needs"]), info: y });
  }
  // Books before their armies, then by folder.
  return books.sort((a, b) => a.folder.localeCompare(b.folder));
}

function bookInfo(book: Book, layer: Package["layer"] | undefined, partOf: string | undefined, titleOf: (id: string) => string, titleIfKnown: (id: string) => string): Record<string, unknown> {
  const y = book.info;
  const isApp = book.kind === "app";
  return compactInfo({
    package: book.title,
    id: book.id,
    game: y["game"],
    layer: layer ?? "book",
    "book kind": book.partOf ? undefined : book.kind,
    "part of": partOf,
    needs: [...(book.partOf ? [book.partOf] : []), ...book.needs].map(titleOf),
    // A book an FAQ corrects may not be on the device: it stays as its id, and has no effect until it is.
    corrects: y["corrects"] === undefined ? undefined : asList(y["corrects"]).map(titleIfKnown),
    reference: y["reference"] ?? (isApp ? undefined : partOf ?? book.title),
    section: y["section"] ?? (isApp ? "App specific" : undefined),
    version: y["version"] === undefined ? undefined : String(y["version"]),
    notes: y["notes"],
  });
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

// The book itself as a source (its bibliography entry: every book has one; the app and an army inside a
// book only when their yaml says something of it, as an army's items cite its book) and any other sources.
function sourceRows(book: Book): Row[] {
  const y = book.info;
  const said = ["publisher", "published", "link", "tags"].some((k) => y[k] !== undefined);
  const own: Row[] = said || (book.kind !== "app" && book.kind !== "army") ? [{ Source: book.title, Kind: str(y["source kind"] ?? "book"), By: str(y["publisher"]), Published: str(y["published"]), Link: str(y["link"]), Tags: asList(y["tags"]).join("; "), Notes: str(y["source notes"]) }] : [];
  const more = Array.isArray(y["sources"]) ? y["sources"].map((s: any) => ({ Source: str(s["name"]), Kind: str(s["kind"]), By: str(s["by"]), Published: str(s["published"]), Link: str(s["link"]), Tags: asList(s["tags"]).join("; "), Notes: str(s["notes"]) })) : [];
  return [...own, ...more];
}

// A book's own values for the game's settings ("settings: [{setting, value}]").
function settingRows(book: Book): Row[] {
  const list = book.info["settings"];
  return Array.isArray(list) ? list.map((s: any) => ({ Setting: str(s["setting"]), Value: str(s["value"]), Notes: str(s["notes"]) })) : [];
}

// A composition set (army-building rows with a Set): its own package, so a list can choose it.
// Its key is the set's name ("tow.grand-army"), or "-set" after it where that's its book's own (Battle March).
function compositionSet(set: string, rows: Row[], book: Book, layer: Package["layer"]): PackageSheets {
  const about = book.info["sets"]?.[set] ?? {};
  const own = slug(set) === book.folder.split("/").pop() ? `${slug(set)}-set` : slug(set);
  return {
    folder: joinPath(book.folder, own),
    info: compactInfo({ package: set, game: book.info["game"], layer, "set in": book.title, reference: about["reference"] ?? book.title, notes: about["notes"] }),
    tabs: { composition: rows },
  };
}

// The game (game.yaml) and the app's settings for it (the app's settings.yaml, or game.yaml).
function gameRecord(y: Record<string, any>, app: Record<string, any>, troopTypes: string[], roles: string[], titleOf: (id: string) => string, titleIfKnown: (id: string) => string): Record<string, unknown> {
  const chars = y["characteristics"] ?? {};
  const extra: Record<string, Record<string, unknown>> = {};
  for (const [name, save] of Object.entries<Record<string, unknown>>(chars["saves"] ?? {})) {
    const { none, ...rest } = save ?? {};
    extra[name] = none === undefined ? rest : { base: none, ...rest };
  }
  const limits = y["limits"] ?? {};
  const setting = (name: string) => app[name] ?? y[name];
  const presets = setting("presets");
  return compactInfo({
    game: y["name"],
    "short name": y["id"],
    publisher: y["publisher"],
    statlines: compactInfo({ model: chars["model"] ?? [], extra: Object.keys(extra).length ? extra : undefined, weapon: chars["weapon"] }),
    bounds: limits["characteristics"] ? compactInfo({ all: limits["characteristics"], applied: limits["applied"] }) : undefined,
    measures: y["measures"],
    categories: y["categories"],
    sections: y["sections"],
    "troop types": troopTypes.length ? troopTypes : y["troop types"],
    roles: roles.length ? roles : y["roles"],
    "label words": y["label words"],
    contingents: y["contingents"],
    attachments: y["attachments"],
    "race dimensions": y["race dimensions"],
    core: asList(y["core books"]).map(titleOf),
    "default composition": y["default composition"],
    "bag order": setting("bag order"),
    settings: setting("settings"),
    presets: Array.isArray(presets) ? presets.map((p: any) => ({ ...p, ...presetPackages(p, titleIfKnown) })) : undefined,
    headings: setting("headings"),
    summaries: setting("summaries"),
    "bearer types": setting("bearer types"),
  });
}

// --- Writing ------------------------------------------------------------------------------------

// The in-between shape (exportSheets) as the upload layout's files: what a download gives.
// `known` (the device's items) give the ids of books named but not in the download (an army's book).
export function sheetsToCleanFolder(sheets: GameSheets, known: Item[] = []): Files {
  const files: Files = {};
  const idOf = idsByName(sheets, known);
  // Books by name (a composition set may share its book's name: it never names a folder).
  const isSet = (p: PackageSheets) => typeof p.info["set in"] === "string" && p.info["set in"] !== "";
  const byName = new Map(sheets.packages.filter((p) => !isSet(p)).map((p) => [String(p.info["package"]), p]));

  // Composition sets go back into their book's army-building.csv, each row with its Set.
  const setOf = new Map<Row, string>();
  const setsIn = new Map<string, PackageSheets[]>();
  for (const p of sheets.packages) {
    const book = typeof p.info["set in"] === "string" ? byName.get(p.info["set in"]) : undefined;
    if (!book) continue;
    const bookName = String(book.info["package"]);
    setsIn.set(bookName, [...(setsIn.get(bookName) ?? []), p]);
    for (const r of p.tabs.composition ?? []) setOf.set(r, String(p.info["package"]));
  }
  const inSets = new Set([...setsIn.values()].flat());

  const appBook = sheets.packages.find((p) => isApp(p));
  for (const p of sheets.packages) {
    if (inSets.has(p)) continue;
    const name = String(p.info["package"]);
    const partOf = typeof p.info["part of"] === "string" ? p.info["part of"] : undefined;
    const sets = setsIn.get(name) ?? [];
    const tabs = { ...p.tabs, composition: [...(p.tabs.composition ?? []), ...sets.flatMap((s) => s.tabs.composition ?? [])] };
    const folder = shelved(p, byName);
    const written = writeTabs(tabs, { isArmy: !!partOf, setOf: (r) => setOf.get(r) ?? "", stats: statsOf(sheets) });
    for (const [file, rows] of written) files[joinPath(folder, file)] = csvOf(file, rows.map((r) => noneOut(r, file)), idOf(name), partOf ?? name);
    const withSettings = p === appBook && sheets.game;
    if (withSettings) files[joinPath(folder, "settings.yaml")] = yamlText("settings.yaml", appSettings(sheets.game!, idOf));
    const contents = Object.fromEntries([...written.keys()].map((f) => [f, fileKind(f)?.about ?? ""]));
    if (withSettings) contents["settings.yaml"] = "the app's settings, presets and headings for this game";
    const yamlName = partOf ? "army.yaml" : "book.yaml";
    files[joinPath(folder, yamlName)] = yamlText(yamlName, { ...bookYaml(p, partOf, sets, idOf), files: contents });
  }
  if (sheets.game) files["game.yaml"] = yamlText("game.yaml", gameYaml(sheets, idOf, !appBook));
  return files;
}

// A book's folder: under its section's (arcane-journals/empire-journal) where it has one; an army's in
// its book's. Folders only arrange the files: a book is known by its id, its key by its own folder's name.
function shelved(p: PackageSheets, byName: Map<string, PackageSheets>): string {
  const partOf = typeof p.info["part of"] === "string" ? byName.get(p.info["part of"]) : undefined;
  if (partOf) return joinPath(shelved(partOf, byName), p.folder.split("/").pop()!);
  const section = typeof p.info["section"] === "string" && !isApp(p) ? p.info["section"] : "";
  const own = p.folder.split("/").pop()!;
  return section ? `${slug(section)}/${own}` : own;
}

// Each package's book id: its own, or the game and its folder's name (tow-the-empire).
function idsByName(sheets: GameSheets, known: Item[]): (name: string) => string {
  const ids = new Map<string, string>();
  // A composition set is written into its book's files, so it never names a book (it may share the book's name).
  for (const i of known) if (i.kind === "package" && !i.setIn) ids.set(i.name, i.bookId ?? i.key.replace(".", "-"));
  for (const p of sheets.packages) if (p.info["set in"] === undefined || p.info["set in"] === "") ids.set(String(p.info["package"]), typeof p.info["id"] === "string" ? p.info["id"] : `${p.info["game"]}-${p.folder.split("/").pop()}`);
  return (name) => ids.get(name) ?? name;
}

function isApp(p: PackageSheets): boolean {
  return p.info["book kind"] === "app" || (p.info["book kind"] === undefined && p.info["section"] === "App specific");
}

// A file's rows with Book, Page and Source (when a row's page is in another book), in the kind's column order.
function csvOf(file: string, rows: Row[], id: string, title: string): string {
  const out = rows.map((r) => {
    const { Reference, ...rest } = r;
    const ref = referenceOut(Reference, title);
    return { ...rest, Source: ref.Source, Book: id, Page: ref.Page, Notes: r["Notes"] ?? "" };
  });
  return writeCsv({ columns: columnOrder(file, out), rows: out });
}

// A kind's columns, then any other column a row fills, then Source (if any row has one), Book, Page, Notes.
export function columnOrder(file: string, rows: Row[]): string[] {
  const columns = [...(fileKind(file)?.columns ?? [])];
  const last = [...LAST_COLUMNS, "Source"];
  for (const r of rows) for (const [c, cell] of Object.entries(r)) if (!columns.includes(c) && !last.includes(c) && (cell ?? "") !== "") columns.push(c);
  if (rows.some((r) => (r["Source"] ?? "") !== "")) columns.push("Source");
  return [...columns, ...LAST_COLUMNS];
}

function bookYaml(p: PackageSheets, partOf: string | undefined, sets: PackageSheets[], idOf: (name: string) => string): Record<string, unknown> {
  const i = p.info;
  const name = String(i["package"]);
  const kind = typeof i["book kind"] === "string" ? i["book kind"] : kindFromLayer(p);
  const own = (p.tabs.bibliography ?? []).find((s) => s["Source"] === name);
  const others = (p.tabs.bibliography ?? []).filter((s) => s !== own);
  const usualReference = kind === "app" ? undefined : partOf ?? name;
  const usualSection = kind === "app" && !partOf ? "App specific" : undefined;
  const setAbout = (s: PackageSheets) => compactInfo({ notes: s.info["notes"], reference: s.info["reference"] === name ? undefined : s.info["reference"] });
  return compactInfo({
    id: idOf(name),
    title: name,
    book: partOf ? idOf(partOf) : undefined,
    game: i["game"],
    kind: partOf ? undefined : kind,
    section: i["section"] === usualSection ? undefined : i["section"],
    publisher: own ? own["By"] : undefined,
    "source kind": own && own["Kind"] !== "book" ? own["Kind"] || undefined : undefined,
    published: yearOrText(own?.["Published"]),
    link: own?.["Link"] || undefined,
    tags: tagsOf(own),
    "source notes": own?.["Notes"] || undefined,
    version: i["version"],
    corrects: oneOrList(asList(i["corrects"]).map(idOf)),
    reference: i["reference"] === usualReference ? undefined : i["reference"],
    needs: asList(i["needs"]).filter((n) => n !== partOf).map(idOf),
    notes: i["notes"],
    sets: sets.some((s) => Object.keys(setAbout(s)).length) ? Object.fromEntries(sets.map((s) => [s.info["package"], setAbout(s)])) : undefined,
    sources: others.length ? others.map((s) => compactInfo({ name: s["Source"], kind: s["Kind"] || undefined, by: s["By"] || undefined, published: s["Published"] || undefined, link: s["Link"] || undefined, tags: tagsOf(s), notes: s["Notes"] || undefined })) : undefined,
    settings: p.tabs.settings?.length ? p.tabs.settings.map((s) => compactInfo({ setting: s["Setting"], value: s["Value"], notes: s["Notes"] || undefined })) : undefined,
  });
}

// A package with no book kind (made before book kinds were kept): the usual kind for its layer.
function kindFromLayer(p: PackageSheets): string {
  const layer = String(p.info["layer"] ?? "book");
  if (layer === "core") return p.info["section"] === "App specific" ? "app" : "rulebook";
  return ({ book: "supplement", faq: "faq", house: "house rules", campaign: "campaign" } as Record<string, string>)[layer] ?? "supplement";
}

function gameYaml(sheets: GameSheets, idOf: (name: string) => string, withSettings: boolean): Record<string, unknown> {
  const g = sheets.game!;
  const statlines = (g["statlines"] ?? {}) as Record<string, any>;
  const saves: Record<string, unknown> = {};
  for (const [name, save] of Object.entries<Record<string, unknown>>(statlines["extra"] ?? {})) {
    const { base, ...rest } = save ?? {};
    saves[name] = base === undefined ? rest : { none: base, ...rest };
  }
  const bounds = (g["bounds"] ?? {}) as Record<string, unknown>;
  // Troop types and roles come from the books' files when they're there.
  const hasTroopTypes = sheets.packages.some((p) => (p.tabs["troop types"] ?? []).length > 0);
  const hasRoles = sheets.packages.some((p) => (p.tabs["common links"] ?? []).some((r) => r["Kind"] === "role"));
  return compactInfo({
    id: g["short name"],
    name: g["game"],
    publisher: g["publisher"],
    characteristics: compactInfo({ model: statlines["model"], weapon: statlines["weapon"], saves: Object.keys(saves).length ? saves : undefined }),
    limits: bounds["all"] ? compactInfo({ characteristics: bounds["all"], applied: bounds["applied"] }) : undefined,
    measures: g["measures"],
    categories: g["categories"],
    sections: g["sections"],
    "troop types": hasTroopTypes ? undefined : g["troop types"],
    roles: hasRoles ? undefined : g["roles"],
    "label words": g["label words"],
    contingents: g["contingents"],
    attachments: g["attachments"],
    "race dimensions": g["race dimensions"],
    "core books": asList(g["core"]).map(idOf),
    "default composition": g["default composition"],
    ...(withSettings ? appSettings(g, idOf) : {}),
  });
}

function appSettings(g: Record<string, unknown>, idOf: (name: string) => string): Record<string, unknown> {
  const presets = g["presets"];
  const settings = Array.isArray(g["settings"]) ? g["settings"].map((s: any) => compactInfo({ name: s.name, about: s.about, default: s.default, choices: s.choices })) : undefined;
  return compactInfo({
    settings,
    "bag order": g["bag order"],
    presets: Array.isArray(presets) ? presets.map((p: any) => compactInfo({ ...p, ...presetPackages(p, idOf) })) : undefined,
    headings: g["headings"],
    summaries: g["summaries"],
    "bearer types": g["bearer types"],
  });
}

// A preset's books, FAQs and house rules: ids in the files, titles in the app. (Composition names a set.)
function presetPackages(p: Record<string, unknown>, change: (n: string) => string): Record<string, string[] | undefined> {
  const out: Record<string, string[] | undefined> = {};
  for (const group of ["books", "faqs", "house"]) out[group] = p[group] === undefined ? undefined : asList(p[group]).map(change);
  return out;
}

function statsOf(sheets: GameSheets): string[] {
  const model = (sheets.game?.["statlines"] as Record<string, any> | undefined)?.["model"];
  return Array.isArray(model) && model.length ? model : STATS;
}

// --- Small helpers ------------------------------------------------------------------------------

function asList(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value.map(String) : [String(value)];
}

// One value as itself, several as a list, none as nothing ("corrects: tow-rulebook").
function oneOrList(values: string[]): string | string[] | undefined {
  return values.length === 0 ? undefined : values.length === 1 ? values[0] : values;
}

function str(value: unknown): string {
  return value === undefined || value === null ? "" : String(value);
}

// "2024" back as a number, as a book.yaml writes it.
// A bibliography row's tags ("Empire; Forces of Fantasy") as a list, or nothing.
function tagsOf(row: Row | undefined): string[] | undefined {
  const tags = (row?.["Tags"] ?? "").split(";").map((t) => t.trim()).filter(Boolean);
  return tags.length ? tags : undefined;
}

function yearOrText(text: string | undefined): string | number | undefined {
  if (!text) return undefined;
  return /^\d{4}$/.test(text) ? Number(text) : text;
}

export function folderOf(path: string): string {
  const at = path.lastIndexOf("/");
  return at < 0 ? "" : path.slice(0, at);
}

export function joinPath(folder: string, name: string): string {
  return folder ? `${folder}/${name}` : name;
}

function yamlPath(book: Book): string {
  return joinPath(book.folder, book.kind === "army" ? "army.yaml" : "book.yaml");
}

function compactInfo(record: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([, v]) => v !== undefined && v !== null && v !== ""));
}
