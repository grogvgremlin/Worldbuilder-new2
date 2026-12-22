// Allied contingents (sweep G8; design/army-lists.md §4–5; rulebook pp. 280–281): a roster holds
// contingents, each a roster of its own from an ally's army list, checked against that list. All the
// game's words are data: the allies (allies.csv), the contingent kind and what it leaves out
// (game.yaml contingents), its own limits (a composition set) and how many a list may hold (a limit
// counting the kind). The armies here are made up for the test.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { ArmyList, Context, Game, Item, Roster, Unit } from "../src/items/items";
import { cleanFolderToSheets, sheetsToCleanFolder } from "../src/packages/clean-layout";
import { exportSheets, importSheets } from "../src/packages/import-export";
import { refreshLibrary } from "../src/library/library";
import { newContext, switchOn } from "../src/context/context";
import { addUnit, newRoster, toggleRole, viewRoster } from "../src/lists/roster";
import { newContingent } from "../src/lists/contingents";
import { readFolder } from "./read-folder";

const clean = readFolder(join(__dirname, "fixtures/tow-sample-clean/tow"));
const UNITS_HEAD = clean["forces-of-fantasy/the-empire/units.csv"].split(/\r?\n/)[0];
const columns = UNITS_HEAD.split(",");
const unitRow = (cells: Record<string, string>) => columns.map((c) => cells[c] ?? "").join(",");
const character = (name: string, book: string) => unitRow({ Unit: name, Type: "Unit", Name: name, Tier: "Characters", M: "4", WS: "5", BS: "4", S: "4", T: "4", W: "2", I: "4", A: "3", Ld: "8", Cost: "60", Equipment: "Hand Weapon", "Min/Max": "1", "Troop Type": "Regular Infantry (Character)", Book: book });
const troops = (name: string, book: string) => unitRow({ Unit: name, Type: "Unit", Name: name, Tier: "Core", M: "3", WS: "4", BS: "3", S: "3", T: "4", W: "1", I: "2", A: "1", Ld: "9", Cost: "9~pi", Equipment: "Hand Weapon", "Min/Max": "10-", "Troop Type": "Regular Infantry", Book: book });

const ALLY_HEAD = "Ally,Lists,Attitude,Category,Contingent,Book,Page,Notes";

const files: Record<string, string> = {
  ...clean,
  "game.yaml": clean["game.yaml"] + "contingents:\n  - name: allied contingent\n    set: Allied Contingent\n    leaves out: [The General, Minimum Three Units]\n",
  "rulebook/army-building.csv":
    clean["rulebook/army-building.csv"].trimEnd() + "\n" +
    "Allied General,Allied Contingent,,,,,General[Character]~1~army,,tow-rulebook,280,\n" +
    "Allied units,Allied Contingent,,,,,units[not Character]~1-~army,,tow-rulebook,280,\n" +
    "One allied contingent,Grand Army,,,,,allied contingent~0-1~army,,tow-rulebook,278,\n",
  "forces-of-fantasy/the-empire/units.csv": clean["forces-of-fantasy/the-empire/units.csv"].trimEnd() + "\n" + character("Captain", "tow-the-empire") + "\n",
  "forces-of-fantasy/the-empire/allies.csv": ALLY_HEAD + "\nHill Folk,own,Uneasy Allies,Allies,,tow-the-empire,1,\nHill Folk,built on it,,Allies,,tow-the-empire,1,\n",
  // A made-up ally, and a made-up list built on it (an Army of Infamy: its book needs the ally's).
  "forces-of-fantasy/hill-folk/army.yaml": "id: tow-hill-folk\ntitle: Hill Folk\nbook: tow-forces-of-fantasy\ngame: tow\nneeds: []\n",
  "forces-of-fantasy/hill-folk/units.csv": UNITS_HEAD + "\n" + character("Hill Chief", "tow-hill-folk") + "\n" + troops("Hill Warriors", "tow-hill-folk") + "\n",
  "forces-of-fantasy/hill-host/army.yaml": "id: tow-hill-host\ntitle: Hill Host\nbook: tow-forces-of-fantasy\ngame: tow\nneeds: [tow-hill-folk]\n",
  "forces-of-fantasy/hill-host/composition.csv": UNITS_HEAD + "\n" + unitRow({ Unit: "Hill Chief", Type: "Entry", Tier: "Characters", Book: "tow-hill-host" }) + "\n" + unitRow({ Unit: "Hill Warriors", Type: "Entry", Tier: "Core", Book: "tow-hill-host" }) + "\n",
};

function setUp() {
  const problems: { where: string; message: string }[] = [];
  const read = importSheets(cleanFolderToSheets(files, [], problems));
  const items = refreshLibrary(read.items).items;
  const game = items.find((i): i is Game => i.kind === "game")!;
  let context = newContext("Test", game, items);
  for (const k of ["tow.the-empire", "tow.hill-folk", "tow.hill-host"]) context = switchOn(context, k, items);
  const base: Item[] = [...items, context];
  const list = (name: string) => base.find((i): i is ArmyList => i.kind === "army-list" && i.name === name)!;
  const unit = (name: string) => base.find((i): i is Unit => i.kind === "unit" && i.name === name)!;
  return { problems: [...problems, ...read.problems], items, game, context: context as Context, base, list, unit };
}

describe("allied contingents", () => {
  const { problems, items, game, context, base, list, unit } = setUp();
  const host = () => {
    let r = newRoster("Main", context, list("The Empire of Man"), 2000, base);
    r = toggleRole(addUnit(r, unit("Captain"), base), "u1", "General");
    return r;
  };
  const view = (rosters: Roster[]) => viewRoster(rosters[0], [...base, ...rosters]);

  it("reads allies.csv and the game's contingent kinds, and writes both back", () => {
    expect(problems).toEqual([]);
    expect(game.contingents).toEqual([{ name: "allied contingent", set: "Allied Contingent", leavesOut: ["The General", "Minimum Three Units"] }]);
    const allies = items.filter((i) => i.kind === "ally");
    expect(allies.map((a) => a.kind === "ally" && [a.name, !!a.builtOn, a.attitude, a.category])).toEqual([["Hill Folk", false, "Uneasy Allies", "Allies"], ["Hill Folk", true, undefined, "Allies"]]);
    const back = sheetsToCleanFolder(exportSheets(items), items);
    expect(back["forces-of-fantasy/the-empire/allies.csv"].replace(/\r/g, "")).toBe(files["forces-of-fantasy/the-empire/allies.csv"]);
    expect(back["game.yaml"]).toContain("leaves out: [The General, Minimum Three Units]");
  });

  it("offers the ally's own list, and the lists built on it", () => {
    const v = view([host()]);
    expect(v.allies.map((o) => [o.ally.attitude ?? "trusted", o.lists.map((l) => l.name), o.kind?.name])).toEqual([
      ["Uneasy Allies", ["Hill Folk"], "allied contingent"],
      ["trusted", ["Hill Host"], "allied contingent"],
    ]);
  });

  it("checks the contingent against its own list and its kind's limits, not the main army's", () => {
    const main = host();
    const ally = items.find((i) => i.kind === "ally" && !i.builtOn)!;
    let c = newContingent(main, ally as never, list("Hill Folk"), "allied contingent", base);
    const cv = (x: Roster) => viewRoster(x, [...base, main, x]);
    const messages = (x: Roster) => cv(x).issues.map((i) => i.message);
    // Empty: its own General and a non-character unit needed; the main army's General and three units aren't asked.
    expect(messages(c)).toContain("Allied General: 0 taken, needs 1");
    expect(messages(c).some((m) => m.startsWith("Allied units"))).toBe(true);
    expect(messages(c).some((m) => m.startsWith("The General") || m.startsWith("Minimum Three Units"))).toBe(false);
    c = addUnit(addUnit(c, unit("Hill Chief"), base), unit("Hill Warriors"), base);
    expect(cv(c).units[0].roleChoices.map((r) => r.name)).toEqual(["General"]); // only the character
    c = toggleRole(c, "u1", "General");
    expect(messages(c).filter((m) => m.startsWith("Allied"))).toEqual([]);
  });

  it("counts its points towards the main list's Allies, within the percentage, and shows its issues there", () => {
    const main = host();
    const ally = items.find((i) => i.kind === "ally" && !i.builtOn)!;
    let c = newContingent(main, ally as never, list("Hill Folk"), "allied contingent", base);
    c = toggleRole(addUnit(addUnit(c, unit("Hill Chief"), base), unit("Hill Warriors", ), base), "u1", "General"); // 60 + 90
    const v = view([main, c]);
    expect(v.total).toBe(60 + 150);
    expect(v.contingents.map((x) => [x.roster.name, x.view.total, x.category, x.attitude])).toEqual([["Hill Folk", 150, "Allies", "Uneasy Allies"]]);
    expect(v.categories.find((x) => x.category === "Allies")!.points).toBe(150);
    // Over 25% of 500: the main list's Allies limit says so.
    const small = view([{ ...main, target: 500 }, c]);
    expect(small.issues.map((i) => i.message)).toContain("Allies: 150 pts, up to 25%");
    // The contingent's own issues show on the main list, named.
    const bare = newContingent(main, ally as never, list("Hill Folk"), "allied contingent", base);
    expect(view([main, bare]).issues.map((i) => i.message)).toContain("Hill Folk (allied contingent): Allied General: 0 taken, needs 1");
  });

  it("a limit counting the kind: one allied contingent", () => {
    const main = host();
    const ally = items.find((i) => i.kind === "ally" && !i.builtOn)!;
    const one = newContingent(main, ally as never, list("Hill Folk"), "allied contingent", base);
    const two = newContingent(main, ally as never, list("Hill Folk"), "allied contingent", [...base, one]);
    expect(two.key).not.toBe(one.key);
    expect(view([main, one, two]).issues.map((i) => i.message)).toContain("One allied contingent: 2 allied contingents, at most 1");
    expect(view([main, one]).issues.map((i) => i.message).filter((m) => m.startsWith("One allied"))).toEqual([]);
  });
});
