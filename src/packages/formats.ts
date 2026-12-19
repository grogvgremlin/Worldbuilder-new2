// The app's sheet layout, to and from GameSheets: game.yaml, and per package a package.yaml and one
// CSV per tab (the in-between shape written as files). The tests' fixtures are in it; the app itself
// uploads and downloads the upload layout (clean-layout.ts). Zips, and reading YAML, for both.
// Data structure: rebuild/data-structure.md §0, §8.

import YAML from "yaml";
import { readCsv, writeCsv, type Row } from "../sheets/csv";
import { readZip, writeZip } from "../sheets/zip";
import { TABS, columnsFor, tabByFile, type GameSheets, type PackageSheets } from "./package-sheets";

export type Files = Record<string, string>; // path -> text
export type Problem = { where: string; message: string };

// The settings a package carries, in the order they're written.
const PACKAGE_FIELDS = ["package", "id", "folder", "game", "layer", "book kind", "part of", "set in", "corrects", "version", "section", "reference", "needs", "notes"];

// --- Folder (and zip) ---------------------------------------------------------------------------

export function folderToSheets(files: Files, problems: Problem[]): GameSheets {
  const sheets: GameSheets = { packages: [] };
  if (files["game.yaml"] !== undefined) sheets.game = parseYaml(files["game.yaml"], "game.yaml", problems) ?? undefined;
  const folders = Object.keys(files)
    .filter((p) => p === "package.yaml" || p.endsWith("/package.yaml"))
    .map((p) => p.slice(0, -"package.yaml".length).replace(/\/$/, ""));
  for (const folder of folders) {
    const info = parseYaml(files[join(folder, "package.yaml")], join(folder, "package.yaml"), problems);
    if (!info) continue;
    const pkg: PackageSheets = { folder, info, tabs: {} };
    for (const [path, text] of Object.entries(files)) {
      const at = path.lastIndexOf("/");
      if ((at < 0 ? "" : path.slice(0, at)) !== folder) continue;
      const tab = tabByFile(path.slice(at + 1));
      if (tab) pkg.tabs[tab.id] = readCsv(text).rows;
    }
    sheets.packages.push(pkg);
  }
  return sheets;
}

export function sheetsToFolder(sheets: GameSheets): Files {
  const files: Files = {};
  if (sheets.game) files["game.yaml"] = YAML.stringify(sheets.game);
  for (const pkg of sheets.packages) {
    const info = { ...pkg.info, contents: TABS.filter((t) => pkg.tabs[t.id]).map((t) => t.id) };
    files[join(pkg.folder, "package.yaml")] = YAML.stringify(info);
    for (const tab of TABS) {
      const rows = pkg.tabs[tab.id];
      if (rows) files[join(pkg.folder, tab.file)] = writeCsv({ columns: columnsFor(tab, rows), rows });
    }
  }
  return files;
}

// A zip holds the folder, possibly inside a top folder of its own ("tow/game.yaml").
export async function zipToFolder(bytes: Uint8Array): Promise<Files> {
  const zip = await readZip(bytes);
  const paths = Object.keys(zip).filter((p) => !p.startsWith("__MACOSX/"));
  const anchor = paths.find((p) => p.endsWith("game.yaml")) ?? paths.find((p) => p.endsWith("package.yaml")) ?? "";
  const top = anchor.includes("/") && anchor.endsWith("game.yaml") ? anchor.slice(0, anchor.lastIndexOf("/") + 1) : "";
  const files: Files = {};
  for (const p of paths) if (p.startsWith(top)) files[p.slice(top.length)] = new TextDecoder().decode(zip[p]);
  return files;
}

export function folderToZip(files: Files, topFolder: string): Uint8Array {
  const zip: Record<string, Uint8Array> = {};
  for (const [path, text] of Object.entries(files)) zip[`${topFolder}/${path}`] = new TextEncoder().encode(text);
  return writeZip(zip);
}

// --- Small helpers ------------------------------------------------------------------------------

function join(folder: string, file: string): string {
  return folder === "" ? file : `${folder}/${file}`;
}

// A YAML file as a map, or a problem (a value with a colon needs quotes: "Warhammer: the Old World").
export function parseYaml(text: string, where: string, problems: Problem[]): Record<string, any> | null {
  try {
    const value = YAML.parse(text);
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
    problems.push({ where, message: "expected fields (name: value), found none" });
  } catch (e) {
    problems.push({ where, message: `can't read the YAML (a value with a colon needs quotes): ${(e as Error).message.split("\n")[0]}` });
  }
  return null;
}
