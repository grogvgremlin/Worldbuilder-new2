// Uploads and downloads: files -> items, and items -> files.
// Data structure: rebuild/data-structure.md §0 (in / out), §8 (layout), §9 (in the app).
//
// Upload:   a game or its books as a .zip in the upload layout (game.yaml, book.yaml, army.yaml and
//           the CSVs: src/packages/clean-layout.ts), or a backup (full YAML of stored items).
// Download: a game as a .zip folder or one sheet-YAML file; a package as a workbook or sheet YAML;
//           anything as full YAML. (These are the app's own sheet layout, for reading, not uploading.)

import type { Game, Item, Package } from "../items/items";
import { slug } from "../items/keys";
import { readFullYaml, writeFullYaml } from "../packages/full-yaml";
import * as formats from "../packages/formats";
import { cleanFolderToSheets, isCleanLayout } from "../packages/clean-layout";
import { exportPackage, exportSheets, importSheets } from "../packages/import-export";
import type { GameSheets, TabId } from "../packages/package-sheets";

export type UploadFile = { name: string; bytes: Uint8Array };
export type UploadResult = { items: Item[]; problems: formats.Problem[] };

const NOT_UPLOAD = "the Library uploads a game or its books as a .zip in the upload layout (game.yaml, book.yaml, army.yaml and their CSVs), or a backup (.yaml)";

export async function readUploads(files: UploadFile[], known: Item[]): Promise<UploadResult> {
  const problems: formats.Problem[] = [];
  const folder: formats.Files = {}; // every zip's files together: books in one may need books in another
  const fullItems: Item[] = [];
  for (const file of files) {
    const name = file.name.toLowerCase();
    try {
      if (name.endsWith(".zip")) readZipUpload(await formats.zipToFolder(file.bytes), file.name, folder, problems);
      else if (name.endsWith(".yaml") || name.endsWith(".yml")) readBackup(new TextDecoder().decode(file.bytes), file.name, fullItems, problems);
      else problems.push({ where: file.name, message: NOT_UPLOAD });
    } catch (e) {
      problems.push({ where: file.name, message: (e as Error).message });
    }
  }
  const sheets: GameSheets = Object.keys(folder).length ? cleanFolderToSheets(folder, [...known, ...fullItems], problems) : { packages: [] };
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

// A backup: full YAML of stored items ("items:" at the top).
function readBackup(text: string, fileName: string, fullItems: Item[], problems: formats.Problem[]): void {
  const doc = formats.parseYaml(text, fileName, problems);
  if (!doc) return;
  if (!Array.isArray(doc.items)) {
    problems.push({ where: fileName, message: NOT_UPLOAD });
    return;
  }
  const full = readFullYaml(text);
  fullItems.push(...full.items);
  problems.push(...full.problems.map((message) => ({ where: fileName, message })));
}

// Reads a game folder already split into files (tests and scripts).
export function importFolder(files: formats.Files, known: Item[] = []): UploadResult {
  const problems: formats.Problem[] = [];
  const result = importSheets(formats.folderToSheets(files, problems), known);
  return { items: result.items, problems: [...problems, ...result.problems] };
}

// --- Downloads ----------------------------------------------------------------------------------

export type Download = { fileName: string; type: string; bytes: Uint8Array };

const enc = (text: string) => new TextEncoder().encode(text);
const YAML_TYPE = "application/yaml";
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function gameItems(items: Item[], game: Game): Item[] {
  const keys = new Set(items.filter((i) => i.kind === "package" && i.game === game.shortName).map((p) => p.key));
  return items.filter((i) => i === game || keys.has(i.key) || (i.homePackage !== undefined && keys.has(i.homePackage)));
}

export function downloadGameZip(items: Item[], game: Game): Download {
  const files = formats.sheetsToFolder(exportSheets(gameItems(items, game)));
  return { fileName: `${game.shortName}.zip`, type: "application/zip", bytes: formats.folderToZip(files, game.shortName) };
}

export function downloadGameWorkbook(items: Item[], game: Game): Download {
  return { fileName: `${game.shortName}.xlsx`, type: XLSX_TYPE, bytes: formats.gameToWorkbook(exportSheets(gameItems(items, game))) };
}

export function downloadTabCsv(items: Item[], pkg: Package, tab: TabId): Download {
  const sheet = exportPackage(pkg, new Map(items.map((i) => [i.key, i])));
  return { fileName: `${slug(pkg.name)}-${slug(tab)}.csv`, type: "text/csv", bytes: enc(formats.tabToCsv(sheet, tab)) };
}

export function downloadGameSheetYaml(items: Item[], game: Game): Download {
  return { fileName: `${game.shortName}.yaml`, type: YAML_TYPE, bytes: enc(formats.sheetsToSheetYaml(exportSheets(gameItems(items, game)))) };
}

export function downloadPackageWorkbook(items: Item[], pkg: Package): Download {
  const sheet = exportPackage(pkg, new Map(items.map((i) => [i.key, i])));
  return { fileName: `${slug(pkg.name)}.xlsx`, type: XLSX_TYPE, bytes: formats.packageToWorkbook(sheet) };
}

export function downloadPackageSheetYaml(items: Item[], pkg: Package): Download {
  const sheet = exportPackage(pkg, new Map(items.map((i) => [i.key, i])));
  return { fileName: `${slug(pkg.name)}.yaml`, type: YAML_TYPE, bytes: enc(formats.packageToSheetYaml(sheet)) };
}

export function downloadFullYaml(items: Item[], fileName: string): Download {
  return { fileName, type: YAML_TYPE, bytes: enc(writeFullYaml(items)) };
}
