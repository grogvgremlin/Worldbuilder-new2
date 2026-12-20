// Items based on other items, and Split (owner, 20 Dec): a variant names its basis and fills only
// the cells it changes; the rest follow the basis. Split takes a merged name back out, based on the
// item or independent. Build log 20 Dec.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Equipment, Item, Package, Unit } from "../src/items/items";
import { cleanFolderToSheets, sheetsToCleanFolder } from "../src/packages/clean-layout";
import { exportSheets, importSheets } from "../src/packages/import-export";
import { refreshLibrary } from "../src/library/library";
import { fillFromBasis } from "../src/library/based-on";
import { duplicates, makeOne } from "../src/library/duplicates";
import { booksUsing, makeIndependent, otherNames, splitOff } from "../src/library/split";
import { foundNeeds } from "../src/packages/resolve";
import { readFolder } from "./read-folder";

const clean = readFolder(join(__dirname, "fixtures/tow-sample-clean/tow"));
const EMPIRE = "forces-of-fantasy/the-empire/";
const RULEBOOK_WEAPONS = "rulebook/weapons.csv";
const COLUMNS = "Weapon,Profile,Type,Range,Strength,AP,Modifiers,Special Rules,Also Called,Counts As,Who may take,Points,Text,Based On,Book,Page,Notes\n";

function load(files: Record<string, string>): Item[] {
  const problems: { where: string; message: string }[] = [];
  const read = importSheets(cleanFolderToSheets({ ...clean, ...files }, [], problems));
  expect([...problems, ...read.problems]).toEqual([]);
  return refreshLibrary(read.items).items;
}

// The Empire's Big Axe: the rulebook's great weapon with AP -1, and the troops carry one.
const withBigAxe = (extra: Record<string, string> = {}) =>
  load({
    [EMPIRE + "weapons.csv"]: COLUMNS + "Big Axe,,weapon,,,-1,,,,,,,,Great Weapon,tow-the-empire,62,\n",
    [EMPIRE + "units.csv"]: clean[EMPIRE + "units.csv"].replace("Hand Weapon;Crossbow", "Hand Weapon;Big Axe;Crossbow"),
    ...extra,
  });

const named = (items: Item[], name: string) => items.find((i): i is Equipment => i.kind === "equipment" && i.name === name)!;

describe("an item based on another", () => {
  it("holds its basis's stats and rules, with its own cells on top", () => {
    const axe = named(withBigAxe(), "Big Axe");
    expect(axe.basedOn).toEqual({ name: "Great Weapon", item: "tow.equipment.great-weapon" });
    expect(axe.ownFields).toEqual(["type", "armourPiercing"]);
    expect(axe.armourPiercing).toBe("-1");
    expect(axe.stats).toEqual(named(withBigAxe(), "Great Weapon").stats); // S+1, from the basis
    expect(axe.rules.map((r) => r.name)).toEqual(["Two Handed"]);
  });

  it("follows its basis when the basis changes", () => {
    const rulebook = clean[RULEBOOK_WEAPONS].replace("Great Weapon,,weapon,,S+1,", "Great Weapon,,weapon,,S+2,");
    const axe = named(withBigAxe({ [RULEBOOK_WEAPONS]: rulebook }), "Big Axe");
    expect(axe.stats).toEqual(named(withBigAxe({ [RULEBOOK_WEAPONS]: rulebook }), "Great Weapon").stats);
    expect(axe.armourPiercing).toBe("-1"); // its own stays
  });

  it("follows a change made in play (a patch to the basis) when filled again", () => {
    const items = withBigAxe();
    const great = named(items, "Great Weapon");
    const patchedBasis = { ...great, armourPiercing: "-2", text: "patched" };
    const axe = named(fillFromBasis(items.map((i) => (i.key === great.key ? patchedBasis : i))), "Big Axe");
    expect(axe.text).toBe("patched");
    expect(axe.armourPiercing).toBe("-1");
  });

  it("makes its book need the basis's book", () => {
    const items = withBigAxe();
    const empire = items.find((i): i is Package => i.key === "tow.the-empire")!;
    expect(foundNeeds(empire, items).get("tow.rulebook")).toContain("Great Weapon");
  });

  it("writes back with only its own cells filled and its basis named", () => {
    const items = withBigAxe();
    const written = sheetsToCleanFolder(exportSheets(items));
    const row = written[EMPIRE + "weapons.csv"].split("\n").find((l) => l.startsWith("Big Axe"))!;
    expect(row).toContain("Great Weapon");
    expect(row).not.toContain("Two Handed");
    expect(load(written)).toEqual(items);
  });
});

describe("none: a cell left blank on purpose", () => {
  // Big Axe: the great weapon with no special rules and no text of its own.
  const noRules = (text = "none") =>
    load({ [EMPIRE + "weapons.csv"]: COLUMNS + `Big Axe,,weapon,,,,,none,,,,,${text},Great Weapon,tow-the-empire,62,\n` });

  it("is its own and blank, not the basis's", () => {
    const axe = named(noRules(), "Big Axe");
    expect(axe.rules).toEqual([]);
    expect(axe.text).toBeUndefined();
    expect(axe.ownFields).toEqual(["type", "rules", "text"]);
    expect(axe.stats).toEqual(named(noRules(), "Great Weapon").stats); // the rest still the basis's
  });

  it("is written back as none, and reads the same again", () => {
    const items = noRules();
    const written = sheetsToCleanFolder(exportSheets(items));
    const row = written[EMPIRE + "weapons.csv"].split(/\r?\n/).find((l) => l.startsWith("Big Axe"))!;
    expect(row).toBe("Big Axe,,weapon,,,,,none,,,none,,none,Great Weapon,tow-the-empire,62,"); // special rules and who may take: both its rules
    expect(load(written)).toEqual(items);
  });

  it("means nothing special in a row that isn't based on another", () => {
    const items = load({ [EMPIRE + "weapons.csv"]: COLUMNS + "Big Axe,,weapon,,S+1,,,,,,,,none,,tow-the-empire,62,\n" });
    expect(named(items, "Big Axe").text).toBe("none");
  });
});

describe("split", () => {
  // Big Axe entered the same as the great weapon, made one under Great Weapon: Big Axe is an alias.
  const merged = () => {
    const items = load({
      [EMPIRE + "weapons.csv"]: COLUMNS + "Big Axe,,weapon,,S+1,,,Two Handed,,,,,,,tow-the-empire,62,\n",
      [EMPIRE + "units.csv"]: clean[EMPIRE + "units.csv"].replace("Hand Weapon;Crossbow", "Hand Weapon;Big Axe;Crossbow"),
    });
    const group = duplicates(items, "tow")[0];
    return makeOne(items, group, "tow.rulebook", "Great Weapon");
  };
  const carried = (items: Item[]) => items.find((i): i is Unit => i.kind === "unit" && i.name === "State Missile Troops")!.rows[0].equipment.find((t) => t.name === "Big Axe")!.item;

  it("knows an item's other names and the books that use them", () => {
    const items = merged();
    const great = named(items, "Great Weapon");
    expect(otherNames(great, items)).toEqual(["Big Axe"]);
    expect(booksUsing("Big Axe", items)).toEqual(["tow.the-empire"]);
    expect(carried(items)).toBe(great.key);
  });

  it("based on: the name is its own item again, following the one it came from", () => {
    const items = splitOff(merged(), "tow.equipment.great-weapon", "Big Axe", "tow.the-empire", "based-on");
    const axe = named(items, "Big Axe");
    expect(axe).toMatchObject({ homePackage: "tow.the-empire", basedOn: { name: "Great Weapon", item: "tow.equipment.great-weapon" }, ownFields: [] });
    expect(named(items, "Great Weapon").aliases).toEqual([]);
    expect(carried(items)).toBe(axe.key);
    expect((items.find((i) => i.key === "tow.the-empire") as Package).members).toContain(axe.key);
  });

  it("independent: a copy that no longer follows", () => {
    const items = splitOff(merged(), "tow.equipment.great-weapon", "Big Axe", "tow.the-empire", "independent");
    const axe = named(items, "Big Axe");
    expect(axe.basedOn).toBeUndefined();
    expect(axe.stats).toEqual(named(items, "Great Weapon").stats);
  });

  it("a based-on item made independent keeps what it holds and stops following", () => {
    const items = makeIndependent(withBigAxe(), "tow.equipment.big-axe");
    const axe = named(items, "Big Axe");
    expect(axe.basedOn).toBeUndefined();
    expect(axe.rules.map((r) => r.name)).toEqual(["Two Handed"]);
    expect(axe.armourPiercing).toBe("-1");
  });
});
