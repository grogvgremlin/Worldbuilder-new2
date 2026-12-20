// Aliases from any book (aliases.csv): a book adds names to an item that may live in another book
// (owner, 20 Dec: "hand weapon alias iron shod hooves").
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { AliasList, Item, Package, Unit } from "../src/items/items";
import { cleanFolderToSheets, sheetsToCleanFolder } from "../src/packages/clean-layout";
import { exportSheets, importSheets } from "../src/packages/import-export";
import { refreshLibrary } from "../src/library/library";
import { foundNeeds } from "../src/packages/resolve";
import { readFolder } from "./read-folder";

const clean = readFolder(join(__dirname, "fixtures/tow-sample-clean/tow"));

function load(files: Record<string, string>) {
  const problems: { where: string; message: string }[] = [];
  const read = importSheets(cleanFolderToSheets(files, [], problems));
  return { items: refreshLibrary(read.items).items, problems: [...problems, ...read.problems] };
}

// The sample with the Empire's own Iron Shod Hooves taken out, and the app's additions naming them.
function withAliases(aliases: string): Record<string, string> {
  const weapons = "forces-of-fantasy/the-empire/weapons.csv";
  return {
    ...clean,
    [weapons]: clean[weapons].split("\n").filter((l) => !l.startsWith("Iron Shod Hooves,")).join("\n"),
    "app/aliases.csv": "Name,Kind,Also Called,Book,Page,Notes\n" + aliases,
  };
}

const hooves = (items: Item[]) => {
  const horse = items.find((i): i is Unit => i.kind === "unit" && i.name === "Barded Warhorse")!;
  return horse.rows[0].equipment.find((t) => t.name === "Iron Shod Hooves")!;
};

describe("aliases from any book", () => {
  it("add names to an item in another book: the Empire's hooves are the rulebook's hand weapon", () => {
    const { items, problems } = load(withAliases("Hand Weapon,weapon,Iron Shod Hooves; Iron-shod Hooves,tow-app,,\n"));
    expect(problems).toEqual([]);
    expect(hooves(items).item).toBe("tow.equipment.hand-weapon");
    const alias = items.find((i): i is AliasList => i.kind === "alias")!;
    expect(alias).toMatchObject({ name: "Hand Weapon", of: "equipment", names: ["Iron Shod Hooves", "Iron-shod Hooves"], item: "tow.equipment.hand-weapon", homePackage: "tow.app" });
  });
  it("don't make the book that uses a name need the book the alias is in", () => {
    const { items } = load(withAliases("Hand Weapon,weapon,Iron Shod Hooves,tow-app,,\n"));
    const empire = items.find((i): i is Package => i.key === "tow.the-empire")!;
    const needs = foundNeeds(empire, items);
    expect(needs.get("tow.rulebook")).toContain("Hand Weapon");
    expect(needs.get("tow.app") ?? []).not.toContain("Hand Weapon"); // the app needed for its races only
  });
  it("do nothing when the item they name isn't loaded", () => {
    const { items, problems } = load(withAliases("Hand Weapon,weapon,Iron Shod Hooves,tow-app,,\nGreat Eagle,unit,Eagle,tow-app,,\n"));
    expect(problems).toEqual([]);
    expect(items.find((i): i is AliasList => i.kind === "alias" && i.name === "Great Eagle")!.item).toBeNull();
  });
  it("write back the same, in the book's words", () => {
    const { items } = load(withAliases("Hand Weapon,weapon,Iron Shod Hooves; Iron-shod Hooves,tow-app,,\n"));
    const written = sheetsToCleanFolder(exportSheets(items));
    expect(written["app/aliases.csv"]).toContain("Hand Weapon,equipment,Iron Shod Hooves; Iron-shod Hooves,tow-app");
    expect(load(written).items).toEqual(items);
  });
});
