// A game's own stat line (sweep G13): the sheets' stat columns come from game.yaml statlines.model,
// so a game with another stat (here a made-up "Fr") reads it, writes it back and works it out.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Item, Unit } from "../src/items/items";
import { workOutLines } from "../src/rules/lines";
import { cellDifferences, loadFolder, saveFolder } from "./helpers";
import { readFolder } from "./read-folder";
import { readCsv } from "../src/sheets/csv";

const BOOK = "forces-of-fantasy/the-empire/";

// Adds a column after Ld, with a value on the rows named.
function withColumn(csv: string, column: string, values: Record<string, string>, nameColumn: string): string {
  const [head, ...rows] = csv.trimEnd().split("\n");
  const columns = head.trim().split(",");
  const at = columns.indexOf("Ld") + 1;
  const nameAt = columns.indexOf(nameColumn);
  const add = (line: string, value: string) => { const cells = line.trim().split(","); cells.splice(at, 0, value); return cells.join(","); };
  return [add(head, column), ...rows.map((r) => add(r, values[r.split(",")[nameAt]] ?? ""))].join("\n") + "\n";
}

describe("a game's own stat line", () => {
  const files = readFolder(join(__dirname, "fixtures/tow-sample"));
  files["game.yaml"] = files["game.yaml"].replace("model: [M, WS, BS, S, T, W, I, A, Ld]", "model: [M, WS, BS, S, T, W, I, A, Ld, Fr]");
  // The sample's units have no quoted cells with commas before the Ld column, so a split is safe here.
  files["races/races.csv"] = withColumn(files["races/races.csv"], "Fr", { Human: "2" }, "Race");
  files[BOOK + "units.csv"] = withColumn(files[BOOK + "units.csv"], "Fr", { "Empire Knights": "+1" }, "Unit");
  const { items, problems } = loadFolder(files);

  it("reads the stat and writes it back", () => {
    expect(problems).toEqual([]);
    expect(items.find((i) => i.kind === "race-profile" && i.name.startsWith("Human"))).toMatchObject({ stats: { Fr: 2 } });
    expect(cellDifferences(files, saveFolder(items), readCsv)).toEqual([]);
  });

  it("works it out on the unit's line", () => {
    const knights = items.find((i): i is Unit => i.kind === "unit" && i.name === "Empire Knights")!;
    expect(workOutLines(knights, items as Item[])[0].line.Fr).toBe(3);
  });
});
