// Uploads and downloads: files -> items, and items -> files. Both use the upload layout
// (src/packages/clean-layout.ts), so whatever is downloaded can be uploaded again as it is.
// Data structure: rebuild/data-structure.md §0 (in / out), §8 (layout), §9 (in the app).
//
// Upload:   a game or its books as a .zip of the folder; the same as one .yaml file (books:); a single
//           file of a book (units.csv …: its Book column says which book, already on the device);
//           or a backup (full YAML of stored items: items:).
// Download: a game, or a book with its armies, as a .zip or one .yaml; a book's file as a .csv; anything
//           as a backup (full YAML).

import type { Game, Item, Package } from "../items/items";
import { readCsv } from "../sheets/csv";
import { readFullYaml, writeFullYaml } from "../packages/full-yaml";
import * as formats from "../packages/formats";
import { cleanFolderToSheets, isCleanLayout, sheetsToCleanFolder } from "../packages/clean-layout";
import { fileKindOfName } from "../packages/clean-kinds";
import { folderToYaml, isFolderYaml, yamlToFolder } from "../packages/clean-yaml";
import { exportSheets, importSheets } from "../packages/import-export";

export type UploadFile = { name: string; bytes: Uint8Array };
export type UploadResult = { items: Item[]; problems: formats.Problem[] };

const NOT_UPLOAD = "the Library uploads a game or its books as a .zip in the upload layout (game.yaml, book.yaml, army.yaml and their CSVs), the same as one .yaml file, one of a book's files (.csv), or a backup (.yaml)";

export async function readUploads(files: UploadFile[], known: Item[]): Promise<UploadResult> {
  const problems: formats.Problem[] = [];
  const folder: formats.Files = {}; // every upload's files together: books in one may need books in another
  const fullItems: Item[] = [];
  const singles: { name: string; text: string }[] = [];
  for (const file of files) {
    const name = file.name.toLowerCase();
    const text = () => new TextDecoder().decode(file.bytes);
    try {
      if (name.endsWith(".zip")) readZipUpload(await formats.zipToFolder(file.bytes), file.name, folder, problems);
      else if (name.endsWith(".yaml") || name.endsWith(".yml")) readYamlUpload(text(), file.name, folder, fullItems, problems);
      else if (name.endsWith(".csv")) singles.push({ name: file.name, text: text() });
      else problems.push({ where: file.name, message: NOT_UPLOAD });
    } catch (e) {
      problems.push({ where: file.name, message: (e as Error).message });
    }
  }
  for (const single of singles) placeSingleFile(single.name, single.text, folder, known, problems);
  const sheets = Object.keys(folder).length ? cleanFolderToSheets(folder, [...known, ...fullItems], problems) : { packages: [] };
  const imported = importSheets(sheets, [...known, ...fullItems]);
  return { items: [...fullItems, ...imported.items], problems: [...problems, ...imported.problems] };
}

function readZipUpload(files: formats.Files, fileName: string, into: formats.Files, problems: formats.Problem[]): void {
  if (!isCleanLayout(files)) {
    const old = Object.keys(files).some((p) => p.endsWith("package.yaml"));
    problems.push({ where: fileName, message: old ? "this is the old layout (package.yaml): the Library now reads the upload layout (book.yaml)" : NOT_UPLOAD });
    return;
  }
  Object.assign(into, files);
}

// A .yaml file: the folder in one file (books:), or a backup (items:).
function readYamlUpload(text: string, fileName: string, into: formats.Files, fullItems: Item[], problems: formats.Problem[]): void {
  const doc = formats.parseYaml(text, fileName, problems);
  if (!doc) return;
  if (Array.isArray(doc.items)) {
    const full = readFullYaml(text);
    fullItems.push(...full.items);
    problems.push(...full.problems.map((message) => ({ where: fileName, message })));
  } else if (isFolderYaml(doc)) Object.assign(into, yamlToFolder(doc, fileName, problems));
  else problems.push({ where: fileName, message: NOT_UPLOAD });
}

// One file of a book (units.csv, or the-empire-units.csv as downloaded): its rows' Book column names
// the book. The book comes from this upload if it's in it, else from the device; the file replaces
// the book's file of that kind, and the whole book is read again (planned and reviewed as any upload).
function placeSingleFile(fileName: string, text: string, folder: formats.Files, known: Item[], problems: formats.Problem[]): void {
  const kind = fileKindOfName(fileName);
  if (!kind) {
    problems.push({ where: fileName, message: `not a kind of file the app reads: name it as its kind (units.csv, weapons.csv …)` });
    return;
  }
  const ids = [...new Set(readCsv(text).rows.map((r) => (r["Book"] ?? "").trim()).filter(Boolean))];
  if (ids.length !== 1) {
    problems.push({ where: fileName, message: ids.length ? `rows from more than one book (${ids.join(", ")}): upload a book's files one book at a time` : "the Book column is empty: it says which book the rows belong to" });
    return;
  }
  const at = bookFolderIn(folder, ids[0]) ?? addBookFromDevice(ids[0], folder, known);
  if (at === undefined) {
    problems.push({ where: fileName, message: `no book with the id "${ids[0]}" in this upload or on the device` });
    return;
  }
  folder[at ? `${at}/${kind.file}` : kind.file] = text;
}

// The folder of a book (by id) already in the upload.
function bookFolderIn(folder: formats.Files, id: string): string | undefined {
  for (const [path, text] of Object.entries(folder)) {
    const m = path.match(/^(?:(.*)\/)?(book|army)\.yaml$/);
    if (m && formats.parseYaml(text, path, [])?.["id"] === id) return m[1] ?? "";
  }
  return undefined;
}

// A book on the device written into the upload's folder (as a download would), so one of its files can be replaced.
function addBookFromDevice(id: string, folder: formats.Files, known: Item[]): string | undefined {
  const pkg = known.find((i): i is Package => i.kind === "package" && i.bookId === id);
  if (!pkg) return undefined;
  const sets = known.filter((i): i is Package => i.kind === "package" && i.setIn === pkg.key);
  const files = sheetsToCleanFolder(exportSheets(known, [pkg.key, ...sets.map((s) => s.key)]), known);
  Object.assign(folder, files);
  return bookFolderIn(files, id);
}

// A package's book id (its own, or as a download names it).
function idOf(pkg: Package): string {
  return pkg.bookId ?? pkg.key.replace(".", "-");
}

// --- Downloads ----------------------------------------------------------------------------------

export type Download = { fileName: string; type: string; bytes: Uint8Array };

const enc = (text: string) => new TextEncoder().encode(text);
const YAML_TYPE = "application/yaml";

export function gameItems(items: Item[], game: Game): Item[] {
  const keys = new Set(items.filter((i) => i.kind === "package" && i.game === game.shortName).map((p) => p.key));
  return items.filter((i) => i === game || keys.has(i.key) || (i.homePackage !== undefined && keys.has(i.homePackage)));
}

// A whole game: game.yaml and every book.
export function gameFolder(items: Item[], game: Game): formats.Files {
  return sheetsToCleanFolder(exportSheets(gameItems(items, game)), items);
}

// A book, with its armies (and theirs) and its composition sets.
export function bookFolder(items: Item[], pkg: Package): formats.Files {
  const packages = items.filter((i): i is Package => i.kind === "package");
  const keys = [pkg.key];
  for (let i = 0; i < keys.length; i++) for (const p of packages) if ((p.partOf === keys[i] || p.setIn === keys[i]) && !keys.includes(p.key)) keys.push(p.key);
  return sheetsToCleanFolder(exportSheets(items, keys), items);
}

export function downloadGameZip(items: Item[], game: Game): Download {
  return { fileName: `${game.shortName}.zip`, type: "application/zip", bytes: formats.folderToZip(gameFolder(items, game), game.shortName) };
}

export function downloadGameYaml(items: Item[], game: Game): Download {
  return { fileName: `${game.shortName}.yaml`, type: YAML_TYPE, bytes: enc(folderToYaml(gameFolder(items, game), `${game.name}: the game and every book on this device.`)) };
}

export function downloadBookZip(items: Item[], pkg: Package): Download {
  return { fileName: `${folderName(pkg)}.zip`, type: "application/zip", bytes: formats.folderToZip(bookFolder(items, pkg), pkg.game) };
}

export function downloadBookYaml(items: Item[], pkg: Package): Download {
  return { fileName: `${folderName(pkg)}.yaml`, type: YAML_TYPE, bytes: enc(folderToYaml(bookFolder(items, pkg), `${pkg.name}${pkg.bookId ? ` (${pkg.bookId})` : ""}.`)) };
}

// A book's download is named for its folder (the-empire, orc-and-goblin-tribes), as its files are.
function folderName(pkg: Package): string {
  return pkg.key.split(".").pop()!;
}

// One file of a book (its own folder only, not its armies'), named for the book: the-empire-units.csv.
export function bookFiles(items: Item[], pkg: Package): string[] {
  const files = bookFolder(items, pkg);
  const folder = bookFolderIn(files, idOf(pkg)) ?? "";
  return Object.keys(files)
    .filter((p) => p.endsWith(".csv") && p.slice(0, p.lastIndexOf("/")) === folder)
    .map((p) => p.slice(p.lastIndexOf("/") + 1));
}

export function downloadBookFile(items: Item[], pkg: Package, file: string): Download {
  const files = bookFolder(items, pkg);
  const folder = bookFolderIn(files, idOf(pkg)) ?? "";
  const text = files[folder ? `${folder}/${file}` : file] ?? "";
  return { fileName: `${folder.split("/").pop()}-${file}`, type: "text/csv", bytes: enc(text) };
}

export function downloadFullYaml(items: Item[], fileName: string): Download {
  return { fileName, type: YAML_TYPE, bytes: enc(writeFullYaml(items)) };
}
