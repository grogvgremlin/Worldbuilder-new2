// Composition sets' limits on each entry and each unit (sweep F6; Matched Play Guide: Combined Arms,
// Grand Melee): "each unit[filter]~0-4~<setting>" (at most 4 of any one entry, growing with the target
// through add(…)); "unit points[filter]~-25%~roster target" (no single unit over 25%); filter fields
// Rule(Wizard(3)), Named, Limited.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Context, Game, Item, Unit } from "../src/items/items";
import { newContext, switchOn } from "../src/context/context";
import { addUnit, armyListsIn, newRoster, updateUnit, viewRoster } from "../src/lists/roster";
import { applyScaling } from "../src/settings/settings";
import { readFilter, passesFilter } from "../src/lists/unit-filter";
import { loadFolder } from "./helpers";
import { readFolder } from "./read-folder";

const COMPOSITION = "forces-of-fantasy/the-empire/composition.csv";

function withSets(files: Record<string, string>): Record<string, string> {
  const columns = files[COMPOSITION].split("\n")[0].trim().split(",");
  const row = (cells: Record<string, string>) => columns.map((c) => ((cells[c] ?? "").includes(",") ? `"${cells[c]}"` : cells[c] ?? "")).join(",");
  const common = { Package: "Forces of Fantasy", SubPackage: "The Empire of Man", "Rule Type": "Composition", Type: "Composition", Reference: "Test;1" };
  return {
    ...files,
    "game.yaml": files["game.yaml"].replace("settings:\n", "settings:\n  - name: Above 2,000\n    about: +1 per full 1,000 above 2,000\n    default: add(target / 1000 - 2)\n"),
    [COMPOSITION]: files[COMPOSITION].trimEnd() + "\n" +
      row({ ...common, Name: "Combined Arms Core", "Unit Limit": "each unit[Category(Core); not Limited]~0-2~Above 2,000" }) + "\n" +
      row({ ...common, Name: "Grand Melee", "Unit Limit": "unit points[not Named]~-25%~roster target" }) + "\n" +
      row({ ...common, Name: "Knights", "Unit Limit": "unit(Empire Knights)~0-6~army" }) + "\n",
  };
}

describe("composition sets' limits on each entry and each unit", () => {
  const { items, problems } = loadFolder(withSets(readFolder(join(__dirname, "fixtures/tow-sample"))));
  const tow = items.find((i): i is Game => i.kind === "game")!;
  const context = switchOn(newContext("Test", tow, items), "tow.the-empire", items);
  const all: Item[] = [...items, context];
  const list = armyListsIn(context, all)[0];
  const unit = (name: string) => all.find((i): i is Unit => i.kind === "unit" && i.name === name)!;
  const messages = (target: number, add: (r: ReturnType<typeof newRoster>) => ReturnType<typeof newRoster>) => {
    const r = add(newRoster("Sets", context as Context, list, target, all));
    return viewRoster(r, [...all, r]).issues.map((i) => i.message);
  };

  it("reads with no problems", () => expect(problems).toEqual([]));

  it("add() grows the most by full thousands above 2,000, never below 0", () => {
    expect(applyScaling("add(target / 1000 - 2)", 1500, { min: 0, max: 4 })).toEqual({ min: 0, max: 4 });
    expect(applyScaling("add(target / 1000 - 2)", 3500, { min: 0, max: 4 })).toEqual({ min: 0, max: 5 });
  });

  it("limits units of any one entry, unless the entry already has a limit", () => {
    const three = (r: ReturnType<typeof newRoster>) => [1, 2, 3].reduce((x) => addUnit(x, unit("State Missile Troops"), all), r);
    expect(messages(2000, three)).toContain("Combined Arms Core: State Missile Troops: 3 taken, at most 2");
    expect(messages(3000, three).join("\n")).not.toContain("Combined Arms Core");
    // An army rule names Empire Knights (0-6), so they're Limited and not counted.
    const knights = (r: ReturnType<typeof newRoster>) => [1, 2, 3].reduce((x) => addUnit(x, unit("Empire Knights"), all), r);
    expect(messages(2000, knights).join("\n")).not.toContain("Combined Arms Core: Empire Knights");
  });

  it("limits a single unit's points", () => {
    const big = (r: ReturnType<typeof newRoster>) => updateUnit(addUnit(r, unit("State Missile Troops"), all), "u1", { size: 40 });
    expect(messages(1000, big)).toContain("Grand Melee: State Missile Troops is 280 pts, at most 250");
  });

  it("matches a rule's value and named characters in the filter", () => {
    const f = { name: "X", character: true, category: "Characters", rules: ["Wizard", "Wizard(3)"], named: false };
    expect(passesFilter(f, readFilter("Rule(Wizard(3))"))).toBe(true);
    expect(passesFilter(f, readFilter("Rule(Wizard(4))"))).toBe(false);
    expect(passesFilter({ ...f, named: true }, readFilter("not Named"))).toBe(false);
  });
});
