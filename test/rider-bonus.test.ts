// What a mount gives its rider (sweep G9): a mount's "(+1)" cells (a Griffon's T (+1), W (+3)) are
// added to the rider's line in the game view; the mount's own line keeps them as printed.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Context, Game, Item, Roster, Unit } from "../src/items/items";
import { newContext, switchOn } from "../src/context/context";
import { addUnit, armyListsIn, newRoster, updateUnit, viewRoster } from "../src/lists/roster";
import { gameUnits } from "../src/lists/game-view";
import { cellDifferences, loadFolder, saveFolder } from "./helpers";
import { readFolder } from "./read-folder";
import { readCsv } from "../src/sheets/csv";

const BOOK = "forces-of-fantasy/the-empire/";

describe("a mount's bonus to its rider", () => {
  const files = readFolder(join(__dirname, "fixtures/tow-sample"));
  const units = files[BOOK + "units.csv"];
  const columns = units.split("\n")[0].trim().split(",");
  const row = (cells: Record<string, string>) => columns.map((c) => cells[c] ?? "").join(",");
  const common = { Package: "Forces of Fantasy", SubPackage: "The Empire of Man", Reference: "Test;1", "Rule Type": "Army List", Type: "Unit", "Min/Max": "1" };
  files[BOOK + "units.csv"] = units.trimEnd() + "\n" +
    row({ ...common, Unit: "Test Griffon", Name: "Test Griffon", Tier: "Mount", M: "6", WS: "5", S: "5", T: "(+1)", W: "(+3)", I: "5", A: "4", Ld: "7", Cost: "+100" }) + "\n" +
    row({ ...common, Unit: "Test Rider", Name: "Test Rider", Race: "Human", Tree: "Core", Rank: "Base", Tier: "Characters", M: "4", WS: "5", BS: "5", S: "4", T: "4", W: "3", I: "5", A: "3", Ld: "9", Cost: "90", Equipment: "Hand Weapon", "Troop Type": "Regular Infantry (Character)", Slots: "None", "Equipment Options": "Test Griffon~Mount(add;+100)" }) + "\n";
  const { items, problems } = loadFolder(files);
  const tow = items.find((i): i is Game => i.kind === "game")!;
  const context = switchOn(newContext("Test", tow, items), "tow.the-empire", items);
  const base: Item[] = [...items, context];
  const list = armyListsIn(context, base)[0];
  const rider = base.find((i): i is Unit => i.kind === "unit" && i.name === "Test Rider")!;
  const r0 = addUnit(newRoster("T", context as Context, list, 2000, base), rider, base);
  const lines = (r: Roster) => gameUnits(viewRoster(r, [...base, r]), [...base, r])[0].lines;
  const pick = viewRoster(r0, [...base, r0]).units[0].choices.flatMap((g) => g.choices).find((c) => c.name === "Test Griffon")!.pick;

  it("reads (+1) cells and writes them back", () => {
    expect(problems).toEqual([]);
    expect(cellDifferences(files, saveFolder(items), readCsv)).toEqual([]);
  });

  it("adds them to the rider once the mount is taken", () => {
    expect(lines(r0)[0].stats).toMatchObject({ T: 4, W: 3 });
    const mounted = lines(updateUnit(r0, "u1", { picks: [pick] }));
    expect(mounted[0].stats).toMatchObject({ T: 5, W: 6 });
    expect(mounted[1].stats).toMatchObject({ T: { riderChange: 1 }, W: { riderChange: 3 } });
  });
});
