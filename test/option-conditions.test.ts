// An option's bare Only(A|B) (sweep G26): a unit name, rule, troop type or label word, any one of which
// will do. Label words come from the game ("label words: {Mounted: Mount}"): Only(Mounted) is met by a
// unit carrying a ~Mount, in its kit or an option taken. The options here are made up for the test.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Context, Game, Item, Unit } from "../src/items/items";
import { newContext, switchOn } from "../src/context/context";
import { addUnit, armyListsIn, newRoster, toggleChoice, viewRoster } from "../src/lists/roster";
import { bareNames, meetsOneOf } from "../src/lists/conditions";
import { cellDifferences, loadFolder, saveFolder } from "./helpers";
import { readFolder } from "./read-folder";
import { readCsv } from "../src/sheets/csv";

const UNITS = "forces-of-fantasy/the-empire/units.csv";
const OPTIONS = "Handguns(replace~Crossbow;+1~pi);Light Armour(add;+1~pi)";
const MORE = ";Lances(add;+4;Only(Mounted));Barded Warhorse~Mount(add;+16);Shield(add;+1~pi;Only(Empire Knights|Detachment));Heavy Armour(add;+2~pi;Only(Duke|Baron))";

describe("bare conditions on options", () => {
  const sample = readFolder(join(__dirname, "fixtures/tow-sample"));
  const files = {
    ...sample,
    "game.yaml": sample["game.yaml"] + "label words: {Mounted: Mount}\n",
    [UNITS]: sample[UNITS].replace(OPTIONS, OPTIONS + MORE),
  };
  const { items, problems } = loadFolder(files);
  const tow = items.find((i): i is Game => i.kind === "game")!;
  const context = switchOn(newContext("Test", tow, items), "tow.the-empire", items);
  const all: Item[] = [...items, context];
  const list = armyListsIn(context, all)[0];
  const missile = all.find((i): i is Unit => i.kind === "unit" && i.name === "State Missile Troops")!;
  const view = (r: ReturnType<typeof newRoster>) => viewRoster(r, [...all, r]);
  const choice = (r: ReturnType<typeof newRoster>, label: string) => view(r).units[0].choices.flatMap((g) => g.choices).find((c) => c.label === label)!;
  const pick = (r: ReturnType<typeof newRoster>, label: string) => {
    const g = view(r).units[0].choices.find((x) => x.choices.some((c) => c.label === label))!;
    return toggleChoice(r, "u1", g, g.choices.find((c) => c.label === label)!);
  };
  const start = () => addUnit(newRoster("Only", context as Context, list, 2000, all), missile, all);

  it("reads the label words and the conditions, and writes them back", () => {
    expect(problems).toEqual([]);
    expect(tow.labelWords).toEqual({ Mounted: "Mount" });
    expect(cellDifferences(files, saveFolder(items), readCsv)).toEqual([]);
  });

  it("a name, rule or troop type: met by any one", () => {
    const r = start();
    expect(choice(r, "Shield").blocked).toBeUndefined(); // it has Detachment
    expect(choice(r, "Heavy Armour").blocked).toBe("only Duke or Baron");
  });

  it("Mounted: blocked on foot, met once a ~Mount is taken, flagged if the mount is taken off", () => {
    let r = start();
    expect(choice(r, "Lances").blocked).toBe("only Mounted");
    r = pick(r, "Barded Warhorse");
    expect(choice(r, "Lances").blocked).toBeUndefined();
    r = pick(r, "Lances");
    expect(view(r).issues.map((i) => i.message)).not.toContain("State Missile Troops: Lances only Mounted");
    r = pick(r, "Barded Warhorse"); // off again
    expect(view(r).issues.map((i) => i.message)).toContain("State Missile Troops: Lances only Mounted");
  });

  it("the check itself is the game's words, not the code's", () => {
    const rider = { name: "Knight", rules: [], labels: ["Mount"] };
    expect(meetsOneOf(["Mounted"], rider, { Mounted: "Mount" })).toBe(true);
    expect(meetsOneOf(["Mounted"], rider, {})).toBe(false); // no label word: just a name
    expect(meetsOneOf(["Ridden"], rider, { Ridden: "Mount" })).toBe(true);
    expect(bareNames("[General]")).toBeNull();
    expect(bareNames("0-1 per Wizard")).toBeNull();
    expect(bareNames("Duke|Baron")).toEqual(["Duke", "Baron"]);
  });
});
