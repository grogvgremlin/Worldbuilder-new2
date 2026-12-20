// The same thing in several books, found by what it holds (owner, 20 Dec): listed in the Library
// with Make one, and offered on upload (merge under the library's name, merge keeping the new name
// as an alias, or keep separate). Build log 20 Dec.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { AliasList, Equipment, Item, Package, Unit } from "../src/items/items";
import { cleanFolderToSheets, sheetsToCleanFolder } from "../src/packages/clean-layout";
import { exportSheets, importSheets } from "../src/packages/import-export";
import { planUpload, refreshLibrary } from "../src/library/library";
import { commonPackage, duplicates, makeOne, onlyNames } from "../src/library/duplicates";
import { readFolder } from "./read-folder";

const clean = readFolder(join(__dirname, "fixtures/tow-sample-clean/tow"));
const EMPIRE = "forces-of-fantasy/the-empire/";
const WEAPON_COLUMNS = "Weapon,Profile,Type,Range,Strength,AP,Modifiers,Special Rules,Also Called,Counts As,Who may take,Points,Text,Book,Page,Notes\n";

// The sample with rows added to the Empire's weapons, and any files changed.
function load(extraRows: string, files: Record<string, string> = {}): Item[] {
  const all = { ...clean, [EMPIRE + "weapons.csv"]: clean[EMPIRE + "weapons.csv"].trimEnd() + "\n" + extraRows, ...files };
  const problems: { where: string; message: string }[] = [];
  const read = importSheets(cleanFolderToSheets(all, [], problems));
  expect([...problems, ...read.problems]).toEqual([]);
  return refreshLibrary(read.items).items;
}

// The Empire prints the hand weapon again, in its own words; and a great weapon that differs.
const AGAIN = "Hand Weapon,,weapon,,,,,,Blade,,,,Printed again.,tow-the-empire,60,\nGreat Weapon,,weapon,,S+2,,,Two Handed,,,,,,tow-the-empire,61,\n";

// Forces of Fantasy with a weapons file of its own.
const fofWeapons = (rows: string) => ({
  "forces-of-fantasy/weapons.csv": WEAPON_COLUMNS + rows,
  "forces-of-fantasy/book.yaml": clean["forces-of-fantasy/book.yaml"] + "  weapons.csv: weapons\n",
});

const unitTerm = (items: Item[], name: string) => {
  const unit = items.find((i): i is Unit => i.kind === "unit" && i.name === "State Missile Troops")!;
  return unit.rows[0].equipment.find((t) => t.name === name);
};

describe("same in several books", () => {
  it("lists copies with the same content and name, whatever their wording and page", () => {
    const groups = duplicates(load(AGAIN), "tow");
    expect(groups.map((g) => g.names)).toEqual([["Hand Weapon"]]); // the great weapons differ (S+1, S+2)
    expect(groups[0].wordingDiffers).toBe(true);
    expect(groups[0].copies.map((c) => c.homePackage)).toEqual(["tow.rulebook", "tow.the-empire"]);
  });

  it("lists copies under other names when they hold the same stats and rules", () => {
    const groups = duplicates(load("Big Axe,,weapon,,S+1,,,Two Handed,,,,,,tow-the-empire,62,\n"), "tow");
    expect(groups.map((g) => g.names)).toEqual([["Great Weapon", "Big Axe"]]);
  });

  it("shows the copies of a name that hold something else as odd ones out", () => {
    const groups = duplicates(load(AGAIN), "tow");
    expect(groups[0].oddOnes).toEqual([]);
    // Forces of Fantasy has the Empire's S+2 great weapon as Big Axe; the rulebook's is S+1.
    const withThird = duplicates(load(AGAIN, fofWeapons("Big Axe,,weapon,,S+2,,,Two Handed,,,,,,tow-forces-of-fantasy,62,\n")), "tow");
    const great = withThird.find((g) => g.names.includes("Great Weapon"))!;
    expect([...great.names].sort()).toEqual(["Big Axe", "Great Weapon"]);
    expect(great.oddOnes.map((o) => o.homePackage)).toEqual(["tow.rulebook"]);
  });

  it("make one: keeps the core book's copy, and every name matches it", () => {
    const items = load(AGAIN);
    expect(unitTerm(items, "Hand Weapon")!.item).not.toBe("tow.equipment.hand-weapon"); // the Empire's own, nearest
    const group = duplicates(items, "tow")[0];
    const into = commonPackage(items, "tow", group)!;
    expect(into.key).toBe("tow.rulebook");
    const after = makeOne(items, group, into.key);
    expect(unitTerm(after, "Hand Weapon")!.item).toBe("tow.equipment.hand-weapon");
    const kept = after.filter((i): i is Equipment => i.kind === "equipment" && i.name === "Hand Weapon");
    expect(kept).toHaveLength(1);
    expect(kept[0].aliases).toEqual(["Sword", "Axe", "Blade"]);
    expect(kept[0].otherColumns?.Notes).toContain("Also printed in");
    const empire = after.find((i): i is Package => i.key === "tow.the-empire")!;
    expect(empire.members.some((k) => k.startsWith("tow.equipment.hand-weapon"))).toBe(false);
    expect(duplicates(after, "tow")).toEqual([]);
  });

  it("make one under the name chosen: the other names become aliases, so each book reads as written", () => {
    const items = load("Big Axe,,weapon,,S+1,,,Two Handed,,,,,,tow-the-empire,62,\n");
    const group = duplicates(items, "tow")[0];
    const after = makeOne(items, group, commonPackage(items, "tow", group)!.key, "Great Weapon");
    const kept = after.filter((i): i is Equipment => i.kind === "equipment" && (i.name === "Great Weapon" || i.name === "Big Axe"));
    expect(kept.map((k) => [k.name, k.aliases])).toEqual([["Great Weapon", ["Big Axe"]]]);
  });

  it("make one of only the names ticked", () => {
    const items = load(AGAIN + "Blade Again,,weapon,,,,,,,,,,Printed again.,tow-the-empire,63,\n");
    const group = duplicates(items, "tow").find((g) => g.names.includes("Hand Weapon"))!;
    expect(group.names).toEqual(["Hand Weapon", "Blade Again"]); // the Empire's two, in the same words
    const after = makeOne(items, onlyNames(group, ["Hand Weapon"]), "tow.rulebook");
    expect(after.filter((i) => i.kind === "equipment" && i.name === "Hand Weapon")).toHaveLength(1);
    expect(after.find((i) => i.name === "Blade Again")).toBeDefined();
  });

  it("make one of special rules: same words, other names kept in an alias list", () => {
    const rules = clean["rulebook/special-rules.csv"].trimEnd() + "\nSteady Nerve,,,Never flees.,tow-rulebook,,\n";
    const items = load("", { [EMPIRE + "special-rules.csv"]: "Rule,Category,Effects,Text,Book,Page,Notes\nIron Resolve,,,Never  flees.,tow-the-empire,70,\n", "rulebook/special-rules.csv": rules, [EMPIRE + "army.yaml"]: clean[EMPIRE + "army.yaml"].replace("files:\n", "files:\n  special-rules.csv: special rules\n") });
    const group = duplicates(items, "tow")[0];
    expect(group.names).toEqual(["Steady Nerve", "Iron Resolve"]);
    const after = makeOne(items, group, "tow.rulebook", "Steady Nerve");
    const list = after.find((i): i is AliasList => i.kind === "alias")!;
    expect(list).toMatchObject({ name: "Steady Nerve", of: "special-rule", names: ["Iron Resolve"], item: "tow.rule.steady-nerve", homePackage: "tow.rulebook" });
    expect(duplicates(after, "tow")).toEqual([]);
  });
});

describe("on upload, the same thing under another name", () => {
  // The library has the sample; the Empire is uploaded again with "GW", the rulebook's great weapon
  // under another name, which its missile troops carry.
  const library = load("");
  const upload = () => {
    const units = clean[EMPIRE + "units.csv"].replace("Hand Weapon;Crossbow", "Hand Weapon;GW;Crossbow");
    const items = load("GW,,weapon,,S+1,,,Two Handed,,,,,,tow-the-empire,61,\n", { [EMPIRE + "units.csv"]: units });
    return items.filter((i) => i.key === "tow.the-empire" || i.homePackage === "tow.the-empire");
  };

  it("is offered, with a choice to make before it's added", () => {
    const plan = planUpload(library, upload());
    expect(plan.lookalikes.map((l) => [l.name, l.existing.name])).toEqual([["GW", "Great Weapon"]]);
    expect(plan.undecided).toBe(true);
  });

  it("merge under the library's name: the new book's names change to Great Weapon", () => {
    const plan = planUpload(library, upload(), { "tow.equipment.gw": "library-name" });
    expect(plan.undecided).toBe(false);
    expect(plan.library.find((i) => i.name === "GW")).toBeUndefined();
    expect(unitTerm(plan.library, "Great Weapon")!.item).toBe("tow.equipment.great-weapon");
  });

  it("merge keeping the new name: GW stays GW, an alias of Great Weapon, and downloads as one", () => {
    const plan = planUpload(library, upload(), { "tow.equipment.gw": "keep-name" });
    expect(plan.library.find((i) => i.kind === "equipment" && i.name === "GW")).toBeUndefined();
    expect(unitTerm(plan.library, "GW")!.item).toBe("tow.equipment.great-weapon");
    const list = plan.library.find((i): i is AliasList => i.kind === "alias")!;
    expect(list).toMatchObject({ name: "Great Weapon", names: ["GW"], homePackage: "tow.the-empire" });
    const written = sheetsToCleanFolder(exportSheets(plan.library));
    expect(written[EMPIRE + "aliases.csv"]).toContain("Great Weapon,equipment,GW,tow-the-empire");
  });

  it("keep separate: GW is the Empire's own item", () => {
    const plan = planUpload(library, upload(), { "tow.equipment.gw": "separate" });
    expect(unitTerm(plan.library, "GW")!.item).toBe("tow.equipment.gw");
  });
});
