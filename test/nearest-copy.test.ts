// Name matching where several books have the same name: the nearest copy wins (owner, 20 Dec).
// Own book, then the books it belongs to, needs or corrects, then the game's core, then any other.
import { describe, expect, it } from "vitest";
import type { Item, Package } from "../src/items/items";
import { NameIndex } from "../src/packages/resolve";

const pkg = (key: string, extra: Partial<Package> = {}): Package => ({ key, kind: "package", name: key, game: "tow", layer: "book", members: [], includes: [], needsStated: [], ...extra });
const rule = (key: string, name: string, home: string): Item => ({ key, kind: "special-rule", name, homePackage: home });
const game: Item = { key: "tow", kind: "game", name: "TOW", shortName: "tow", core: ["tow.rulebook"] } as unknown as Item;

// "Indomitable" in three books; the first one listed is a book nobody here leans on.
const items: Item[] = [
  game,
  pkg("tow.rulebook", { layer: "core" }),
  pkg("tow.vampire-counts"),
  pkg("tow.ravening-hordes"),
  pkg("tow.tomb-kings", { partOf: "tow.ravening-hordes" }),
  pkg("tow.tomb-kings-journal", { needsStated: ["tow.tomb-kings"] }),
  pkg("tow.settras-fury", { needsStated: ["tow.tomb-kings-journal"] }),
  pkg("tow.empire"),
  pkg("tow.fof-faq", { layer: "faq", corrects: ["tow.tomb-kings"] }),
  rule("tow.rule.indomitable", "Indomitable", "tow.vampire-counts"),
  rule("tow.rule.indomitable.tomb-kings", "Indomitable", "tow.tomb-kings"),
  rule("tow.rule.cleaving-blow", "Cleaving Blow", "tow.vampire-counts"),
  rule("tow.rule.cleaving-blow.rulebook", "Cleaving Blow", "tow.rulebook"),
];

describe("the nearest copy of a name", () => {
  const index = new NameIndex(items);
  it("is the book's own, when it has one", () => {
    expect(index.find("Indomitable", ["special-rule"], "tow.vampire-counts")).toBe("tow.rule.indomitable");
    expect(index.find("Indomitable", ["special-rule"], "tow.tomb-kings")).toBe("tow.rule.indomitable.tomb-kings");
  });
  it("is in a book it needs, or that one needs, before any other book", () => {
    expect(index.find("Indomitable", ["special-rule"], "tow.tomb-kings-journal")).toBe("tow.rule.indomitable.tomb-kings");
    expect(index.find("Indomitable", ["special-rule"], "tow.settras-fury")).toBe("tow.rule.indomitable.tomb-kings");
  });
  it("is in a book an FAQ corrects, for the FAQ's patches", () => {
    expect(index.find("Indomitable", ["special-rule"], "tow.fof-faq")).toBe("tow.rule.indomitable.tomb-kings");
  });
  it("is in the core, before a book nothing leans on", () => {
    expect(index.find("Cleaving Blow", ["special-rule"], "tow.empire")).toBe("tow.rule.cleaving-blow.rulebook");
  });
  it("is the first one when nothing is nearer", () => {
    expect(index.find("Indomitable", ["special-rule"], "tow.empire")).toBe("tow.rule.indomitable");
  });
});
