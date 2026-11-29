// Two filter fields (sweep G24, G17; rebuild/sweep-log.md §9): "General" (the unit holds the General
// role: "Settra must be the General" is units[Unit(Settra); not General]~0~army) and, for magic-item
// limits, "Named bearer" (a named character may carry more than one item of a kind:
// talisman[not Named bearer]~0-1~bearer).
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Context, Game, Item, Roster, Unit } from "../src/items/items";
import { newContext, switchOn } from "../src/context/context";
import { addUnit, armyListsIn, itemChoices, newRoster, toggleItem, updateUnit, viewRoster } from "../src/lists/roster";
import { loadFolder } from "./helpers";
import { readFolder } from "./read-folder";

const BOOK = "forces-of-fantasy/the-empire/";

function withNamed(files: Record<string, string>): Record<string, string> {
  const units = files[BOOK + "units.csv"];
  const columns = units.split("\n")[0].trim().split(",");
  const row = (cells: Record<string, string>) => columns.map((c) => cells[c] ?? "").join(",");
  const common = { Package: "Forces of Fantasy", SubPackage: "The Empire of Man", Reference: "Test;1" };
  const thane = (name: string, troopType: string) =>
    row({ ...common, "Rule Type": "Army List", Unit: name, Type: "Unit", Name: name, Tier: "Characters", M: "3", WS: "6", BS: "4", S: "4", T: "5", W: "2", I: "3", A: "3", Ld: "9", Cost: "60", Equipment: "Hand Weapon", "Min/Max": "1", "Troop Type": troopType, Slots: "None", "Equipment Options": "Test Charms(;0-75 total)" });
  return {
    ...files,
    [BOOK + "magic-items.csv"]: files[BOOK + "magic-items.csv"].trimEnd() + "\n" +
      "Test Charm One,test charm,,,,,,,,,,,,,,,,10,Test;1\n" +
      "Test Charm Two,test charm,,,,,,,,,,,,,,,,10,Test;1\n",
    [BOOK + "equipment.csv"]: files[BOOK + "equipment.csv"].trimEnd() + "\nTest Charms,,,,,,,,,,,,Only(test charm),,charms for tests,allowance,,,,Test;1\n",
    [BOOK + "units.csv"]: units.trimEnd() + "\n" + thane("Plain Thane", "Heavy Infantry (Character)") + "\n" + thane("Named Thane", "Heavy Infantry (Named Character)") + "\n",
    [BOOK + "composition.csv"]: files[BOOK + "composition.csv"].trimEnd() + "\n" +
      row({ ...common, "Rule Type": "Composition", Type: "Composition", Name: "One charm each", "Unit Limit": "test charm[not Named bearer]~0-1~bearer" }) + "\n" +
      row({ ...common, "Rule Type": "Composition", Type: "Composition", Name: "Must lead", "Unit Limit": "units[Unit(Named Thane);not General]~0~army" }) + "\n",
  };
}

describe("General and Named bearer filters", () => {
  const { items, problems } = loadFolder(withNamed(readFolder(join(__dirname, "fixtures/tow-sample"))));
  const tow = items.find((i): i is Game => i.kind === "game")!;
  const context = switchOn(newContext("Test", tow, items), "tow.the-empire", items);
  const base: Item[] = [...items, context];
  const list = armyListsIn(context, base)[0];
  const unit = (name: string) => base.find((i): i is Unit => i.kind === "unit" && i.name === name)!;
  const all = (r: Roster) => [...base, r];
  const ONE = "tow.magic-item.test-charm-one";
  const TWO = "tow.magic-item.test-charm-two";
  const second = (r: Roster) => itemChoices(r, all(r), "u1", "options", "Test Charms").find((c) => c.item.key === TWO)!;
  const withOne = (name: string) => toggleItem(addUnit(newRoster("T", context as Context, list, 2000, base), unit(name), base), "u1", "options", "Test Charms", ONE);

  it("loads", () => expect(problems).toEqual([]));

  it("holds an ordinary bearer to one item of the kind", () => {
    expect(second(withOne("Plain Thane")).why).toBe("One charm each: test charm 2 taken by one bearer, at most 1");
  });

  it("lets a named character carry more than one", () => {
    expect(second(withOne("Named Thane")).why).toBeUndefined();
  });

  it("flags a unit that must be the General until it is", () => {
    let r = withOne("Named Thane");
    expect(viewRoster(r, all(r)).issues.map((i) => JSON.stringify(i)).join("\n")).toMatch(/Must lead/);
    r = updateUnit(r, "u1", { general: true });
    expect(viewRoster(r, all(r)).issues.map((i) => JSON.stringify(i)).join("\n")).not.toMatch(/Must lead/);
  });
});

// An option only this kind of unit may take (sweep G23): Only([filter]) on the option, "Brayhorn (General only)".
describe("an option with Only([filter])", () => {
  const base0 = readFolder(join(__dirname, "fixtures/tow-sample"));
  const units = base0[BOOK + "units.csv"];
  const columns = units.split("\n")[0].trim().split(",");
  const row = (cells: Record<string, string>) => columns.map((c) => cells[c] ?? "").join(",");
  const files = {
    ...base0,
    [BOOK + "units.csv"]: units.trimEnd() + "\n" + row({ Package: "Forces of Fantasy", SubPackage: "The Empire of Man", Reference: "Test;1", "Rule Type": "Army List", Unit: "Horn Thane", Type: "Unit", Name: "Horn Thane", Tier: "Characters", M: "3", WS: "6", BS: "4", S: "4", T: "5", W: "2", I: "3", A: "3", Ld: "9", Cost: "60", Equipment: "Hand Weapon", "Min/Max": "1", "Troop Type": "Heavy Infantry (Character)", Slots: "None", "Equipment Options": "Test Horn(add;10;Only([General]))" }) + "\n",
  };
  const { items, problems } = loadFolder(files);
  const tow = items.find((i): i is Game => i.kind === "game")!;
  const context = switchOn(newContext("Test", tow, items), "tow.the-empire", items);
  const base: Item[] = [...items, context];
  const list = armyListsIn(context, base)[0];
  const thane = base.find((i): i is Unit => i.kind === "unit" && i.name === "Horn Thane")!;
  const r0 = addUnit(newRoster("T", context as Context, list, 2000, base), thane, base);
  const horn = (r: Roster) => viewRoster(r, [...base, r]).units[0].choices.flatMap((g) => g.choices).find((c) => c.name === "Test Horn")!;
  const issues = (r: Roster) => viewRoster(r, [...base, r]).issues.map((i) => i.message).join("\n");

  it("loads and writes back", () => expect(problems).toEqual([]));

  it("blocks the option until the unit is the General", () => {
    expect(horn(r0).blocked).toBe("only if General");
    expect(horn(updateUnit(r0, "u1", { general: true })).blocked).toBeUndefined();
  });

  it("flags it if taken and the unit stops being the General", () => {
    const r = updateUnit(r0, "u1", { picks: [horn(r0).pick] });
    expect(issues(r)).toMatch(/Test Horn only if General/);
    expect(issues(updateUnit(r, "u1", { general: true }))).not.toMatch(/Test Horn/);
  });
});
