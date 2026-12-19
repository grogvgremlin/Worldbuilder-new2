// The bibliography: every book has an entry; entries carry tags (owner, 19 Dec: "to be able to filter
// by tag, eg Empire entries"), a date and, for an FAQ, its version; they go up and come down in book.yaml.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Item, Source } from "../src/items/items";
import { cleanFolderToSheets, sheetsToCleanFolder } from "../src/packages/clean-layout";
import { exportSheets, importSheets } from "../src/packages/import-export";
import { byDate, entryLine, hasTag, kindOf, publishedBy, tagsIn, yearOf } from "../src/library/bibliography";
import { readFolder } from "./read-folder";

const clean = readFolder(join(__dirname, "fixtures/tow-sample-clean/tow"));
const FAQ = "faqs/forces-of-fantasy-faq/book.yaml";

function read(files: Record<string, string>): Item[] {
  const problems: { where: string; message: string }[] = [];
  const result = importSheets(cleanFolderToSheets(files, [], problems));
  expect([...problems, ...result.problems]).toEqual([]);
  return result.items;
}

const withTags = {
  ...clean,
  "forces-of-fantasy/book.yaml": clean["forces-of-fantasy/book.yaml"].replace("published: 2024", "published: 2024-01-20\ntags: [Empire, Dwarfs]"),
  [FAQ]: "id: tow-forces-of-fantasy-faq\ntitle: Forces of Fantasy FAQ v1.1\ngame: tow\nkind: faq\nsection: FAQs\nversion: '1.1'\ncorrects: tow-forces-of-fantasy\npublished: 2024-07-23\ntags: [Empire]\nneeds: [tow-forces-of-fantasy]\n",
};
const sources = (items: Item[]) => items.filter((i): i is Source => i.kind === "source");

describe("the bibliography", () => {
  const items = read(withTags);

  it("has an entry for every book, the app and armies only when they say something of themselves", () => {
    expect(sources(items).map((s) => s.name).sort()).toEqual(["Forces of Fantasy", "Forces of Fantasy FAQ v1.1", "Warhammer: the Old World rulebook"]);
  });

  it("reads tags and full dates from book.yaml", () => {
    const fof = sources(items).find((s) => s.name === "Forces of Fantasy")!;
    expect(fof).toMatchObject({ published: "2024-01-20", tags: ["Empire", "Dwarfs"], by: "Games Workshop" });
  });

  it("filters by tag, and says each entry's kind, year, date and version", () => {
    const all = sources(items);
    expect(tagsIn(all)).toEqual(["Dwarfs", "Empire"]);
    expect(all.filter((s) => hasTag(s, "empire")).map((s) => s.name).sort()).toEqual(["Forces of Fantasy", "Forces of Fantasy FAQ v1.1"]);
    expect(all.filter((s) => hasTag(s, "")).length).toBe(3);
    const faq = all.find((s) => s.name.includes("FAQ"))!;
    expect(kindOf(faq, items)).toBe("faq");
    expect(yearOf(faq)).toBe("2024");
    expect(entryLine(faq, items)).toBe("2024-07-23 · v1.1");
    expect([...all].sort(byDate).map((s) => s.published)).toEqual(["2024", "2024-01-20", "2024-07-23"]);
  });

  it("writes them back to book.yaml as they came", () => {
    const files = sheetsToCleanFolder(exportSheets(items), items);
    expect(files["forces-of-fantasy/book.yaml"]).toContain("tags: [Empire, Dwarfs]");
    expect(files["forces-of-fantasy/book.yaml"]).toContain("published: 2024-01-20");
    expect(read(files)).toEqual(items);
  });
  it("counts a year or a month alone as its first day when asked what was out by a date", () => {
    expect(publishedBy("2024", "2024-01-01")).toBe(true);
    expect(publishedBy("2025-07", "2025-06-30")).toBe(false);
    expect(publishedBy("2025-07", "2025-07-01")).toBe(true);
    expect(publishedBy("2025-06-19", "2025-06-18")).toBe(false);
    expect(publishedBy(undefined, "2025-06-18")).toBe(true);
  });
});
