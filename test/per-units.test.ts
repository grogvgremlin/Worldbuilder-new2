// A limit per other units taken (sweep F3): "0-1 Knights Errant per unit of Knights of the Realm",
// written "unit(A)~0-1~each unit(B,C)"; "~each unit[Rule(X)]" counts units with a rule. An army rule
// may count a command slot by its code ("GR~0-1~…": units that took their GR row).
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Context, Game, Item, Unit } from "../src/items/items";
import { newContext, switchOn } from "../src/context/context";
import { addUnit, armyListsIn, newRoster, perUnitsTaken, toggleChoice, viewRoster } from "../src/lists/roster";
import { loadFolder } from "./helpers";
import { readFolder } from "./read-folder";

const COMPOSITION = "forces-of-fantasy/the-empire/composition.csv";

function withRules(files: Record<string, string>): Record<string, string> {
  const columns = files[COMPOSITION].split("\n")[0].trim().split(",");
  const row = (cells: Record<string, string>) => columns.map((c) => ((cells[c] ?? "").includes(",") ? `"${cells[c]}"` : cells[c] ?? "")).join(",");
  const common = { Package: "Forces of Fantasy", SubPackage: "The Empire of Man", "Rule Type": "Composition", Type: "Composition", Reference: "Test;1" };
  return {
    ...files,
    [COMPOSITION]: files[COMPOSITION].trimEnd() + "\n" +
      row({ ...common, Name: "Knights per missile troops", "Unit Limit": "unit(Empire Knights)~0-1~each unit(State Missile Troops)" }) + "\n" +
      row({ ...common, Name: "Musicians per detachment rule", "Unit Limit": "M~0-1~each unit[Rule(Detachment)]" }) + "\n",
  };
}

describe("limits per other units taken", () => {
  const { items, problems } = loadFolder(withRules(readFolder(join(__dirname, "fixtures/tow-sample"))));
  const tow = items.find((i): i is Game => i.kind === "game")!;
  const context = switchOn(newContext("Test", tow, items), "tow.the-empire", items);
  const all: Item[] = [...items, context];
  const list = armyListsIn(context, all)[0];
  const unit = (name: string) => all.find((i): i is Unit => i.kind === "unit" && i.name === name)!;
  const start = () => newRoster("Per units", context as Context, list, 2000, all);
  const messages = (r: ReturnType<typeof start>) => viewRoster(r, [...all, r]).issues.map((i) => i.message);

  it("reads the per as written", () => {
    expect(problems).toEqual([]);
  });

  it("allows none without the other unit, and one per other unit taken", () => {
    let r = addUnit(start(), unit("Empire Knights"), all);
    expect(messages(r)).toContain("Knights per missile troops: 1 taken, at most 0 (0–1 per State Missile Troops taken)");
    r = addUnit(r, unit("State Missile Troops"), all);
    expect(messages(r).join("\n")).not.toContain("Knights per missile troops");
    r = addUnit(r, unit("Empire Knights"), all);
    expect(messages(r)).toContain("Knights per missile troops: 2 taken, at most 1 (0–1 per State Missile Troops taken)");
  });

  it("counts units with a rule, and counts a command slot by its code", () => {
    let r = addUnit(start(), unit("State Missile Troops"), all);
    const view = viewRoster(r, [...all, r]);
    expect(perUnitsTaken("each unit[Rule(Detachment)]", view.units)?.count).toBe(1);
    const musician = view.units[0].choices.find((g) => g.where === "command")!;
    r = toggleChoice(r, "u1", musician, musician.choices.find((c) => c.label === "Musician")!);
    expect(messages(r).join("\n")).not.toContain("Musicians per detachment rule");
  });
});
