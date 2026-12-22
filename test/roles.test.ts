// Roles from the game (sweep G27): the role names are the game's (game.yaml roles, or command rows of
// Kind role); who may hold one and how many are the composition limits counting it
// ("General[Character]~1~army"). Nothing names a role in the code: the same works for a "Warlord".
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Context, Game, Item, Roster, RosterUnit, Unit } from "../src/items/items";
import { newContext, switchOn } from "../src/context/context";
import { addUnit, armyListsIn, newRoster, toggleRole, viewRoster } from "../src/lists/roster";
import { rolesHeld } from "../src/lists/roles";
import { upgradeItem } from "../src/items/race-dimensions";
import { loadFolder } from "./helpers";
import { readFolder } from "./read-folder";

const BOOK = "forces-of-fantasy/the-empire/";

// The sample with a made-up character, and the game's General renamed when asked.
function files(roleName = "General"): Record<string, string> {
  const sample = readFolder(join(__dirname, "fixtures/tow-sample"));
  const units = sample[BOOK + "units.csv"];
  const columns = units.split("\n")[0].trim().split(",");
  const row = (cells: Record<string, string>) => columns.map((c) => cells[c] ?? "").join(",");
  const thane = row({ Package: "Forces of Fantasy", SubPackage: "The Empire of Man", Reference: "Test;1", "Rule Type": "Army List", Unit: "Thane", Type: "Unit", Name: "Thane", Tier: "Characters", M: "3", WS: "6", BS: "4", S: "4", T: "5", W: "2", I: "3", A: "3", Ld: "9", Cost: "60", Equipment: "Hand Weapon", "Min/Max": "1", "Troop Type": "Heavy Infantry (Character)" });
  const rename = (text: string) => text.replace(/\bGeneral\b(?! of the Empire)/g, roleName);
  return {
    ...sample,
    "game.yaml": rename(sample["game.yaml"]),
    "forces-of-fantasy/composition.csv": rename(sample["forces-of-fantasy/composition.csv"]),
    [BOOK + "units.csv"]: units.trimEnd() + "\n" + thane + "\n",
  };
}

function setUp(roleName?: string) {
  const { items, problems } = loadFolder(files(roleName));
  const tow = items.find((i): i is Game => i.kind === "game")!;
  const context = switchOn(newContext("Test", tow, items), "tow.the-empire", items);
  const base: Item[] = [...items, context];
  const list = armyListsIn(context, base)[0];
  const unit = (name: string) => base.find((i): i is Unit => i.kind === "unit" && i.name === name)!;
  let r = newRoster("T", context as Context, list, 2000, base);
  for (const name of ["Thane", "Thane", "State Missile Troops"]) r = addUnit(r, unit(name), base);
  const view = (x: Roster) => viewRoster(x, [...base, x]);
  return { tow, problems, r, view };
}

describe("roles from the game", () => {
  it("offers the General only to units its limit lets hold it (General[Character]): the characters", () => {
    const { problems, r, view } = setUp();
    expect(problems).toEqual([]);
    expect(view(r).units.map((u) => u.roleChoices.map((c) => c.name))).toEqual([["General"], ["General"], []]);
  });

  it("once it's held as often as allowed, says so on the others", () => {
    const { r, view } = setUp();
    const held = toggleRole(r, "u1", "General");
    const units = view(held).units;
    expect(units[0].roles).toEqual(["General"]);
    expect(units[0].roleChoices[0].full).toBeUndefined();
    expect(units[1].roleChoices[0].full).toBe("The General: 1 taken, at most 1");
    expect(view(held).issues.map((i) => i.message)).not.toContain("The General: 0 taken, needs 1");
    expect(view(toggleRole(held, "u1", "General")).units[0].roles).toEqual([]);
  });

  it("works the same for a game whose role is called something else", () => {
    const { tow, r, view } = setUp("Warlord");
    expect(tow.roles).toContain("Warlord");
    expect(view(r).units[0].roleChoices.map((c) => c.name)).toEqual(["Warlord"]);
    expect(view(toggleRole(r, "u1", "Warlord")).units[1].roleChoices[0].full).toBe("The Warlord: 1 taken, at most 1");
  });

  it("a role's slot taken counts as holding it (Battle Standard Bearer)", () => {
    const ru: RosterUnit = { id: "u1", unit: "x", size: 1, picks: [], slots: ["Battle Standard Bearer"], roles: ["General"] };
    expect(rolesHeld(ru, ["General", "Battle Standard Bearer"])).toEqual(["General", "Battle Standard Bearer"]);
  });

  it("a roster saved with the old General flag reads as holding the role", () => {
    const old = { kind: "roster", units: [{ id: "u1", general: true }, { id: "u2", general: false }] };
    expect(upgradeItem(old).units).toEqual([{ id: "u1", roles: ["General"] }, { id: "u2" }]);
  });
});
