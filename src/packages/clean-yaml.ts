// YAML in the upload layout, both ways:
//   - each yaml file of a folder (game.yaml, book.yaml, army.yaml, settings.yaml) written readably:
//     short lists on one line, a comment heading the file and its main keys;
//   - the whole folder as one YAML file (a game, or some of its books): each book with its book.yaml
//     and its files' rows, a row as "column: cell" (blank cells left out). The same as the folder, in
//     one file; it uploads the same.
// Layout: the data repo's README.

import YAML from "yaml";
import { readCsv, writeCsv, type Row } from "../sheets/csv";
import type { Files, Problem } from "./formats";
import { FILE_KINDS, fileKind } from "./clean-kinds";
import { columnOrder, folderOf, joinPath } from "./clean-layout";

// --- One yaml file, written readably ------------------------------------------------------------

// What each kind of yaml file says it is, and what its main keys are for.
const HEADERS: Record<string, string> = {
  "game.yaml": " The game itself: what every book for it shares. Not a book; uploaded with any book, or on its own.",
  "book.yaml": " A book: everything it prints is in this folder, one file per kind of thing (files: below).",
  "army.yaml": " An army inside a book: its own files are in this folder.",
  "settings.yaml": " The app's settings for this game: not from any book.",
};

const KEY_NOTES: Record<string, string> = {
  characteristics: " the profile columns, in the book's order; saves are written \"5+\", lower is better",
  limits: " no characteristic outside these, checked on the finished profile",
  categories: " an army list's choices",
  sections: " the books' profile groups",
  "label words": " words an Only(...) may use for \"carries something labelled so\": Only(Mounted) = has a ~Mount, in its kit or options taken",
  contingents: " rosters held in a roster (allies): each kind, the composition set it brings, the main army's rules it leaves out",
  attachments: " units that accompany another (a Detachment with its Regimental Unit)",
  "core books": " loaded with every army, unasked",
  "default composition": " the composition set a new list starts with (a Set in army-building.csv)",
  settings: " what can be changed for a game or a list without code: a default and the choices offered",
  "bag order": " how changes to one value combine, in order",
  presets: " ready-made starts for a new set-up: books by id (\"armies: all\" takes every army in them), composition sets by name",
  headings: " what a column is called when shown",
  needs: " the books (by id) this one needs loaded",
  files: " what each file here holds",
};

export function yamlText(fileName: string, value: Record<string, unknown>): string {
  const doc = new YAML.Document(value, { aliasDuplicateObjects: false });
  YAML.visit(doc, {
    Seq(_, node) {
      if (node.items.every((i) => YAML.isScalar(i))) node.flow = true;
    },
    Map(_, node) {
      const short = node.items.length <= 3 && node.items.every((p) => YAML.isScalar(p.value) && String((p.value as YAML.Scalar).value).length < 30);
      if (short && node !== doc.contents) node.flow = true;
    },
  });
  if (HEADERS[fileName]) doc.commentBefore = HEADERS[fileName];
  if (YAML.isMap(doc.contents)) {
    for (const pair of doc.contents.items) {
      const note = KEY_NOTES[String((pair.key as YAML.Scalar).value)];
      if (note && YAML.isScalar(pair.key)) pair.key.commentBefore = note;
    }
  }
  return doc.toString({ lineWidth: 0, flowCollectionPadding: false });
}

// --- A folder as one YAML file ------------------------------------------------------------------

// A file's key in the one-file form: "weapons.csv" -> "weapons", "army-building.csv" -> "army building".
function keyOf(file: string): string {
  return file.replace(/\.(csv|yaml)$/, "").replace(/-/g, " ");
}

export function folderToYaml(files: Files, about: string): string {
  const doc: Record<string, unknown> = {};
  if (files["game.yaml"] !== undefined) doc["game"] = YAML.parse(files["game.yaml"]);
  const folders = [...new Set(Object.keys(files).filter((p) => /(^|\/)(book|army)\.yaml$/.test(p)).map(folderOf))].sort();
  doc["books"] = folders.map((folder) => {
    const book: Record<string, unknown> = { folder };
    for (const path of Object.keys(files).filter((p) => folderOf(p) === folder).sort(byYamlFirst)) {
      const name = path.slice(path.lastIndexOf("/") + 1);
      if (name.endsWith(".yaml")) book[name === "army.yaml" ? "army" : keyOf(name)] = YAML.parse(files[path]);
      else if (name.endsWith(".csv")) book[keyOf(name)] = readCsv(files[path]).rows.map(rowWithout);
    }
    return book;
  });
  const text = new YAML.Document(doc, { aliasDuplicateObjects: false });
  YAML.visit(text, {
    Seq(_, node) {
      if (node.items.length && node.items.every((i) => YAML.isScalar(i))) node.flow = true;
    },
  });
  text.commentBefore = ` ${about}\n The same as the folder (game.yaml, then each book's book.yaml or army.yaml and files), in one\n file: a row is "column: cell", blank cells left out. It uploads as it is.`;
  return text.toString({ lineWidth: 0 });
}

// The rows' Book column is the book they're in: left out here, put back on upload.
function rowWithout(row: Row): Record<string, string> {
  return Object.fromEntries(Object.entries(row).filter(([c, v]) => c !== "Book" && (v ?? "").trim() !== ""));
}

// The book's yaml first, then its files in the order a book's kinds are read (rules before kit before units).
function byYamlFirst(a: string, b: string): number {
  const rank = (p: string) => (p.endsWith(".yaml") ? -1 : FILE_KINDS.findIndex((k) => k.file === p.slice(p.lastIndexOf("/") + 1)));
  return rank(a) - rank(b) || a.localeCompare(b);
}

// Is this YAML the one-file form (books:, or a game:)? A backup has items: instead.
export function isFolderYaml(doc: Record<string, any>): boolean {
  return Array.isArray(doc["books"]) || (doc["game"] !== undefined && typeof doc["game"] === "object" && !Array.isArray(doc["items"]));
}

export function yamlToFolder(doc: Record<string, any>, where: string, problems: Problem[]): Files {
  const files: Files = {};
  if (doc["game"]) files["game.yaml"] = YAML.stringify(doc["game"], { aliasDuplicateObjects: false });
  for (const [i, book] of (doc["books"] ?? []).entries()) {
    const folder = String(book?.["folder"] ?? "").trim();
    const yamlKey = book?.["army"] !== undefined ? "army" : "book";
    const own = book?.[yamlKey];
    if (!folder || !own || typeof own !== "object") {
      problems.push({ where: `${where}, books ${i + 1}`, message: "each book needs a folder and its book: (or army:) settings" });
      continue;
    }
    files[joinPath(folder, `${yamlKey}.yaml`)] = YAML.stringify(own, { aliasDuplicateObjects: false });
    const id = String(own["id"] ?? "");
    for (const [key, value] of Object.entries(book)) {
      if (key === "folder" || key === yamlKey) continue;
      const csvName = key.replace(/ /g, "-") + ".csv";
      if (Array.isArray(value) && fileKind(csvName)) {
        const rows = value.map((r: Record<string, unknown>) => ({ ...Object.fromEntries(Object.entries(r ?? {}).map(([c, v]) => [c, v === null || v === undefined ? "" : String(v)])), Book: id }));
        files[joinPath(folder, csvName)] = writeCsv({ columns: columnOrder(csvName, rows), rows });
      } else if (value && typeof value === "object" && !Array.isArray(value)) {
        files[joinPath(folder, key.replace(/ /g, "-") + ".yaml")] = YAML.stringify(value, { aliasDuplicateObjects: false });
      } else {
        problems.push({ where: `${where}, ${folder}`, message: `"${key}" isn't a kind of file the app reads` });
      }
    }
  }
  return files;
}
