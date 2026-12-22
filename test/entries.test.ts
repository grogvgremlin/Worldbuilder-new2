// Army list entries (sweep F1, F2; Arcane Journal Armies of Infamy, Dwarfs' "0-1 Rangers as Core"):
// an Entry row on the Composition tab makes a unit (any book's) an entry in a category, with limits of
// its own and rules it gives; a unit may be an entry more than once, and a roster unit remembers the
// category it was taken in. A category's points limit written in the army list replaces the
// composition set's for that category.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { ArmyList, Context, Game, Item, Unit } from "../src/items/items";
import { newContext, switchOn } from "../src/context/context";
import { addUnit, armyListsIn, entryId, newRoster, toggleRole, updateUnit, viewRoster } from "../src/lists/roster";
import { cellDifferences, loadFolder, saveFolder } from "./helpers";
import { readFolder } from "./read-folder";
import { readCsv } from "../src/sheets/csv";

const COMPOSITION = "forces-of-fantasy/the-empire/composition.csv";

function withEntries(files: Record<string, string>): Record<string, string> {
  const columns = files[COMPOSITION].split("\n")[0].trim().split(",");
  const row = (cells: Record<string, string>) => columns.map((c) => (cells[c] ?? "").includes(",") ? `"${cells[c]}"` : cells[c] ?? "").join(",");
  const common = { Package: "Forces of Fantasy", SubPackage: "The Empire of Man", "Rule Type": "Composition", Reference: "Test;1" };
  return {
    ...files,
    [COMPOSITION]: files[COMPOSITION].trimEnd() + "\n" +
      row({ ...common, Type: "Composition", Name: "Special in this list", Tier: "Special", "Unit Limit": "points~-33%~roster target" }) + "\n" +
      row({ ...common, Type: "Entry", Unit: "State Missile Troops", Tier: "Special", "Unit Limit": "unit~0-1~army", Rules: "Stubborn" }) + "\n" +
      row({ ...common, Type: "Entry", Unit: "Empire Knights", Tier: "Special", Rules: "Only(General[Unit(State Missile Troops)])" }) + "\n",
  };
}

describe("army list entries", () => {
  const files = withEntries(readFolder(join(__dirname, "fixtures/tow-sample")));
  const { items, problems } = loadFolder(files);
  const tow = items.find((i): i is Game => i.kind === "game")!;
  const context = switchOn(newContext("Test", tow, items), "tow.the-empire", items);
  const all: Item[] = [...items, context];
  const list = armyListsIn(context, all)[0] as ArmyList;
  const missile = all.find((i): i is Unit => i.kind === "unit" && i.name === "State Missile Troops")!;
  const start = () => newRoster("Entries", context as Context, list, 1000, all);

  it("reads an Entry row into the army list, and writes it back", () => {
    expect(problems).toEqual([]);
    const entries = list.entries.filter((e) => e.unit === missile.key);
    expect(entries.map((e) => e.category)).toEqual(["Core", "Special"]);
    expect(entries[1].limits?.limits[0]).toMatchObject({ counts: "unit", amount: { min: 0, max: 1 } });
    expect(entries[1].rules?.map((r) => r.name)).toEqual(["Stubborn"]);
    expect(cellDifferences(files, saveFolder(items), readCsv)).toEqual([]);
  });

  it("keeps the category a unit was taken in, and gives it the entry's rules", () => {
    let r = addUnit(start(), missile, all, "Special");
    r = updateUnit(r, "u1", { size: 10 });
    const u = viewRoster(r, all).units[0];
    expect(u.category).toBe("Special");
    expect(u.taken?.rules.map((t) => t.name)).toContain("Stubborn");
    const core = viewRoster(addUnit(start(), missile, all), all).units[0];
    expect(core.category).toBe("Core");
    expect(core.taken?.rules.map((t) => t.name)).not.toContain("Stubborn");
  });

  it("counts an entry's own limit within its category only", () => {
    const r = addUnit(addUnit(addUnit(start(), missile, all, "Special"), missile, all), missile, all, "Special");
    const view = viewRoster(r, all);
    expect(view.full[entryId(missile.key, "Special")]).toContain("State Missile Troops as Special: 2 taken");
    expect(view.full[entryId(missile.key, "Core")]).toBeUndefined();
    expect(view.issues.map((i) => i.message).join("\n")).toContain("State Missile Troops as Special");
  });

  it("lets the army list's own Special limit replace the composition set's", () => {
    const view = viewRoster(start(), all);
    const special = view.categories.filter((c) => c.category === "Special");
    expect(special.map((c) => c.limit)).toEqual(["up to 33% (up to 330)"]);
  });

  it("offers an entry only when its condition on the army is met (if your General is …)", () => {
    const knights = all.find((i): i is Unit => i.kind === "unit" && i.name === "Empire Knights")!;
    // The sample has no characters: the General role on a State Missile Troops unit stands in.
    let r = addUnit(start(), knights, all, "Special");
    let view = viewRoster(r, [...all, r]);
    expect(view.full[entryId(knights.key, "Special")]).toBe("only if the General is Unit(State Missile Troops)");
    expect(view.issues.map((i) => i.message)).toContain("Empire Knights as Special: only if the General is Unit(State Missile Troops)");
    expect(view.units[0].taken?.rules.map((t) => t.name)).not.toContain("Only");
    r = addUnit(r, missile, all);
    r = toggleRole(r, r.units.at(-1)!.id, "General");
    view = viewRoster(r, [...all, r]);
    expect(view.full[entryId(knights.key, "Special")]).toBeUndefined();
  });
});
