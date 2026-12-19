// Patches to magic items and spells (sweep, testing the FAQs): an FAQ changes a magic item's points
// or profile and a spell's casting value, in their own patch tabs, the same way as other patches.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Game, Item, MagicItem, Spell } from "../src/items/items";
import { newContext, switchOn } from "../src/context/context";
import { inReach } from "../src/lists/roster";
import { writeCsv, readCsv } from "../src/sheets/csv";
import { PATCH_COLUMNS } from "../src/packages/patch-tabs";
import { cellDifferences, loadFolder, saveFolder } from "./helpers";
import { readFolder } from "./read-folder";

const BOOK = "forces-of-fantasy/the-empire/";

function library() {
  const files = readFolder(join(__dirname, "fixtures/tow-sample"));
  files[BOOK + "spells.csv"] = "Spell,Type,Casting Value,Range,Rules,Rules 2,Reference\nSample Bolt,Magic Missile,9+,24\",,A made-up spell.,Sample\nFist of Sample (or Other),Assailment,9+,Combat,,Made up: a name with brackets.,Sample\n";
  files[BOOK + "lores.csv"] = "Lore,Spell,Signature,Group,Rules 2,Reference\nSample Lore,Sample Bolt,yes,,,Sample\nSample Lore,Fist of Sample (or Other),,,,\n";
  files["faq/package.yaml"] = "package: Sample FAQ\ngame: tow\nlayer: faq\nneeds: [The Empire of Man]\n";
  files["faq/magic-item-patches.csv"] = writeCsv({ columns: PATCH_COLUMNS["magic-item"], rows: [
    { Patch: "Sample Blade erratum", "Magic Item": "Sample Blade", Cost: "25", AP: "-2", Rules: "+Armour Bane(1)", Reference: "Sample FAQ;1" }] });
  files["faq/spell-patches.csv"] = writeCsv({ columns: PATCH_COLUMNS.spell, rows: [
    { Patch: "Sample Bolt erratum", Spell: "Sample Bolt", "Casting Value": "8+", Reference: "Sample FAQ;1" },
    { Patch: "Fist erratum", Spell: "Fist of Sample (or Other)", "Casting Value": "8+" }] });
  return { files, ...loadFolder(files) };
}

describe("magic item and spell patches", () => {
  const { files, items, problems } = library();
  const tow = items.find((i): i is Game => i.kind === "game")!;
  const on = (withFaq: boolean) => {
    let c = switchOn(newContext("T", tow, items), "tow.the-empire", items);
    if (withFaq) c = switchOn(c, "tow.faq", [...items, c]);
    return inReach(c, [...items, c]);
  };
  const blade = (reach: Item[]) => reach.find((i): i is MagicItem => i.kind === "magic-item" && i.name === "Sample Blade")!;
  const bolt = (reach: Item[]) => reach.find((i): i is Spell => i.kind === "spell" && i.name === "Sample Bolt")!;

  it("reads both tabs and writes them back", () => {
    expect(problems).toEqual([]);
    expect(cellDifferences(files, saveFolder(items), readCsv)).toEqual([]);
  });

  it("changes the magic item and the spell while the FAQ is on, and not otherwise", () => {
    expect(blade(on(false))).toMatchObject({ cost: { points: 20 }, armourPiercing: "-1" });
    expect(bolt(on(false)).castingValue).toBe("9+");
    const reach = on(true);
    expect(blade(reach)).toMatchObject({ cost: { points: 25 }, armourPiercing: "-2" });
    expect(blade(reach).rules.map((r) => r.name)).toContain("Armour Bane");
    expect(bolt(reach).castingValue).toBe("8+");
    expect(reach.find((i): i is Spell => i.kind === "spell" && i.name === "Fist of Sample (or Other)")!.castingValue).toBe("8+"); // a name with brackets, read whole
  });
});
