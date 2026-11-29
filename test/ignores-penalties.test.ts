// Penalties a unit ignores (owner, 29 Nov: the Bretonnian Warhorse isn't slowed by barding). A rule
// of type "Ignores Armour Penalties", on the unit or its race cell (a tree under Horse), skips the
// stat changes below zero on armour kit: barding's M -1. The armour save it gives still applies.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Context, Game, Item, Unit } from "../src/items/items";
import { newContext, switchOn } from "../src/context/context";
import { workOutLines } from "../src/rules/lines";
import { gameUnits } from "../src/lists/game-view";
import { addUnit, armyListsIn, newRoster, viewRoster } from "../src/lists/roster";
import { cellDifferences, loadFolder, saveFolder } from "./helpers";
import { readFolder } from "./read-folder";
import { readCsv } from "../src/sheets/csv";

const BOOK = "forces-of-fantasy/the-empire/";

function withSteadyHorse(files: Record<string, string>): Record<string, string> {
  return {
    ...files,
    "races/races.csv": files["races/races.csv"].trimEnd() + "\nHorse,Steady,Base,8,3,-,3,-,-,3,1,-,Mount;Steady Steed,Test;1,a made-up tree for tests\n",
    [BOOK + "rules.csv"]: "Rule,Type,Rules,Rules 2,Reference\nSteady Steed,Ignores Armour Penalties,,Made up: barding doesn't slow it.,Test;1\n",
    // The Barded Warhorse moves to the Steady tree (Status, Race, Rank, Tree).
    [BOOK + "units.csv"]: files[BOOK + "units.csv"].replace("Ridden,Horse,,,", "Ridden,Horse,,Steady,"),
  };
}

describe("ignoring armour penalties", () => {
  const plain = loadFolder(readFolder(join(__dirname, "fixtures/tow-sample")));
  const files = withSteadyHorse(readFolder(join(__dirname, "fixtures/tow-sample")));
  const { items, problems } = loadFolder(files);
  const horse = (all: Item[]) => all.find((i): i is Unit => i.kind === "unit" && i.name === "Barded Warhorse")!;

  it("loads and writes back", () => {
    expect(problems).toEqual([]);
    expect(cellDifferences(files, saveFolder(items), readCsv)).toEqual([]);
  });

  it("works out the line without barding's M -1, and says why", () => {
    expect(workOutLines(horse(plain.items), plain.items)[0].line.M).toBe(7);
    const line = workOutLines(horse(items), items)[0];
    expect(line.line.M).toBe(8);
    expect(line.steps).toContain("Barding: penalty ignored (Steady Steed)");
  });

  it("shows the mount's line in the game view without it", () => {
    const tow = items.find((i): i is Game => i.kind === "game")!;
    const context: Context = switchOn(newContext("T", tow, items), "tow.the-empire", items);
    const all: Item[] = [...items, context];
    const knights = all.find((i): i is Unit => i.key === "tow.unit.empire-knights")!;
    const r = addUnit(newRoster("T", context, armyListsIn(context, all)[0], 1000, all), knights, all);
    const roster = r, withRoster = [...all, r];
    const g = gameUnits(viewRoster(roster, withRoster), withRoster)[0];
    expect(g.lines.find((l) => l.name === "Barded Warhorse")!.stats.M).toBe(8);
  });
});
