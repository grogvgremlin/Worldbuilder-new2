// Options that exclude one another (sweep F4; the book's "Or:" between groups of options, e.g.
// Peasant Bowmen: stakes and braziers, or Skirmishers): Excludes(A|B) on an option, by name, across
// the equipment and rules options cells.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Context, Game, Item, Unit } from "../src/items/items";
import { newContext, switchOn } from "../src/context/context";
import { addUnit, armyListsIn, newRoster, toggleChoice, viewRoster } from "../src/lists/roster";
import { cellDifferences, loadFolder, saveFolder } from "./helpers";
import { readFolder } from "./read-folder";
import { readCsv } from "../src/sheets/csv";

const UNITS = "forces-of-fantasy/the-empire/units.csv";

describe("options that exclude one another", () => {
  const sample = readFolder(join(__dirname, "fixtures/tow-sample"));
  // Light Armour can't be taken with Drilled (made up for the test).
  const files = { ...sample, [UNITS]: sample[UNITS].replace("Light Armour(add;+1~pi),Forces of Fantasy;58", "Light Armour(add;+1~pi;Excludes(Drilled)),Forces of Fantasy;58") };
  const { items, problems } = loadFolder(files);
  const tow = items.find((i): i is Game => i.kind === "game")!;
  const context = switchOn(newContext("Test", tow, items), "tow.the-empire", items);
  const all: Item[] = [...items, context];
  const list = armyListsIn(context, all)[0];
  const missile = all.find((i): i is Unit => i.kind === "unit" && i.name === "State Missile Troops")!;
  const pick = (r: ReturnType<typeof newRoster>, label: string) => {
    const g = viewRoster(r, [...all, r]).units[0].choices.find((x) => x.choices.some((c) => c.label === label))!;
    return toggleChoice(r, "u1", g, g.choices.find((c) => c.label === label)!);
  };
  const choice = (r: ReturnType<typeof newRoster>, label: string) => viewRoster(r, [...all, r]).units[0].choices.flatMap((g) => g.choices).find((c) => c.label === label)!;

  it("reads Excludes and writes it back", () => {
    expect(problems).toEqual([]);
    expect(cellDifferences(files, saveFolder(items), readCsv)).toEqual([]);
  });

  it("blocks the other once one is taken, and flags both taken", () => {
    let r = addUnit(newRoster("Ex", context as Context, list, 1000, all), missile, all);
    r = pick(r, "Light Armour");
    expect(choice(r, "Drilled").blocked).toBe("not with Light Armour");
    r = pick(r, "Drilled");
    expect(viewRoster(r, [...all, r]).issues.map((i) => i.message)).toContain("State Missile Troops: Light Armour can't be taken with Drilled");
  });
});
