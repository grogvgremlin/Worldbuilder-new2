// Weapons with more than one profile (sweep F5): rows sharing an item's name with a Profile are its
// other profiles (brace of pistols in combat; polearm double-handed; stone thrower under the template).
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Equipment } from "../src/items/items";
import { cellDifferences, loadFolder, saveFolder } from "./helpers";
import { readFolder } from "./read-folder";
import { readCsv } from "../src/sheets/csv";

const EQUIPMENT = "forces-of-fantasy/the-empire/equipment.csv";

describe("weapons with several profiles", () => {
  const sample = readFolder(join(__dirname, "fixtures/tow-sample"));
  const lines = sample[EQUIPMENT].replace(/\r/g, "").trim().split("\n");
  const header = lines[0];
  const cols = header.split(",");
  const row = (cells: Record<string, string>) => cols.map((c) => cells[c] ?? "").join(",");
  const files = {
    ...sample,
    [EQUIPMENT]: [header + ",Profile", ...lines.slice(1).map((l) => l + ","),
      row({ Equipment: "Test Brace", S: "4", R: "12in", AP: "-1", Rules: "Quick Shot", Type: "missile weapon", Reference: "Test;1" }) + ",Ranged",
      row({ Equipment: "Test Brace", S: "S", R: "Combat", AP: "-", Rules: "Requires Two Hands" }) + ",Combat",
    ].join("\n") + "\n",
  };
  const { items, problems } = loadFolder(files);
  const brace = items.find((i): i is Equipment => i.kind === "equipment" && i.name === "Test Brace")!;

  it("reads the later row as another profile of the same item", () => {
    expect(problems).toEqual([]);
    expect(items.filter((i) => i.name === "Test Brace")).toHaveLength(1);
    expect(brace.profileName).toBe("Ranged");
    expect(brace.otherProfiles).toEqual([{ name: "Combat", range: "Combat", strength: { text: "S" }, armourPiercing: "-", rules: [{ name: "Requires Two Hands", item: "tow.rule.requires-two-hands" }] }]);
  });

  it("writes both rows back", () => {
    expect(cellDifferences(files, saveFolder(items), readCsv)).toEqual([]);
  });
});
