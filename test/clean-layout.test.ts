// The upload layout (src/packages/clean-layout.ts): books and armies in folders, files named by kind,
// cells in the book's words. The made-up sample in both layouts gives the same units, kit and items.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { cleanFolderToSheets, isCleanLayout, sheetsToCleanFolder } from "../src/packages/clean-layout";
import { exportSheets, importSheets } from "../src/packages/import-export";
import { importFolder } from "./helpers";
import type { Equipment, Game, Item, MagicItem, Package, SpecialRule } from "../src/items/items";
import { readFolder } from "./read-folder";

const clean = readFolder(join(__dirname, "fixtures/tow-sample-clean/tow"));
const old = readFolder(join(__dirname, "fixtures/tow-sample"));

function readClean(files: Record<string, string>, known: Item[] = []) {
  const problems: { where: string; message: string }[] = [];
  const result = importSheets(cleanFolderToSheets(files, known, problems), known);
  return { items: result.items, problems: [...problems, ...result.problems] };
}

const byKey = (items: Item[], key: string) => items.find((i) => i.key === key);

describe("the upload layout", () => {
  it("is told apart from the old one by its book.yaml", () => {
    expect(isCleanLayout(clean)).toBe(true);
    expect(isCleanLayout(old)).toBe(false);
  });

  it("reads the sample without problems: books as packages, an army inside its book, a composition set", () => {
    const { items, problems } = readClean(clean);
    expect(problems).toEqual([]);
    const fof = byKey(items, "tow.forces-of-fantasy") as Package;
    const empire = byKey(items, "tow.the-empire") as Package;
    expect(fof.bookId).toBe("tow-forces-of-fantasy");
    expect(empire.name).toBe("The Empire of Man");
    expect(empire.partOf).toBe("tow.forces-of-fantasy");
    expect(empire.needsStated).toEqual(["tow.forces-of-fantasy"]);
    expect((byKey(items, "tow.app") as Package).section).toBe("App specific");
    expect(byKey(items, "tow.grand-army")).toMatchObject({ kind: "package", name: "Grand Army", layer: "core" });
    const game = items.find((i): i is Game => i.kind === "game")!;
    expect(game.core).toEqual(["tow.rulebook", "tow.app"]);
    expect(game.defaultComposition).toEqual(["tow.grand-army"]);
    expect(game.roles).toEqual(["Battle Standard Bearer", "General"]);
    expect(game.troopTypes).toContain("War Machine");
    expect(game.statlines.extra?.["Armour save"]).toEqual({ base: 7, better: "lower" });
    expect(game.presets?.find((p) => p.name === "TOW basic")?.books).toEqual(["Forces of Fantasy", "tow-ravening-hordes"]);
  });

  it("gives the same units, kit, magic items and rules as the same sample in the old layout", () => {
    const a = importFolder(old).items;
    const b = readClean(clean).items;
    const same = (i: Item) => {
      const { homePackage, reference, ...rest } = i as Item & { reference?: unknown };
      void homePackage;
      void reference;
      return rest;
    };
    for (const kind of ["unit", "equipment", "magic-item"] as const) {
      const olds = a.filter((i) => i.kind === kind && i.key !== "tow.equipment.standard" && i.key !== "tow.equipment.musician");
      for (const item of olds) expect(same(byKey(b, item.key)!), item.key).toEqual(same(item));
    }
    for (const rule of a.filter((i): i is SpecialRule => i.kind === "special-rule")) expect(byKey(b, rule.key), rule.key).toBeDefined();
  });

  it("reads the book's words into the app's notation", () => {
    const files = {
      ...clean,
      "rulebook/weapons.csv":
        "Weapon,Type,Range,Strength,AP,Special Rules,Also Called,Who may take,Text,Book,Page,Notes\n" +
        "Lance,hand weapon,Combat,S+2 (charging),-2 (charging),Armour Bane (1),,Riding,,tow-rulebook,215,\n" +
        "Handgun,missile weapon,24in,4,-1,Armour Bane (1); Ponderous,,,,tow-rulebook,217,\n" +
        "Hand Weapon,hand weapon,Combat,S,-,,Sword; Axe,,,tow-rulebook,213,\n",
      "rulebook/magic-items.csv":
        "Magic Item,Type,Points,Extremely Common,Who may take,Strength,Modifiers,Special Rules,Text,Book,Page,Notes\n" +
        "Charm,talisman,10,yes,Wizard or Regular Infantry,,A +1,Ward Save (6+),,tow-rulebook,340,\n",
      "rulebook/special-rules.csv": "Rule,Category,Effects,Text,Book,Page,Notes\nArmour Bane (X),Combat,,Improves AP.,tow-rulebook,190,\n",
    };
    const { items, problems } = readClean(files);
    expect(problems).toEqual([]);
    const lance = byKey(items, "tow.equipment.lance") as Equipment;
    expect(lance.rules.find((t) => t.name === "Only")?.detail).toBe("Riding");
    expect(lance.rules.map((t) => t.name)).toEqual(["Armour Bane", "Only"]);
    expect(lance.reference).toEqual({ source: "Warhammer: the Old World rulebook", page: "215" });
    expect((byKey(items, "tow.equipment.handgun") as Equipment).range).toBe('24"');
    expect((byKey(items, "tow.equipment.hand-weapon") as Equipment).aliases).toEqual(["Sword", "Axe"]);
    const charm = byKey(items, "tow.magic-item.charm") as MagicItem;
    expect(charm.extremelyCommon).toBe(true);
    expect(charm.rules.find((t) => t.name === "Only")?.detail).toBe("Wizard|Regular Infantry");
    expect(items.find((i) => i.kind === "special-rule" && i.name === "Armour Bane")).toBeDefined();
  });

  it("takes a name with a comma in it as one alias, and writes it back the same", () => {
    const files = {
      ...clean,
      "rulebook/weapons.csv":
        "Weapon,Type,Range,Strength,AP,Special Rules,Also Called,Who may take,Text,Book,Page,Notes\n" +
        'Hand Weapon,hand weapon,Combat,S,-,,"Sword; Claws, Fangs, Tusks and Teeth",,,tow-rulebook,213,\n',
    };
    const { items, problems } = readClean(files);
    expect(problems).toEqual([]);
    expect((byKey(items, "tow.equipment.hand-weapon") as Equipment).aliases).toEqual(["Sword", "Claws, Fangs, Tusks and Teeth"]);
    const written = sheetsToCleanFolder(exportSheets(items));
    expect(written["rulebook/weapons.csv"]).toContain('"Sword; Claws, Fangs, Tusks and Teeth"');
    expect(readClean(written).items).toEqual(items);
  });

  it("says when a row's Book isn't its folder's book, and when a file isn't a kind it reads", () => {
    const files = {
      ...clean,
      "rulebook/special-rules.csv": "Rule,Category,Text,Book,Page,Notes\nStubborn,Psychology,Holds.,tow-forces-of-fantasy,,\n",
      "rulebook/odds-and-ends.csv": "Thing,Book\nx,tow-rulebook\n",
    };
    const { problems } = readClean(files);
    expect(problems.map((p) => p.where)).toEqual(["rulebook/special-rules.csv row 2", "rulebook/odds-and-ends.csv"]);
  });

  it("tells a composition set from its book when they share a name (Battle March)", () => {
    const fof = "forces-of-fantasy/army-building.csv";
    const files = { ...clean, [fof]: clean[fof].trimEnd() + "\nCore,Forces of Fantasy,,,,,each unit[Category(Core)]~0-4~army,,tow-forces-of-fantasy,9,\n" };
    const { items, problems } = readClean(files);
    expect(problems).toEqual([]);
    expect(byKey(items, "tow.forces-of-fantasy-set")).toMatchObject({ name: "Forces of Fantasy", setIn: "tow.forces-of-fantasy" });
    expect(byKey(items, "tow.the-empire")).toMatchObject({ partOf: "tow.forces-of-fantasy" });
    // Written back, the army stays in its book's folder (not one named for the set).
    const written = sheetsToCleanFolder(exportSheets(items));
    expect(Object.keys(written).filter((f) => f.includes("the-empire/")).every((f) => f.startsWith("forces-of-fantasy/the-empire/"))).toBe(true);
    expect(Object.keys(written).filter((f) => f.includes("-set/"))).toEqual([]);
  });

  it("uploads a book on its own once the books it needs are on the device", () => {
    const first = readClean(clean).items;
    const empireOnly = Object.fromEntries(Object.entries(clean).filter(([p]) => p.startsWith("forces-of-fantasy/the-empire/")));
    const { items, problems } = readClean(empireOnly, first);
    expect(problems).toEqual([]);
    expect(byKey(items, "tow.the-empire")).toMatchObject({ partOf: "tow.forces-of-fantasy" });
  });
});
