// The whole TOW data from the private data repo: import, then every round trip.
// Skipped where ../worldbuilder-data isn't checked out (the data is private and never in this repo).
import { describe, expect, it } from "vitest";
import type { Item, Package } from "../src/items/items";
import { readFullYaml, writeFullYaml } from "../src/packages/full-yaml";
import * as formats from "../src/packages/formats";
import { exportSheets, importSheets } from "../src/packages/import-export";
import { cleanFolderToSheets, sheetsToCleanFolder } from "../src/packages/clean-layout";
import { foundNeeds } from "../src/packages/resolve";
import { planUpload, refreshLibrary } from "../src/library/library";
import { readCsv } from "../src/sheets/csv";
import { cellDifferences, loadFolder, saveFolder } from "./helpers";
import { hasTowData, readFolder, TOW_DATA } from "./read-folder";

describe.skipIf(!hasTowData)("TOW data from the data repo", () => {
  // Read only where the data is checked out: a skipped suite's body still runs when tests are collected.
  const files = hasTowData ? readFolder(TOW_DATA) : {};
  const first = loadFolder(files);
  const byKey = (items: Item[]) => new Map(items.map((i) => [i.key, i]));

  it("imports with no problems; the lores, specialisms and names in conditions or brackets become stubs", () => {
    expect(first.problems).toEqual([]);
    expect(new Set(first.stubbed.map((u) => u.name))).toEqual(
      new Set([
        // The lores are the rulebook's now (sweep, 28 Nov); the Witch Hunter's specialisms aren't entered.
        "The Witch", "The Revenant", "The Mutant", "The Daemon",
        // In conditions (owner, 23 Nov): +2 [Only(Charging)] … (Strike Last is the rulebook's now: sweep, 28 Nov)
        "Charging", "Riding", "Mounted", "Commanders of the Empire", "Imperial Wizard", "non-magical template",
      ]),
    );
    const stubs = first.items.find((i) => i.key === "tow.the-empire.stubs") as Package;
    expect(stubs.stubsFor).toBe("tow.the-empire");
  });

  it("gives back every cell as typed", () => {
    expect(cellDifferences(files, saveFolder(first.items), readCsv)).toEqual([]);
  });

  it("round-trips through the folder and a zip", async () => {
    expect(loadFolder(saveFolder(first.items)).items).toEqual(first.items);
    const zipped = await formats.zipToFolder(formats.folderToZip(saveFolder(first.items), "tow"));
    expect(loadFolder(zipped).items).toEqual(first.items);
  });

  // The first trip gives each package its book id and kind (the sheet layout has none); from then on
  // a download uploads again as exactly the same items.
  const viaClean = (items: Item[]) => {
    const problems: formats.Problem[] = [];
    const read = importSheets(cleanFolderToSheets(sheetsToCleanFolder(exportSheets(items)), [], problems));
    return { items: refreshLibrary(read.items).items, problems: [...problems, ...read.problems] };
  };
  const once = hasTowData ? viaClean(first.items) : { items: [], problems: [] };

  it("round-trips the whole game through the upload layout (a download uploads again as it is)", () => {
    expect(once.problems).toEqual([]);
    // The first trip also gives every book its bibliography entry (a source).
    const firstKeys = new Set(first.items.map((i) => i.key));
    expect(first.items.filter((i) => !once.items.some((o) => o.key === i.key))).toEqual([]);
    expect([...new Set(once.items.filter((i) => !firstKeys.has(i.key)).map((i) => i.kind))]).toEqual(["source"]);
    const twice = viaClean(once.items);
    expect(twice.problems).toEqual([]);
    expect(twice.items).toEqual(once.items);
  });

  it("round-trips each book through the upload layout, on its own", () => {
    const all = once.items;
    for (const pkg of all.filter((i): i is Package => i.kind === "package" && !i.stubsFor && !i.partOf && !i.setIn)) {
      const problems: formats.Problem[] = [];
      const keys = all.filter((i): i is Package => i.kind === "package" && (i.key === pkg.key || i.partOf === pkg.key || i.setIn === pkg.key)).map((p) => p.key);
      const files = sheetsToCleanFolder(exportSheets(all, keys), all);
      const others = all.filter((i) => !keys.includes(i.key) && !(i.homePackage && keys.includes(i.homePackage)));
      const read = importSheets(cleanFolderToSheets(files, others, problems), others);
      expect([...problems, ...read.problems], pkg.key).toEqual([]);
      // Through the upload plan, as the app does: a name another book also has stays that book's own.
      const library = planUpload(all, read.items).library;
      for (const item of all) expect(byKey(library).get(item.key), item.key).toEqual(item);
    }
  });

  it("writes full YAML and reads back the same items", () => {
    const back = readFullYaml(writeFullYaml(first.items));
    expect(back.problems).toEqual([]);
    expect(back.items).toEqual(first.items);
  });

  it("finds what The Empire needs from what its units name", () => {
    const empire = first.items.find((i) => i.key === "tow.the-empire") as Package;
    const needs = foundNeeds(empire, first.items);
    expect([...needs.keys()].sort()).toEqual(["tow.races", "tow.rulebook", "tow.the-empire.stubs"]);
    expect(needs.get("tow.rulebook")).toContain("Close Order");
    expect(empire.needsStated).toEqual(["tow.forces-of-fantasy"]);
  });

  it("finds what the Dwarfs need, and nothing of the Empire's", () => {
    const dwarfs = first.items.find((i) => i.key === "tow.dwarfen-mountain-holds") as Package;
    const needs = foundNeeds(dwarfs, first.items);
    expect([...needs.keys()].sort()).toEqual(["tow.races", "tow.rulebook"]);
    expect(dwarfs.needsStated).toEqual(["tow.forces-of-fantasy"]);
  });
});
