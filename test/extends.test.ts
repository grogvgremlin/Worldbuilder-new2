// A package adding entries to another package's army list (sweep G21): a Regiment of Renown taken as
// Mercenaries in other armies' lists. An Entry row whose Link Key names the target list; its entries
// join that list while the package is switched on, and it isn't offered as a list of its own.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Context, Game, Item, Unit } from "../src/items/items";
import { newContext, switchOn } from "../src/context/context";
import { addUnit, armyListsIn, newRoster, viewRoster } from "../src/lists/roster";
import { cellDifferences, loadFolder, saveFolder } from "./helpers";
import { readFolder } from "./read-folder";
import { readCsv } from "../src/sheets/csv";

describe("entries added to another army list", () => {
  const sample = readFolder(join(__dirname, "fixtures/tow-sample"));
  const header = sample["forces-of-fantasy/the-empire/units.csv"].replace(/\r/g, "").split("\n")[0];
  const cols = header.split(",");
  const row = (cells: Record<string, string>) => cols.map((c) => cells[c] ?? "").join(",");
  const files = {
    ...sample,
    "regiments/package.yaml": "package: Test Regiments\ngame: tow\nlayer: book\nneeds: [Forces of Fantasy]\n",
    "regiments/units.csv": [header,
      row({ Package: "Test Regiments", SubPackage: "Common", "Rule Type": "Army List", Unit: "Test Company", Type: "Unit", Name: "Trooper", M: "3", WS: "4", BS: "3", S: "3", T: "4", W: "1", I: "2", A: "1", Ld: "9", Cost: "14~pi", "Min/Max": "4-", Race: "Human", Reference: "Test;1" })].join("\n") + "\n",
    "regiments/composition.csv": [header,
      row({ Package: "Test Regiments", SubPackage: "Common", "Rule Type": "Composition", Type: "Entry", Unit: "Test Company", "Link Key": "The Empire of Man", Tier: "Mercenaries", Rules: "Mercenaries", Reference: "Test;1" })].join("\n") + "\n",
  };
  const { items, problems } = loadFolder(files);
  const tow = items.find((i): i is Game => i.kind === "game")!;

  it("reads the Link Key as the list it adds to, and writes it back", () => {
    expect(problems).toEqual([]);
    expect(cellDifferences(files, saveFolder(items), readCsv)).toEqual([]);
  });

  it("adds the entry to the target list only while its package is on", () => {
    const off = switchOn(newContext("Off", tow, items), "tow.the-empire", items);
    const on = switchOn(off, "tow.regiments", [...items, off]);
    for (const [context, expected] of [[off, false], [on, true]] as const) {
      const all: Item[] = [...items, context];
      const lists = armyListsIn(context, all);
      expect(lists.map((l) => l.name)).toEqual(["The Empire of Man"]);
      const r = newRoster("R", context as Context, lists[0], 2000, all);
      const view = viewRoster(r, [...all, r]);
      expect(view.armyList?.entries.some((e) => e.unit === "tow.unit.test-company")).toBe(expected);
    }
    const all: Item[] = [...items, on];
    let r = newRoster("R", on as Context, armyListsIn(on, all)[0], 2000, all);
    r = addUnit(r, all.find((i): i is Unit => i.key === "tow.unit.test-company")!, all, "Mercenaries");
    const u = viewRoster(r, [...all, r]).units[0];
    expect(u.category).toBe("Mercenaries");
    expect(u.taken?.rules.map((t) => t.name)).toContain("Mercenaries");
  });
});
