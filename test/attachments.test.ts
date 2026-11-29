// Units accompanying another (sweep G12: detachments), configured in game.yaml "attachments": nothing
// about detachments is in code. Attached, a unit is checked for its size (least; most as a share of
// its parent's), command models, and how many accompany one parent.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Context, Game, Item, Roster, Unit } from "../src/items/items";
import { newContext, switchOn } from "../src/context/context";
import { addUnit, armyListsIn, attachmentChoices, newRoster, updateUnit, viewRoster } from "../src/lists/roster";
import { loadFolder, saveFolder } from "./helpers";
import { readFolder } from "./read-folder";

const ATTACHMENTS = `attachments:
  - name: Detachment
    rule: Detachment
    parent rule: Regimental Unit
    most per parent: 2
    least size: 5
    most share of parent: 0.5
    command: false
`;

describe("units accompanying another (detachments)", () => {
  const sample = readFolder(join(__dirname, "fixtures/tow-sample"));
  const files = { ...sample, "game.yaml": sample["game.yaml"] + "\n" + ATTACHMENTS };
  const { items, problems } = loadFolder(files);
  const tow = items.find((i): i is Game => i.kind === "game")!;
  const context = switchOn(newContext("Test", tow, items), "tow.the-empire", items);
  const all: Item[] = [...items, context];
  const list = armyListsIn(context, all)[0];
  const unit = (name: string) => all.find((i): i is Unit => i.kind === "unit" && i.name === name)!;
  const view = (r: Roster) => viewRoster(r, [...all, r]);
  const start = () => {
    let r = newRoster("D", context as Context, list, 2000, all);
    r = updateUnit(addUnit(r, unit("State Missile Troops"), all), "u1", { size: 20 });
    return updateUnit(addUnit(r, unit("State Missile Troops Detachment"), all), "u2", { size: 10 });
  };

  it("reads the game's attachments and writes them back", () => {
    expect(problems).toEqual([]);
    expect(tow.attachments).toEqual([{ name: "Detachment", rule: "Detachment", parentRule: "Regimental Unit", mostPerParent: 2, leastSize: 5, mostShareOfParent: 0.5, command: false }]);
    expect(loadFolder(saveFolder(items)).items.find((i): i is Game => i.kind === "game")?.attachments).toEqual(tow.attachments);
  });

  it("offers the units it could accompany", () => {
    const choices = attachmentChoices(tow, view(start()), "u2");
    expect(choices.map((c) => [c.name, c.parents.map((p) => p.rosterUnit.id)])).toEqual([["Detachment", ["u1"]]]);
  });

  it("checks size against the parent, and how many per parent", () => {
    let r = updateUnit(start(), "u2", { attachedTo: "u1" });
    expect(view(r).issues.filter((i) => i.message.includes("(Detachment)"))).toEqual([]);
    r = updateUnit(r, "u2", { size: 11 });
    expect(view(r).issues.map((i) => i.message)).toContain("State Missile Troops Detachment (Detachment): at most 10 models (50% of State Missile Troops's 20)");
    r = updateUnit(r, "u2", { size: 4 });
    expect(view(r).issues.map((i) => i.message)).toContain("State Missile Troops Detachment (Detachment): at least 5 models");
    r = updateUnit(r, "u2", { size: 5 });
    for (const id of ["u3", "u4"]) r = updateUnit(updateUnit(addUnit(r, unit("State Missile Troops Detachment"), all), id, { size: 5 }), id, { attachedTo: "u1" });
    expect(view(r).issues.map((i) => i.message)).toContain("State Missile Troops: 3 detachments, at most 2");
  });
});
