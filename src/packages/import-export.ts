// Game and package sheets -> stored items, and stored items -> sheets.
// Data structure: rebuild/data-structure.md §2–5. Names are matched afterwards, across the whole
// library, by `refreshLibrary` (library.ts), which also makes the stubs.

import { readBasedOn, writeBasedOn } from "../library/based-on";
import type { AliasList, Ally, ArmyList, CompositionRule, Equipment, Game, GamePreset, GameSetting, Item, Lore, MagicItem, Spell, Package, Patch, RaceProfile, SettingValue, SlotKind, Source, SpecialRule, TroopType, Unit } from "../items/items";
import { slug } from "../items/keys";
import { dimensionsOf } from "../items/race-dimensions";
import type { Row } from "../sheets/csv";
import { PATCH_TABS, TABS, type GameSheets, type PackageSheets, type TabId } from "./package-sheets";
import * as tabs from "./sheet-tabs";
import { unitAsPrinted } from "../rules/race-deltas";
import { readPatchRows, writePatchRows } from "./patch-tabs";

export type ImportResult = { items: Item[]; problems: tabs.Problem[] };

// --- Reading ------------------------------------------------------------------------------------

// `known` is what's on the device already: an upload of packages only finds its game there,
// and package names (part of, needs, core) may refer to packages already loaded.
export function importSheets(sheets: GameSheets, known: Item[] = []): ImportResult {
  const problems: tabs.Problem[] = [];
  const items: Item[] = [];
  let game: Game | undefined;
  if (sheets.game) {
    game = readGameInfo(sheets.game);
    items.push(game);
  }

  const packages: { pkg: Package; info: Record<string, unknown> }[] = [];
  const parentsFirst = [...sheets.packages].sort((a, b) => a.folder.localeCompare(b.folder));
  for (const sheet of parentsFirst) {
    const shortName = String(sheet.info["game"] ?? game?.shortName ?? "");
    const gameHere = game?.shortName === shortName ? game : known.find((i): i is Game => i.kind === "game" && i.shortName === shortName);
    if (!gameHere) {
      problems.push({ where: sheet.folder, message: `the game "${shortName}" isn't on the device: upload the game first` });
      continue;
    }
    const pkg = readPackageInfo(sheet, gameHere);
    packages.push({ pkg, info: sheet.info });
    items.push(pkg, ...readPackageTabs(sheet, pkg, gameHere, problems).map(readBasedOn));
  }

  // Package names (core, part of, needs) to keys.
  // A composition set may share its book's name (Battle March): a book is found as the book, a
  // composition (the default one) as the set.
  const isSet = (p: Package, info?: Record<string, unknown>) => !!p.setIn || typeof info?.["set in"] === "string";
  const allPackages = [...known.filter((i): i is Package => i.kind === "package").map((p) => ({ p, set: isSet(p) })), ...packages.map(({ pkg, info }) => ({ p: pkg, set: isSet(pkg, info) }))];
  const byName = new Map([...allPackages.filter((x) => x.set), ...allPackages.filter((x) => !x.set)].map((x) => [x.p.name, x.p.key]));
  const setByName = new Map([...allPackages.filter((x) => !x.set), ...allPackages.filter((x) => x.set)].map((x) => [x.p.name, x.p.key]));
  const findPackage = (name: string, where: string, names = byName): string => {
    const key = names.get(name);
    if (!key) problems.push({ where, message: `no package called "${name}"` });
    return key ?? name;
  };
  if (game) game.core = game.core.map((n) => findPackage(n, "game.yaml, core"));
  if (game?.defaultComposition) game.defaultComposition = game.defaultComposition.map((n) => findPackage(n, "game.yaml, default composition", setByName));
  for (const { pkg, info } of packages) {
    const where = `${pkg.key}, package settings`;
    if (typeof info["part of"] === "string") pkg.partOf = findPackage(info["part of"], where);
    // A book an FAQ corrects that isn't loaded is kept as written; the library links it when it comes.
    if (info["corrects"] !== undefined) pkg.corrects = asList(info["corrects"]).map((n) => byName.get(n) ?? n);
    if (typeof info["set in"] === "string") pkg.setIn = findPackage(info["set in"], where);
    pkg.needsStated = asList(info["needs"]).map((n) => findPackage(n, where));
  }

  keepBothBooks(items, packages.map((p) => p.pkg));
  checkDuplicateKeys(items, problems);
  return { items, problems };
}

function readPackageTabs(sheet: PackageSheets, pkg: Package, game: Game, problems: tabs.Problem[]): Item[] {
  const ctx: tabs.TabContext = { game: game.shortName, packageKey: pkg.key, packageName: pkg.name, file: "", problems, dimensions: dimensionsOf(game), stats: game.statlines.model.length ? game.statlines.model : undefined };
  const items: Item[] = [];
  const army: { list: ArmyList | null } = { list: null };
  const patches = new Map<string, Patch>(); // by name: rows sharing a name are one patch, across tabs
  for (const tab of TABS) {
    const typed = sheet.tabs[tab.id];
    if (!typed || typed.length === 0) continue;
    // Every column present, blank where the upload left it out.
    const rows = typed.map((r) => ({ ...Object.fromEntries(tab.columns.map((c) => [c, ""])), ...r })); // columns beyond the tab's own (a 4th race dimension) kept
    ctx.file = `${sheet.folder}/${tab.file}`;
    if (tab.id in PATCH_TABS) {
      readPatchRows(PATCH_TABS[tab.id as keyof typeof PATCH_TABS], rows, ctx, patches);
      continue;
    }
    for (const item of readTab(tab.id, rows, ctx, game.categories, (list) => (army.list = mergeArmyList(army.list, list)))) {
      if (item.kind === "composition-rule" && army.list) army.list.composition.push(item.key);
      pkg.members.push(item.key);
      items.push(item);
    }
  }
  if (army.list) {
    pkg.members.unshift(army.list.key);
    items.push(army.list);
  }
  for (const patch of patches.values()) {
    pkg.members.push(patch.key);
    items.push(patch);
  }
  return items;
}

function readTab(id: TabId, rows: Row[], ctx: tabs.TabContext, categories: string[], onArmyList: (list: ArmyList) => void): Item[] {
  if (id === "bibliography") return tabs.readSourceRows(rows, ctx);
  if (id === "settings") return tabs.readSettingRows(rows, ctx);
  if (id === "races") return tabs.readRaceRows(rows, ctx);
  if (id === "common links") return tabs.readCommonLinkRows(rows, ctx);
  if (id === "troop types") return tabs.readTroopTypeRows(rows, ctx);
  if (id === "aliases") return tabs.readAliasRows(rows, ctx);
  if (id === "allies") return tabs.readAllyRows(rows, ctx);
  if (id === "rules") return tabs.readRuleRows(rows, ctx);
  if (id === "equipment") return tabs.readEquipmentRows(rows, ctx);
  if (id === "magic items") return tabs.readMagicItemRows(rows, ctx);
  if (id === "spells") return tabs.readSpellRows(rows, ctx);
  if (id === "lores") return tabs.readLoreRows(rows, ctx);
  const result = tabs.readArmyEntryRows(rows, ctx, categories);
  if (result.armyList) onArmyList(result.armyList);
  return [...result.units, ...result.composition, ...result.extending];
}

function mergeArmyList(current: ArmyList | null, next: ArmyList): ArmyList {
  if (!current) return next;
  current.entries.push(...next.entries);
  return current;
}

// Two books in one upload with an item of the same name (the Empire's Steam Gun and the Dwarfs'):
// both are kept, each book using its own (owner, 22 Nov: "keep both"). The copy in the earlier layer
// (core before book before FAQ …; else the first folder) keeps the key; the other is keyed
// <key>.<book>, as the clash review's "keep both" does across uploads. Names find their own book's first.
// Two items with one key inside one book stay a problem.
const LAYER_ORDER = ["core", "book", "faq", "house", "campaign"];

function keepBothBooks(items: Item[], packages: Package[]): void {
  const layer = (item: Item) => LAYER_ORDER.indexOf(packages.find((p) => p.key === item.homePackage)?.layer ?? "campaign");
  const first = new Map<string, Item>();
  for (const item of items) {
    const earlier = first.get(item.key);
    if (!earlier) {
      first.set(item.key, item);
      continue;
    }
    if (!item.homePackage || !earlier.homePackage || item.homePackage === earlier.homePackage) continue;
    const [keeps, moves] = layer(item) < layer(earlier) ? [item, earlier] : [earlier, item];
    const ownKey = `${moves.key}.${moves.homePackage!.split(".").pop()}`;
    // Its own book's items (an army list's entry for it, a unit carrying it) follow it to the new key.
    const oldKey = moves.key;
    for (const other of items) if (other !== moves && other.homePackage === moves.homePackage) renameKey(other, oldKey, ownKey);
    const home = packages.find((p) => p.key === moves.homePackage);
    if (home) home.members = home.members.map((m) => (m === oldKey ? ownKey : m));
    moves.key = ownKey;
    first.set(keeps.key, keeps);
    first.set(ownKey, moves);
  }
}

// Every field of an item (at any depth) that holds exactly `from` is set to `to`; the item's own key too.
function renameKey(value: any, from: string, to: string): void {
  if (Array.isArray(value)) {
    value.forEach((v, i) => (v === from ? (value[i] = to) : renameKey(v, from, to)));
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) v === from ? (value[k] = to) : renameKey(v, from, to);
  }
}

function checkDuplicateKeys(items: Item[], problems: tabs.Problem[]): void {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.key)) problems.push({ where: item.name, message: `two items would have the key ${item.key}` });
    seen.add(item.key);
  }
}

function readGameInfo(y: Record<string, any>): Game {
  const shortName = String(y["short name"]);
  return dropUndefined<Game>({
    key: shortName,
    kind: "game",
    name: String(y["game"]),
    shortName,
    publisher: y["publisher"] === undefined ? undefined : String(y["publisher"]),
    statlines: y["statlines"],
    bounds: y["bounds"],
    measures: y["measures"] ?? [],
    categories: y["categories"] ?? [],
    sections: y["sections"],
    troopTypes: y["troop types"],
    roles: y["roles"],
    contingents: Array.isArray(y["contingents"]) ? y["contingents"].map(readContingentKind) : undefined,
    labelWords: y["label words"] && typeof y["label words"] === "object" ? Object.fromEntries(Object.entries(y["label words"]).map(([k, v]) => [k, String(v)])) : undefined,
    bagOrder: y["bag order"] ?? [],
    core: asList(y["core"]),
    defaultComposition: y["default composition"] === undefined ? undefined : asList(y["default composition"]),
    settings: Array.isArray(y["settings"]) ? y["settings"].map(readGameSetting) : undefined,
    presets: Array.isArray(y["presets"]) ? y["presets"].map(readPreset) : undefined,
    headings: y["headings"] && typeof y["headings"] === "object" ? Object.fromEntries(Object.entries(y["headings"]).map(([k, v]) => [k, String(v)])) : undefined,
    summaries: y["summaries"] && typeof y["summaries"] === "object" ? y["summaries"] : undefined,
    bearerTypes: y["bearer types"] === undefined ? undefined : asList(y["bearer types"]),
    attachments: Array.isArray(y["attachments"]) ? y["attachments"].map(readAttachment) : undefined,
    raceDimensions: Array.isArray(y["race dimensions"]) ? y["race dimensions"].map((d: any) => (d["blank"] ? { name: String(d["name"]), blank: String(d["blank"]) } : { name: String(d["name"]) })) : undefined,
  });
}

// A contingent kind (game.yaml contingents): its name, the composition set it brings, what it leaves out.
function readContingentKind(y: Record<string, any>): NonNullable<Game["contingents"]>[number] {
  return dropUndefined({ name: String(y["name"]), set: y["set"] === undefined ? undefined : String(y["set"]), leavesOut: y["leaves out"] === undefined ? undefined : asList(y["leaves out"]) });
}

function readPreset(y: Record<string, any>): GamePreset {
  const list = (v: unknown) => (v === undefined ? undefined : asList(v));
  return dropUndefined<GamePreset>({
    name: String(y["name"]),
    about: y["about"] === undefined ? undefined : String(y["about"]),
    books: list(y["books"]),
    armies: y["armies"] === "all" ? "all" : undefined,
    faqs: list(y["faqs"]),
    house: list(y["house"]),
    composition: list(y["composition"]),
    settings: y["settings"] ?? undefined,
    "faq option": y["faq option"] === "none" || y["faq option"] === "latest" ? y["faq option"] : undefined,
    "rules as of": y["rules as of"] === undefined ? undefined : String(y["rules as of"]),
  });
}

function readGameSetting(y: Record<string, any>): GameSetting {
  const choices: Record<string, string> = {};
  for (const [label, value] of Object.entries(y["choices"] ?? {})) choices[label] = String(value);
  const setting: GameSetting = { name: String(y["name"]), default: String(y["default"] ?? ""), choices };
  if (y["about"]) setting.about = String(y["about"]);
  return setting;
}

function readPackageInfo(sheet: PackageSheets, game: Game): Package {
  const y = sheet.info;
  const name = String(y["package"] ?? sheet.folder);
  const folder = sheet.folder || slug(name);
  return dropUndefined<Package>({
    key: `${game.shortName}.${folder.split("/").pop()}`,
    kind: "package",
    name,
    game: game.shortName,
    layer: (y["layer"] as Package["layer"]) ?? "book",
    reference: typeof y["reference"] === "string" ? { source: y["reference"] } : undefined,
    notes: typeof y["notes"] === "string" ? y["notes"] : undefined,
    section: typeof y["section"] === "string" ? y["section"] : undefined,
    version: y["version"] === undefined ? undefined : String(y["version"]),
    bookId: typeof y["id"] === "string" ? y["id"] : undefined,
    bookKind: typeof y["book kind"] === "string" ? y["book kind"] : undefined,
    members: [],
    includes: [],
    needsStated: [],
  });
}

// --- Writing ------------------------------------------------------------------------------------

// Every package except the stub packages, which are made again from the names on every import.
export function exportSheets(items: Item[], onlyPackages?: string[]): GameSheets {
  const byKey = new Map(items.map((i) => [i.key, i]));
  const game = items.find((i): i is Game => i.kind === "game");
  const packages = items
    .filter((i): i is Package => i.kind === "package" && !i.stubsFor)
    .filter((p) => !onlyPackages || onlyPackages.includes(p.key))
    .map((p) => exportPackage(p, byKey));
  return { game: game && !onlyPackages ? writeGameInfo(game, byKey) : undefined, packages };
}

export function exportPackage(pkg: Package, byKey: Map<string, Item>): PackageSheets {
  // A based-on item is written with only its own cells filled, and its basis named.
  const members = pkg.members.map((k) => byKey.get(k)).filter((i): i is Item => i !== undefined).map(writeBasedOn);
  const ofKind = <K extends Item["kind"]>(kind: K) => members.filter((i): i is Extract<Item, { kind: K }> => i.kind === kind);
  const parent = pkg.partOf ? (byKey.get(pkg.partOf) as Package | undefined) : undefined;
  const columns: tabs.PackageColumns = parent ? { Package: parent.name, SubPackage: pkg.name } : { Package: pkg.name, SubPackage: "Common" };
  const armyList = (ofKind("army-list") as ArmyList[]).find((l) => !l.extends);
  // A unit's Tier is its first entry's category (later entries are Entry rows).
  const categoryOf = new Map<string, string>();
  for (const e of [...(armyList?.entries ?? [])].reverse()) if (!e.limits && !e.rules && !e.reference) categoryOf.set(e.unit, e.category);

  const sheetTabs: PackageSheets["tabs"] = {};
  const put = (id: TabId, rows: Row[]) => {
    if (rows.length > 0) sheetTabs[id] = rows;
  };
  put("bibliography", ofKind("source").map((i) => tabs.writeSourceRow(i as Source)));
  put("settings", ofKind("setting").map((i) => tabs.writeSettingRow(i as SettingValue)));
  put("races", ofKind("race-profile").map((i) => tabs.writeRaceRow(i as RaceProfile)));
  put("troop types", ofKind("troop-type").map((i) => tabs.writeTroopTypeRow(i as TroopType)));
  put("aliases", ofKind("alias").map((i) => tabs.writeAliasRow(i as AliasList)));
  put("allies", ofKind("ally").map((i) => tabs.writeAllyRow(i as Ally)));
  put("common links", ofKind("slot-kind").map((i) => tabs.writeCommonLinkRow(i as SlotKind)));
  put("rules", ofKind("special-rule").map((i) => tabs.writeRuleRow(i as SpecialRule)));
  put("equipment", ofKind("equipment").flatMap((i) => [tabs.writeEquipmentRow(i as Equipment), ...tabs.profileRows(i as Equipment)]));
  put("magic items", ofKind("magic-item").flatMap((i) => [tabs.writeMagicItemRow(i as MagicItem), ...tabs.profileRows(i as MagicItem)]));
  put("spells", ofKind("spell").map((i) => tabs.writeSpellRow(i as Spell)));
  put("lores", ofKind("lore").flatMap((i) => tabs.writeLoreRows(i as Lore)));
  // Stats back as printed: each unit's race + the difference stored (races-and-units.md §2).
  const all = [...byKey.values()];
  put("units", ofKind("unit").flatMap((u) => tabs.writeUnitRows(unitAsPrinted(u as Unit, all, byKey), categoryOf.get(u.key), columns)));
  const ownUnits = new Set(ofKind("unit").map((u) => u.key));
  const nameOf = (k: string) => byKey.get(k)?.name ?? k.split(".").pop()!;
  const entries = (ofKind("army-list") as ArmyList[]).flatMap((list) => tabs.entryRows(list, list.extends ? new Set() : ownUnits, nameOf, columns));
  put("composition", [...ofKind("composition-rule").map((c) => tabs.writeCompositionRow(c as CompositionRule, columns)), ...entries]);
  for (const [id, kind] of Object.entries(PATCH_TABS)) put(id as TabId, ofKind("patch").flatMap((p) => writePatchRows(p as Patch, kind)));

  const info = dropUndefined<Record<string, unknown>>({
    package: pkg.name,
    id: pkg.bookId,
    game: pkg.game,
    layer: pkg.layer,
    "book kind": pkg.bookKind,
    "set in": pkg.setIn ? byKey.get(pkg.setIn)?.name ?? pkg.setIn : undefined,
    "part of": parent?.name,
    reference: pkg.reference?.source,
    needs: pkg.needsStated.length ? pkg.needsStated.map((k) => byKey.get(k)?.name ?? k) : undefined,
    section: pkg.section,
    corrects: pkg.corrects?.length ? pkg.corrects.map((k) => byKey.get(k)?.name ?? k) : undefined,
    version: pkg.version,
    notes: pkg.notes,
  });
  return { folder: packageFolder(pkg, byKey), info, tabs: sheetTabs };
}

export function packageFolder(pkg: Package, byKey: Map<string, Item>): string {
  const own = pkg.key.split(".").slice(1).join(".");
  const parent = pkg.partOf ? byKey.get(pkg.partOf) : undefined;
  return parent && parent.kind === "package" ? `${packageFolder(parent, byKey)}/${own}` : own;
}

function writeGameInfo(game: Game, byKey: Map<string, Item>): Record<string, unknown> {
  return dropUndefined({
    game: game.name,
    "short name": game.shortName,
    publisher: game.publisher,
    statlines: game.statlines,
    bounds: game.bounds,
    measures: game.measures,
    categories: game.categories,
    sections: game.sections,
    "troop types": game.troopTypes,
    roles: game.roles,
    "label words": game.labelWords,
    contingents: game.contingents?.map((k) => dropUndefined({ name: k.name, set: k.set, "leaves out": k.leavesOut })),
    "bag order": game.bagOrder,
    core: game.core.map((k) => byKey.get(k)?.name ?? k),
    "default composition": game.defaultComposition?.map((k) => byKey.get(k)?.name ?? k),
    settings: game.settings,
    presets: game.presets,
    "race dimensions": game.raceDimensions,
    headings: game.headings,
    summaries: game.summaries,
    "bearer types": game.bearerTypes,
    attachments: game.attachments?.map(writeAttachment),
  });
}

// --- Small helpers ------------------------------------------------------------------------------

export function asList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  return typeof value === "string" && value.trim() !== "" ? value.split(/\s*;\s*/) : [];
}

function dropUndefined<T>(record: Record<string, unknown>): T {
  return Object.fromEntries(Object.entries(record).filter(([, v]) => v !== undefined)) as T;
}

// game.yaml "attachments": { name, rule, parent rule, most per parent, least size, most share of parent, command }.
function readAttachment(y: Record<string, unknown>): NonNullable<Game["attachments"]>[number] {
  const num = (v: unknown) => (v === undefined || v === null || v === "" ? undefined : Number(v));
  return dropUndefined({
    name: String(y["name"] ?? ""),
    rule: String(y["rule"] ?? ""),
    parentRule: String(y["parent rule"] ?? ""),
    mostPerParent: num(y["most per parent"]),
    leastSize: num(y["least size"]),
    mostShareOfParent: num(y["most share of parent"]),
    command: y["command"] === undefined ? undefined : Boolean(y["command"]),
  });
}

function writeAttachment(a: NonNullable<Game["attachments"]>[number]): Record<string, unknown> {
  return dropUndefined({ name: a.name, rule: a.rule, "parent rule": a.parentRule, "most per parent": a.mostPerParent, "least size": a.leastSize, "most share of parent": a.mostShareOfParent, command: a.command });
}
