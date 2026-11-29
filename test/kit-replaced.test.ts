// A magic item taking the place of mundane kit (sweep G11): its Match Key names what it counts as
// ("Sample Shield" counts as Shield), and the game view no longer lists that kit, for a character's
// own items as for a command model's.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Context, Game, Item, Unit } from "../src/items/items";
import { newContext, switchOn } from "../src/context/context";
import { addUnit, armyListsIn, newRoster, toggleItem, viewRoster } from "../src/lists/roster";
import { gameUnits } from "../src/lists/game-view";
import { loadFolder } from "./helpers";
import { readFolder } from "./read-folder";

const BOOK = "forces-of-fantasy/the-empire/";

describe("a magic item replacing kit", () => {
  const files = readFolder(join(__dirname, "fixtures/tow-sample"));
  const units = files[BOOK + "units.csv"];
  const columns = units.split("\n")[0].trim().split(",");
  const row = (cells: Record<string, string>) => columns.map((c) => cells[c] ?? "").join(",");
  files[BOOK + "units.csv"] = units.trimEnd() + "\n" + row({ Package: "Forces of Fantasy", SubPackage: "The Empire of Man", Reference: "Test;1", "Rule Type": "Army List", Unit: "Shield Thane", Type: "Unit", Name: "Shield Thane", Tier: "Characters", M: "4", WS: "5", BS: "4", S: "4", T: "4", W: "2", I: "4", A: "3", Ld: "8", Cost: "50", Equipment: "Hand Weapon;Shield", "Min/Max": "1", "Troop Type": "Regular Infantry (Character)", Slots: "None", "Equipment Options": "Magic Items(;0-25 total)" }) + "\n";
  const { items, problems } = loadFolder(files);
  const tow = items.find((i): i is Game => i.kind === "game")!;
  const context = switchOn(newContext("Test", tow, items), "tow.the-empire", items);
  const base: Item[] = [...items, context];
  const list = armyListsIn(context, base)[0];
  const thane = base.find((i): i is Unit => i.kind === "unit" && i.name === "Shield Thane")!;
  const r0 = addUnit(newRoster("T", context as Context, list, 2000, base), thane, base);
  const unitOf = (r: typeof r0) => gameUnits(viewRoster(r, [...base, r]), [...base, r])[0];

  it("loads", () => expect(problems).toEqual([]));

  it("drops the Shield once the magic shield is taken, and lists the item apart", () => {
    expect(unitOf(r0).equipment.map((e) => e.name)).toEqual(["Hand Weapon", "Shield"]);
    const r = toggleItem(r0, "u1", "options", "Magic Items", "tow.magic-item.sample-shield");
    expect(unitOf(r).equipment.map((e) => e.name)).toEqual(["Hand Weapon"]);
    expect(unitOf(r).items.map((i) => i.name)).toEqual(["Sample Shield"]);
  });
});
