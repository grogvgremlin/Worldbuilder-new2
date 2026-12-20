// Pick-up as a sandbox; presets; FAQs with their book; clashes on upload; backup.
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { Context, Equipment, Game, Item, Package, Source, Unit } from "../src/items/items";
import { chooseFaq, copyContext, fromPreset, offered, readContext, switchOn } from "../src/context/context";
import { planUpload, refreshLibrary } from "../src/library/library";
import { AppData } from "../src/app/app-data";
import { MemoryStore } from "../src/store/store";
import { downloadFullYaml } from "../src/library/upload";
import { loadFolder } from "./helpers";
import { readFolder } from "./read-folder";

const { items } = loadFolder(readFolder(join(__dirname, "fixtures/tow-sample")));
const tow = items.find((i): i is Game => i.kind === "game")!;
const pkg = (key: string, extra: Partial<Package>): Package => ({ key, kind: "package", name: key, game: "tow", layer: "book", members: [], includes: [], needsStated: [], ...extra });

describe("presets", () => {
  it("TOW basic: every army in Forces of Fantasy, Standard composition; Ravening Hordes reported missing", () => {
    const preset = tow.presets!.find((p) => p.name === "TOW basic")!;
    const { context, missing } = fromPreset("Friday", tow, preset, items);
    expect(missing).toEqual(["Ravening Hordes"]);
    expect(readContext(context, items).on.has("tow.the-empire")).toBe(true);
    expect(context.composition).toEqual([{ package: "tow.standard-composition", on: true }]);
    expect(context.sandbox).toBe("pickup");
  });
  it("TOW core only: nothing but the core", () => {
    const { context } = fromPreset("x", tow, tow.presets![0], items);
    expect(context.books).toEqual([]);
  });
  it("a copy has the same set-up, a new key and name", () => {
    const { context } = fromPreset("Friday", tow, tow.presets![1], items);
    const copy = copyContext(context, [...items, context]);
    expect(copy.key).not.toBe(context.key);
    expect(copy.name).toBe("Friday (copy)");
    expect(copy.books).toEqual(context.books);
  });
});

describe("FAQs: an option, latest by default (owner, 19 Dec)", () => {
  // Three FAQs for the Empire, each with its bibliography entry's date; one for Forces of Fantasy.
  const dated = (p: Package, published: string): Item[] => [p, { key: `tow.source.${p.key}`, kind: "source", name: p.name, homePackage: p.key, published } as Source];
  const faqs: Item[] = [
    ...dated(pkg("tow.empire-faq-1-1", { layer: "faq", corrects: ["tow.the-empire"], version: "1.1" }), "2024-07-23"),
    ...dated(pkg("tow.empire-faq-1-10", { layer: "faq", corrects: ["tow.the-empire"], version: "1.10" }), "2026-06-05"),
    ...dated(pkg("tow.empire-faq-1-2", { layer: "faq", corrects: ["tow.the-empire"], version: "1.2" }), "2024-12-19"),
    ...dated(pkg("tow.fof-faq", { layer: "faq", corrects: ["tow.forces-of-fantasy"], version: "1.5.3" }), "2026-06-05"),
  ];
  const all: Item[] = [...items, ...faqs];
  const empireOn = switchOn(fromPreset("x", tow, null, all).context, "tow.the-empire", all);
  const faqsIn = (c: Context) => readContext(c, all).packages.filter((p) => p.on && p.key.includes("faq")).map((p) => p.key).sort();

  it("switching a book on brings nothing else; the option gives each book its latest FAQ, an army's book's too", () => {
    expect(empireOn.faqs).toEqual([]);
    expect(faqsIn(empireOn)).toEqual(["tow.empire-faq-1-10", "tow.fof-faq"]);
    const latest = readContext(empireOn, all).packages.find((p) => p.key === "tow.empire-faq-1-10")!;
    expect(latest).toMatchObject({ how: "faq option", neededBy: ["The Empire of Man"] });
  });

  it("gives none when the option says none", () => {
    expect(faqsIn({ ...empireOn, faqOption: "none" })).toEqual([]);
  });

  it("lets a book have a version chosen by hand, or none, or go back to the option", () => {
    const v12 = chooseFaq(empireOn, "tow.the-empire", "tow.empire-faq-1-2", all);
    expect(faqsIn(v12)).toEqual(["tow.empire-faq-1-2", "tow.fof-faq"]);
    const none = chooseFaq(v12, "tow.the-empire", "none", all);
    expect(faqsIn(none)).toEqual(["tow.fof-faq"]);
    expect(faqsIn(chooseFaq(none, "tow.the-empire", "option", all))).toEqual(["tow.empire-faq-1-10", "tow.fof-faq"]);
  });

  it("gives the rules as of a date: the latest FAQ published by then, for every book or for one", () => {
    expect(faqsIn({ ...empireOn, rulesAsOf: "2025-08-02" })).toEqual(["tow.empire-faq-1-2"]);
    expect(faqsIn({ ...empireOn, rulesAsOf: "2024-01-01" })).toEqual([]);
    expect(faqsIn({ ...empireOn, rulesAsOfByBook: { "tow.the-empire": "2024-08-01" } })).toEqual(["tow.empire-faq-1-1", "tow.fof-faq"]);
  });

  it("doesn't offer a book published after the date, and warns of one already on", () => {
    const later = dated(pkg("tow.later-book", { layer: "book", name: "Later Book" }), "2026-01-01");
    const withLater: Item[] = [...all, ...later];
    const asOf = { ...fromPreset("x", tow, null, withLater).context, rulesAsOf: "2025-08-02" };
    expect([...offered(asOf, withLater).values()].flat().map((p) => p.key)).not.toContain("tow.later-book");
    expect(readContext(switchOn(asOf, "tow.later-book", withLater), withLater).warnings).toContain("Later Book was published after 2025-08-02 (rules as of 2025-08-02)");
  });

  it("an FAQ correcting several books (one document, its journals too) comes in with any of them, and brings none of the others", () => {
    const journal = pkg("tow.empire-journal", { name: "Empire journal" });
    const both = dated(pkg("tow.fof-faq-2", { layer: "faq", corrects: ["tow.forces-of-fantasy", "tow.empire-journal"], version: "1.6" }), "2026-07-01");
    const withJournal: Item[] = [...items, journal, ...both];
    const journalOn = switchOn(fromPreset("x", tow, null, withJournal).context, "tow.empire-journal", withJournal);
    const view = readContext(journalOn, withJournal);
    expect(view.on.has("tow.fof-faq-2")).toBe(true);
    expect(view.on.has("tow.forces-of-fantasy")).toBe(false);
    expect(view.on.has("tow.the-empire")).toBe(false);
  });
  it("an FAQ uploaded before a book it corrects names it by its id, and is linked when the book comes", () => {
    const faq = pkg("tow.fof-faq-2", { layer: "faq", corrects: ["tow.forces-of-fantasy", "tow-empire-journal"] });
    const before = refreshLibrary([...items, faq]).items;
    expect((before.find((i) => i.key === "tow.fof-faq-2") as Package).corrects).toEqual(["tow.forces-of-fantasy", "tow-empire-journal"]);
    const journal = pkg("tow.empire-journal", { name: "Empire journal", bookId: "tow-empire-journal" });
    const after = planUpload(before, [journal]).library;
    expect((after.find((i) => i.key === "tow.fof-faq-2") as Package).corrects).toEqual(["tow.forces-of-fantasy", "tow.empire-journal"]);
  });

  it("a preset can say the option and the date", () => {
    const { context } = fromPreset("x", tow, { name: "Aug 25", "faq option": "latest", "rules as of": "2025-08-02" }, all);
    expect(context).toMatchObject({ faqOption: "latest", rulesAsOf: "2025-08-02" });
  });
});

describe("the core", () => {
  it("needs only what it states: a name in it that a book defines doesn't draw that book in", () => {
    const rulebook = items.find((i): i is Package => i.key === "tow.rulebook")!;
    const empireUnit = items.find((i): i is Unit => i.kind === "unit" && i.homePackage === "tow.the-empire")!;
    // A rulebook rule naming an Empire unit's key (as the app's Bretonnian horse names Bred for Barding).
    const naming = { key: "tow.equipment.test-kit", kind: "equipment", name: "Test Kit", homePackage: "tow.rulebook", type: "hand weapon", countsAs: [{ name: empireUnit.name, item: empireUnit.key }], aliases: [], stats: {}, rules: [] } as Equipment;
    const all: Item[] = [...items.filter((i) => i !== rulebook), { ...rulebook, members: [...rulebook.members, naming.key] }, naming];
    const { context } = fromPreset("x", tow, null, all);
    expect(readContext(context, all).on.has("tow.the-empire")).toBe(false);
  });
});

describe("clashes on upload", () => {
  const hw = items.find((i): i is Equipment => i.key === "tow.equipment.hand-weapon")!;
  const orcs = pkg("tow.orcs", { name: "Orcs & Goblins", members: ["tow.equipment.hand-weapon", "tow.equipment.choppa"] });
  const choppa: Equipment = { ...hw, key: "tow.equipment.choppa", name: "Choppa", homePackage: "tow.orcs", aliases: [] };

  it("same name, same content: kept once, not a clash", () => {
    const plan = planUpload(items, [orcs, { ...hw, homePackage: "tow.orcs" }, choppa]);
    expect(plan.clashes).toEqual([]);
    expect(plan.shared.map((i) => i.key)).toEqual(["tow.equipment.hand-weapon"]);
    expect(plan.library.find((i) => i.key === "tow.equipment.hand-weapon")!.homePackage).toBe("tow.rulebook");
  });

  it("same name, different content: a clash to choose; nothing added until chosen", () => {
    const theirs: Equipment = { ...hw, homePackage: "tow.orcs", text: "Orc hand weapons are different" };
    const plan = planUpload(items, [orcs, theirs, choppa]);
    expect(plan.clashes.map((c) => c.key)).toEqual(["tow.equipment.hand-weapon"]);
    expect(plan.undecided).toBe(true);

    const keep = planUpload(items, [orcs, theirs, choppa], { "tow.equipment.hand-weapon": "existing" });
    expect(keep.library.find((i) => i.key === "tow.equipment.hand-weapon")).toMatchObject({ homePackage: "tow.rulebook" });

    const take = planUpload(items, [orcs, theirs, choppa], { "tow.equipment.hand-weapon": "new" });
    expect(take.library.find((i) => i.key === "tow.equipment.hand-weapon")).toMatchObject({ homePackage: "tow.orcs", text: "Orc hand weapons are different" });
    expect((take.library.find((i) => i.key === "tow.rulebook") as Package).members).not.toContain("tow.equipment.hand-weapon");

    const both = planUpload(items, [orcs, theirs, choppa], { "tow.equipment.hand-weapon": "both" });
    const lib = both.library;
    expect(lib.find((i) => i.key === "tow.equipment.hand-weapon")).toMatchObject({ homePackage: "tow.rulebook" });
    expect(lib.find((i) => i.key === "tow.equipment.hand-weapon.orcs")).toMatchObject({ homePackage: "tow.orcs", name: "Hand Weapon" });
    // Each book's names find their own: the Empire's units still use the rulebook's.
    const smt = lib.find((i): i is Unit => i.key === "tow.unit.state-missile-troops")!;
    expect(smt.rows[0].equipment[0].item).toBe("tow.equipment.hand-weapon");
    // Uploading the Orc book again remembers "keep both".
    const again = planUpload(lib, [orcs, theirs, choppa]);
    expect(again.undecided).toBe(false);
  });
});

describe("backup", () => {
  it("everything (library, set-ups, lists) saves to one file and restores; removing the library keeps set-ups", async () => {
    const app = new AppData(new MemoryStore());
    await app.load();
    await app.accept(planUploadDraft(app));
    const { context } = fromPreset("Friday", tow, tow.presets![1], app.items);
    await app.putItem(context);
    const file = new TextDecoder().decode(downloadFullYaml(app.everything(), "b.yaml").bytes);

    const other = new AppData(new MemoryStore());
    await other.load();
    expect(await other.restore(file)).toEqual([]);
    expect(other.items.map((i) => i.key).sort()).toEqual(app.items.map((i) => i.key).sort());

    await other.wipeLibrary();
    expect(other.items.map((i) => i.kind).sort()).toEqual(["context", "sandbox"]);
    expect((other.items.find((i) => i.kind === "context") as Context).name).toBe("Friday");
  });
});

function planUploadDraft(app: AppData) {
  return { fileNames: [], problems: [], uploaded: items, choices: {}, plan: planUpload(app.items, items) };
}

describe("items stored before race dimensions", () => {
  it("are brought up to date: race, tree, rank become a profile", async () => {
    const { upgradeItem } = await import("../src/items/race-dimensions");
    expect(upgradeItem({ key: "tow.race.human.core.base", kind: "race-profile", name: "Human · Core · Base", race: "Human", stats: {}, rules: [] })).toEqual({ key: "tow.race.human.core.base", kind: "race-profile", name: "Human · Core · Base", profile: { Race: "Human" }, stats: {}, rules: [] });
  });
});

describe("a list stored with battle marks (a short-lived build)", () => {
  it("drops them when read", async () => {
    const { upgradeItem } = await import("../src/items/race-dimensions");
    expect(upgradeItem({ key: "roster.x", kind: "roster", battle: { units: {} } })).toEqual({ key: "roster.x", kind: "roster" });
  });
});
