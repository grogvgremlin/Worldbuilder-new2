// The Library journey, through the same AppData the screens call: upload a game (in the upload
// layout) into an empty library, review the draft, add it, find it again after the app is reopened.
// Only the upload layout is read, and downloads are in it: what's downloaded uploads again as it is.
// The old package layout and other files are turned away with a reason.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { AppData } from "../src/app/app-data";
import { IndexedDbStore, MemoryStore } from "../src/store/store";
import { folderToZip } from "../src/packages/formats";
import { downloadBookFile, downloadBookYaml, downloadBookZip, downloadGameYaml, downloadGameZip } from "../src/library/upload";
import { readCsv, writeCsv } from "../src/sheets/csv";
import type { Game, Package } from "../src/items/items";
import { readFolder } from "./read-folder";

const zip = folderToZip(readFolder(join(__dirname, "fixtures/tow-sample-clean/tow")), "tow");
const oldLayout = folderToZip(readFolder(join(__dirname, "fixtures/tow-sample")), "tow");

describe("Library journey", () => {
  for (const [label, open] of [
    ["in memory", async () => new MemoryStore()],
    ["IndexedDB", async () => IndexedDbStore.open("journey-" + Math.random())],
  ] as const) {
    it(`uploads a game, reviews it, adds it, and keeps it (${label})`, async () => {
      const store = await open();
      const app = new AppData(store);
      await app.load();
      expect(app.items.map((i) => i.key)).toEqual(["pickup"]); // only the permanent Pick-up sandbox

      const draft = await app.readDraft([{ name: "tow.zip", bytes: zip }]);
      expect(draft.problems).toEqual([]);
      expect(draft.plan.added.length).toBeGreaterThan(20);
      expect(draft.plan.changed).toEqual([]);
      expect(app.items.map((i) => i.key)).toEqual(["pickup"]); // nothing lands before it's accepted

      await app.accept(draft);
      const reopened = new AppData(store);
      await reopened.load();
      expect(reopened.items.map((i) => i.key).sort()).toEqual(app.items.map((i) => i.key).sort());

      // The same upload again changes nothing.
      const again = await reopened.readDraft([{ name: "tow.zip", bytes: zip }]);
      expect(again.plan.added).toEqual([]);
      expect(again.plan.changed).toEqual([]);
    });
  }

  it("uploads its own downloads again as they are: the game and a book, as a folder or one file", async () => {
    const app = new AppData(new MemoryStore());
    await app.accept(await app.readDraft([{ name: "tow.zip", bytes: zip }]));
    const game = app.items.find((i): i is Game => i.kind === "game")!;
    const empire = app.items.find((i) => i.key === "tow.the-empire") as Package;
    for (const d of [downloadGameZip(app.items, game), downloadGameYaml(app.items, game)]) {
      // Into an empty library: the same items as the upload it came from.
      const fresh = new AppData(new MemoryStore());
      const draft = await fresh.readDraft([{ name: d.fileName, bytes: d.bytes }]);
      expect(draft.problems).toEqual([]);
      await fresh.accept(draft);
      expect(fresh.items.map((i) => JSON.stringify(i)).sort()).toEqual(app.items.map((i) => JSON.stringify(i)).sort());
    }
    for (const d of [downloadBookZip(app.items, empire), downloadBookYaml(app.items, empire)]) {
      // Back onto the device it came from: nothing changes.
      const again = await app.readDraft([{ name: d.fileName, bytes: d.bytes }]);
      expect(again.problems).toEqual([]);
      expect(again.plan.added).toEqual([]);
      expect(again.plan.changed).toEqual([]);
    }
  });

  it("uploads one file of a book on the device: the book is read again with it", async () => {
    const app = new AppData(new MemoryStore());
    await app.accept(await app.readDraft([{ name: "tow.zip", bytes: zip }]));
    const empire = app.items.find((i) => i.key === "tow.the-empire") as Package;
    const units = downloadBookFile(app.items, empire, "units.csv");
    expect(units.fileName).toBe("the-empire-units.csv");
    const same = await app.readDraft([{ name: units.fileName, bytes: units.bytes }]);
    expect(same.problems).toEqual([]);
    expect(same.plan.changed).toEqual([]);

    // One cost changed: one unit changed, nothing else.
    const sheet = readCsv(new TextDecoder().decode(units.bytes));
    const row = sheet.rows.find((r) => r["Type"] === "Unit" && /^\d+/.test(r["Cost"]))!;
    row["Cost"] = row["Cost"].replace(/^\d+/, (n) => String(Number(n) + 1));
    const edited = writeCsv(sheet);
    const draft = await app.readDraft([{ name: "units.csv", bytes: new TextEncoder().encode(edited) }]);
    expect(draft.problems).toEqual([]);
    expect(draft.plan.changed.map((c) => c.name)).toEqual([row["Unit"]]);
  });

  it("turns away other files and the old layout, saying why", async () => {
    const app = new AppData(new MemoryStore());
    const sheet = await app.readDraft([{ name: "the-empire.xlsx", bytes: new Uint8Array([1, 2, 3]) }]);
    expect(sheet.problems.map((p) => p.where)).toEqual(["the-empire.xlsx"]);
    const noBook = await app.readDraft([{ name: "units.csv", bytes: new TextEncoder().encode("Unit,Type,Book\nX,Unit,tow-nowhere\n") }]);
    expect(noBook.problems[0].message).toMatch(/no book with the id "tow-nowhere"/);
    const old = await new AppData(new MemoryStore()).readDraft([{ name: "old.zip", bytes: oldLayout }]);
    expect(old.problems[0].message).toMatch(/old layout/);
    expect(old.plan.added).toEqual([]);
  });
});

describe("Friday pick-up game journey", () => {
  it("starts a game, switches on the Empire, builds a list, and finds it all after reopening", async () => {
    const { newContext, switchOn } = await import("../src/context/context");
    const { addUnit, armyListsIn, newRoster, viewRoster } = await import("../src/lists/roster");
    const store = new MemoryStore();
    const app = new AppData(store);
    await app.accept(await app.readDraft([{ name: "tow.zip", bytes: zip }]));
    const tow = app.items.find((i): i is Game => i.kind === "game")!;
    const friday = switchOn(newContext("Friday night", tow, app.items), "tow.the-empire", app.items);
    await app.putItem(friday);
    const empire = armyListsIn(friday, app.items)[0];
    let roster = newRoster("Empire 1,000", friday, empire, 1000, app.items);
    roster = addUnit(roster, app.items.find((i) => i.key === "tow.unit.state-missile-troops") as never, app.items);
    await app.putItem(roster);

    const reopened = new AppData(store);
    await reopened.load();
    const back = reopened.items.find((i) => i.key === roster.key)!;
    expect(viewRoster(back as never, reopened.items).total).toBe(70);

    // A new upload of the library leaves pick-up games and lists alone.
    const again = await reopened.readDraft([{ name: "tow.zip", bytes: zip }]);
    await reopened.accept(again);
    expect(reopened.items.find((i) => i.key === roster.key)).toBeDefined();
    expect(reopened.items.find((i) => i.key === friday.key)).toBeDefined();
  });
});
