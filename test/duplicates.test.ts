// Duplicates and Make one: the same thing entered in several books is listed; making it one keeps a
// single copy (in core if a core book has it, else the app's additions) and every name matches it.
// Owner, 20 Dec; build log 20 Dec.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Equipment, Item, Package, Unit } from "../src/items/items";
import { cleanFolderToSheets } from "../src/packages/clean-layout";
import { importSheets } from "../src/packages/import-export";
import { refreshLibrary } from "../src/library/library";
import { commonPackage, duplicates, makeOne } from "../src/library/duplicates";
import { readFolder } from "./read-folder";

const clean = readFolder(join(__dirname, "fixtures/tow-sample-clean/tow"));
const EMPIRE_WEAPONS = "forces-of-fantasy/the-empire/weapons.csv";

// The sample with rows added to the Empire's weapons.
function load(extraRows: string): Item[] {
  const files = { ...clean, [EMPIRE_WEAPONS]: clean[EMPIRE_WEAPONS].trimEnd() + "\n" + extraRows };
  const problems: { where: string; message: string }[] = [];
  const read = importSheets(cleanFolderToSheets(files, [], problems));
  expect([...problems, ...read.problems]).toEqual([]);
  return refreshLibrary(read.items).items;
}

// The Empire prints the hand weapon again, in its own words; and a great weapon that differs.
const AGAIN = "Hand Weapon,,weapon,,,,,,Blade,,,,Printed again.,tow-the-empire,60,\nGreat Weapon,,weapon,,S+2,,,Two Handed,,,,,,tow-the-empire,61,\n";

const handWeaponOf = (items: Item[]) => {
  const unit = items.find((i): i is Unit => i.kind === "unit" && i.name === "State Missile Troops")!;
  return unit.rows[0].equipment.find((t) => t.name === "Hand Weapon")!.item;
};

describe("duplicates", () => {
  it("lists a name entered in two books with the same content, apart from wording and page", () => {
    const groups = duplicates(load(AGAIN), "tow");
    expect(groups.map((g) => g.name)).toEqual(["Hand Weapon"]); // the great weapons differ (S+1, S+2)
    expect(groups[0].wordingDiffers).toBe(true);
    expect(groups[0].copies.map((c) => c.homePackage)).toEqual(["tow.rulebook", "tow.the-empire"]);
  });

  it("lists nothing when every name is in one book", () => {
    expect(duplicates(load(""), "tow")).toEqual([]);
  });

  it("make one: keeps the core book's copy, and every name matches it", () => {
    const items = load(AGAIN);
    expect(handWeaponOf(items)).not.toBe("tow.equipment.hand-weapon"); // the Empire's own, nearest
    const group = duplicates(items, "tow")[0];
    const into = commonPackage(items, "tow", group)!;
    expect(into.key).toBe("tow.rulebook");
    const after = makeOne(items, group, into.key);
    expect(handWeaponOf(after)).toBe("tow.equipment.hand-weapon");
    const kept = after.filter((i): i is Equipment => i.kind === "equipment" && i.name === "Hand Weapon");
    expect(kept).toHaveLength(1);
    expect(kept[0].aliases).toEqual(["Sword", "Axe", "Blade"]);
    expect(kept[0].otherColumns?.Notes).toContain("Also printed in");
    expect(kept[0].otherColumns?.Notes).toContain("p. 60");
    const empire = after.find((i): i is Package => i.key === "tow.the-empire")!;
    expect(empire.members.some((k) => k.startsWith("tow.equipment.hand-weapon"))).toBe(false);
    expect(duplicates(after, "tow")).toEqual([]);
  });

  it("make one: a copy in no core book goes to the app's additions", () => {
    const rows = "Sample Lance,,weapon,,S+1,,,,,,,,,tow-the-empire,60,\n";
    const files: Record<string, string> = {
      ...clean,
      [EMPIRE_WEAPONS]: clean[EMPIRE_WEAPONS].trimEnd() + "\n" + rows,
      "forces-of-fantasy/weapons.csv": "Weapon,Profile,Type,Range,Strength,AP,Modifiers,Special Rules,Also Called,Counts As,Who may take,Points,Text,Book,Page,Notes\n" + rows.replace("tow-the-empire", "tow-forces-of-fantasy"),
    };
    files["forces-of-fantasy/book.yaml"] += "  weapons.csv: weapons\n";
    const read = importSheets(cleanFolderToSheets(files, [], []));
    const items = refreshLibrary(read.items).items;
    const group = duplicates(items, "tow").find((g) => g.name === "Sample Lance");
    if (!group) return expect.fail("no group");
    const into = commonPackage(items, "tow", group)!;
    expect(into.key).toBe("tow.app");
    const after = makeOne(items, group, into.key);
    const kept = after.filter((i) => i.name === "Sample Lance" && i.kind === "equipment");
    expect(kept).toHaveLength(1);
    expect(kept[0].homePackage).toBe("tow.app");
    expect((after.find((i) => i.key === "tow.app") as Package).members).toContain(kept[0].key);
  });
});
