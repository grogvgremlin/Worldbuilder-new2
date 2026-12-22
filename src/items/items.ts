// The stored items: every kind of thing the app keeps, as plain records.
// Data structure: WorldBuilder rebuild/data-structure.md §2–5. Design: design/races-and-units.md,
// design/options-items-and-rules.md, design/army-lists.md, design/items-packages-and-library.md.
//
// Rule for this file: a stored record must read on its own, without the app. So field names are
// full words and values are ordinary numbers and strings. The owner's compact cell notation
// ("Halberds(add;+1~pi)") never appears here: it is read once on upload (src/notation/) and written
// back on download.
//
// Absent fields mean "blank cell". Every schema is strict, so a misspelt field is an error.

import { z } from "zod";

// --- Small values shared by many kinds ----------------------------------------------------------

// Where an item is printed.
export const Reference = z.strictObject({
  source: z.string(),
  page: z.string().optional(), // "48", "48-73"
});
export type Reference = z.infer<typeof Reference>;

// A named reference to another thing, as written at the point of use.
// "Barded Warhorse(Ridden)~Mount"  -> { name: "Barded Warhorse", detail: "Ridden", as: "Mount" }
// "Magic Resistance(-1)"           -> { name: "Magic Resistance", detail: "-1" }
// "Two Handed[-Strike Last]"       -> { name: "Two Handed", linked: [{ name: "Strike Last", change: "remove" }] }
// `item` is the key of the item the name was matched to (null: matched nothing; absent: not looked up).
// The name is kept as written ("Halberds"), so it doubles as the alias at the point of use.
export type Term = {
  name: string;
  item?: string | null;
  detail?: string;
  as?: string;
  linked?: Term[];
  change?: "add" | "remove" | "replace"; // + / add: (added), - (removed), replace~ (replaced by what follows)
};
export const Term: z.ZodType<Term> = z.lazy(() =>
  z.strictObject({
    name: z.string(),
    item: z.string().nullable().optional(),
    detail: z.string().optional(),
    as: z.string().optional(),
    linked: z.array(Term).optional(),
    change: z.enum(["add", "remove", "replace"]).optional(),
  }),
);

// A cost. "5~pi" -> 5 points per model; "+16" -> adds 16; "90" -> 90 for the unit.
export const Cost = z.strictObject({
  points: z.number(),
  per: z.enum(["model", "unit"]),
  adds: z.boolean(), // written with a +: on top of what it's added to
});
export type Cost = z.infer<typeof Cost>;

// A size, count or amount. "10-" -> min 10, no max; "0-1"; "1"; "-50" -> max 50, no min written.
export const Range = z.strictObject({
  min: z.number().nullable(),
  max: z.number().nullable(),
  perModelOf: z.string().optional(), // "1 per (Empire Knights)"
});
export type Range = z.infer<typeof Range>;

// One stat cell. A plain number is the stat as printed ("4" -> 4). Otherwise one field is set:
// "+1" change · "-" none · "(+1)" riderChange (what a mount gives its rider) · "4+" target (a save)
// · anything else as text ("S": as the user's); `when` holds conditions written after it.
export const StatDetail = z.strictObject({
  value: z.number().optional(),
  change: z.number().optional(),
  none: z.literal(true).optional(),
  riderChange: z.number().optional(),
  target: z.number().optional(),
  text: z.string().optional(),
  when: z.array(Term).optional(),
  // A unit's stat entered as printed and stored as a difference (races-and-units.md §2): from its race
  // profile, so a change to the race flows down; with no matching race, from 0. Shown as base + change.
  asPrinted: z.literal(true).optional(),
  against: z.string().optional(), // what the difference is from: a race profile's key, "line" (an upgrade slot: the unit's own line), or "none" (0)
});
export const Stat = z.union([z.number(), StatDetail]);
export type Stat = z.infer<typeof Stat>;
export type Stats = Record<string, Stat>;
const Stats = z.record(z.string(), Stat);

// --- Option groups, slots and limits ----------------------------------------------------------

// One choice in an option group.
export const Option = z.strictObject({
  name: z.string(),
  item: z.string().nullable().optional(),
  detail: z.string().optional(), // "Wizard(4)": the 4
  as: z.string().optional(), // "~Mount"
  addsToInherited: z.boolean().optional(), // written with a leading +
  action: z.enum(["add", "replace", "upgrade"]).optional(),
  replaces: z.array(Term).optional(), // replace~Shield; replace~Crossbow|Handgun
  cost: Cost.optional(),
  budget: Range.optional(), // "0-25 total": points that may be spent through it
  count: Range.optional(), // "0-1": how many may be taken
  conditions: z.array(Term).optional(), // Only(Mounted), MayBe(...)
  grants: z.array(Term).optional(), // [Troop Type(Heavy Cavalry);Counter Charge] while taken
});
export type Option = z.infer<typeof Option>;

// A set of choices. More than one option: choose one of them. One option: take it or not.
export const OptionGroup = z.strictObject({
  choose: z.literal("one"),
  required: z.boolean(),
  options: z.array(Option),
});
export type OptionGroup = z.infer<typeof OptionGroup>;

// A whole options cell: groups, plus what it removes from an inherited entry.
export const Options = z.strictObject({
  removeAllInherited: z.boolean().optional(), // "None"
  removeInherited: z.array(Term).optional(), // "-War Altar of Sigmar~Mount"
  groups: z.array(OptionGroup),
});
export type Options = z.infer<typeof Options>;

// A command slot on a unit. "C(slots)" -> the unit's own C row; "SB(0-1;upgrade;+5)".
export const Slot = z.strictObject({
  code: z.string(), // C, SB, M, BSB, Crew, Steed
  item: z.string().nullable().optional(), // the slot kind matched
  fromUnitRows: z.boolean().optional(),
  count: Range.optional(),
  type: z.string().optional(), // upgrade, crew, steed
  cost: Cost.optional(),
  section: z.string().optional(), // the heading it's shown under: "Command(C(slots);SB(slots))"; absent = the Slots column's heading
});
export type Slot = z.infer<typeof Slot>;

export const Slots = z.strictObject({
  none: z.boolean().optional(), // "None": no slots, overriding inherited ones
  slots: z.array(Slot),
});
export type Slots = z.infer<typeof Slots>;

// A limit. "unit(Great Cannon,Mortar)~0-3~1000 roster target" -> counts unit, of [Great Cannon,
// Mortar], amount 0-3, per 1000 points of the roster target.
export const Limit = z.strictObject({
  counts: z.string(), // unit, units, points, rules options, SB, General …
  of: z.array(z.string()).optional(), // names in the brackets: unit(A,B); SB(Magic Standard)
  where: z.string().optional(), // a filter in square brackets, as written (not read yet)
  amount: Range,
  percent: z.boolean(),
  perPoints: z.number().optional(), // 1000: "per 1,000 points"
  basis: z.string().optional(), // roster target, army
});
export type Limit = z.infer<typeof Limit>;

export const Limits = z.strictObject({
  none: z.boolean().optional(), // "None": no limit, overriding an inherited one
  limits: z.array(Limit),
});
export type Limits = z.infer<typeof Limits>;

// --- Item kinds ----------------------------------------------------------------------------------

const common = {
  key: z.string(), // readable: tow.unit.empire-knights
  name: z.string(),
  homePackage: z.string().optional(), // the package it was entered in (absent for a game)
  status: z.enum(["entered", "stub"]).optional(), // stub: named somewhere, not entered yet
  reference: Reference.optional(),
  notes: z.string().optional(),
  // Cells of the upload's columns the app doesn't read (the book's words in army-building.csv, a
  // command row's Kind and Text, a column the owner added), by column: written back on download.
  otherColumns: z.record(z.string(), z.string()).optional(),
};

// A setting the game offers: changed for a game or a list without code (owner, 22 Nov).
// Its value is text in the setting's own shorthand ("full(target / 1000)"); `choices` fill a dropdown.
export const GameSetting = z.strictObject({
  name: z.string(), // "Per 1,000 points"
  about: z.string().optional(),
  default: z.string(),
  choices: z.record(z.string(), z.string()), // label -> value
});
export type GameSetting = z.infer<typeof GameSetting>;

// A dimension of the race grid: Race, Tree, Rank … (owner, 23 Nov: configurable, "if I wanted to add a
// 4th"). `blank`: what an empty cell means (Tree: Core). Its name is also its sheet column.
export const RaceDimension = z.strictObject({ name: z.string(), blank: z.string().optional() });
export type RaceDimension = z.infer<typeof RaceDimension>;

// A ready-made start for a new context, by package names (resolved when used: a package not loaded
// yet is reported missing). "armies: all" also switches on every army in the books listed.
export const GamePreset = z.strictObject({
  name: z.string(),
  about: z.string().optional(),
  books: z.array(z.string()).optional(),
  armies: z.literal("all").optional(),
  faqs: z.array(z.string()).optional(),
  house: z.array(z.string()).optional(),
  composition: z.array(z.string()).optional(),
  settings: z.record(z.string(), z.string()).optional(),
  "faq option": z.enum(["latest", "none"]).optional(), // as a set-up's (latest unless said)
  "rules as of": z.string().optional(), // a date: published rules as of then
});
export type GamePreset = z.infer<typeof GamePreset>;

// The game: what an edition counts. Its rules and content are in its packages.
export const Game = z.strictObject({
  ...common,
  kind: z.literal("game"),
  shortName: z.string(),
  publisher: z.string().optional(),
  statlines: z.strictObject({
    model: z.array(z.string()),
    extra: z.record(z.string(), z.record(z.string(), z.union([z.string(), z.number()]))).optional(),
    weapon: z.array(z.string()).optional(),
  }),
  bounds: z.record(z.string(), z.unknown()).optional(),
  measures: z.array(z.record(z.string(), z.string())),
  categories: z.array(z.string()),
  sections: z.array(z.string()).optional(),
  troopTypes: z.array(z.string()).optional(),
  roles: z.array(z.string()).optional(),
  // Words an option's Only(...) may use for "carries something labelled so" (sweep G26):
  // { Mounted: "Mount" }: Only(Mounted) is met by a unit with a "~Mount" in its kit or options taken.
  labelWords: z.record(z.string(), z.string()).optional(),
  // Rosters held inside a roster (design/army-lists.md §4, grand armies; sweep G8): each kind by name
  // (an allies row makes one), the composition set it brings (its own limits: "Allied General"), and
  // the main army's rules, by name, it doesn't keep ("The General", "Minimum Three Units").
  contingents: z.array(z.strictObject({ name: z.string(), set: z.string().optional(), leavesOut: z.array(z.string()).optional() })).optional(),
  bagOrder: z.array(z.string()),
  core: z.array(z.string()), // package keys always on
  defaultComposition: z.array(z.string()).optional(), // composition sets a new context starts with
  settings: z.array(GameSetting).optional(),
  presets: z.array(GamePreset).optional(),
  raceDimensions: z.array(RaceDimension).optional(), // absent: Race, Tree (blank Core), Rank (blank Base)
  // What a sheet column is called when shown (owner, 24 Nov): a column's heading is its own name
  // unless the game says otherwise, e.g. { Slots: "Command" }. Set in Library → the game → Configuration.
  headings: z.record(z.string(), z.string()).optional(),
  // The army summary cards (Equipment, Special rules, Magic items): which label column groups each
  // (Type by default), and what an item with a blank label falls under. See src/lists/summary-groups.ts.
  summaries: z
    .record(
      z.string(),
      z.strictObject({
        by: z.string().optional(),
        whenBlank: z.array(z.strictObject({ when: z.string(), group: z.string() })).optional(),
        otherwise: z.string().optional(),
      }),
    )
    .optional(),
  // Equipment types whose stats change the bearer's line (Barding M -1); others (a weapon's S) don't.
  bearerTypes: z.array(z.string()).optional(), // absent: armour
  // Units that accompany another unit (sweep G12; rulebook pp. 282-283: detachments). Each: the rule
  // that lets a unit be attached, the rule its parent must have, how many per parent, the attached
  // unit's least size, its most as a share of the parent's size (rounded down), and whether it may
  // have command models. Read from game.yaml "attachments"; nothing about detachments is in code.
  attachments: z
    .array(
      z.strictObject({
        name: z.string(), // Detachment
        rule: z.string(), // the attached unit has it: Detachment
        parentRule: z.string(), // the parent has it: Regimental Unit
        mostPerParent: z.number().int().optional(), // 2
        leastSize: z.number().int().optional(), // 5
        mostShareOfParent: z.number().optional(), // 0.5
        command: z.boolean().optional(), // false: no command models
      }),
    )
    .optional(),
});
export type Game = z.infer<typeof Game>;

// A package: an ordered list of members, switched on and off as one.
export const Package = z.strictObject({
  ...common,
  kind: z.literal("package"),
  game: z.string(),
  layer: z.enum(["core", "book", "faq", "house", "campaign"]),
  partOf: z.string().optional(), // a book's army inside the book: The Empire in Forces of Fantasy
  members: z.array(z.string()), // item keys, in order
  includes: z.array(z.string()), // other packages included whole
  needsStated: z.array(z.string()), // package keys it needs that references can't show
  corrects: z.array(z.string()).optional(), // an FAQ: the packages it corrects (a book and the journals its document covers)
  stubsFor: z.string().optional(), // made by the app: stubs for names in this package that match nothing
  section: z.string().optional(), // a heading it's shown under in the Library ("App specific")
  version: z.string().optional(), // an FAQ's version ("1.2"): the set-up's FAQ option takes the latest
  bookId: z.string().optional(), // the id its book.yaml gives (tow-forces-of-fantasy): how other books name it
  bookKind: z.string().optional(), // its book.yaml kind: rulebook, app, army book, supplement, journal, faq, house rules, campaign (an army: absent)
  setIn: z.string().optional(), // a composition set: the book (package key) whose army-building.csv holds its rows
});
export type Package = z.infer<typeof Package>;

// One cell of a race's grid, placed by the game's race dimensions (Race, Tree, Rank by default;
// configurable: Library → the game → Configuration). `profile` holds the values as written, by
// dimension name: { Race: Human, Tree: Professional, Rank: Veteran }; a dimension left blank takes its
// "blank means" value (Tree: Core, Rank: Base).
export const RaceProfile = z.strictObject({
  ...common,
  kind: z.literal("race-profile"),
  profile: z.record(z.string(), z.string()),
  stats: Stats,
  rules: z.array(Term),
});
export type RaceProfile = z.infer<typeof RaceProfile>;

// One row of a unit: its own model line, a command slot, a mount, crew or steeds.
export const UnitRow = z.strictObject({
  type: z.string(), // as written: Unit, Slots-Upgrade, Crew, Steed
  slotCode: z.string().optional(), // C, SB … for a slot row
  name: z.string().optional(), // the printed line: State Missile Trooper, Sergeant
  stats: Stats,
  save: Stat.optional(),
  cost: Cost.optional(),
  equipment: z.array(Term),
  size: Range.optional(),
  troopType: z.strictObject({ type: z.string(), character: z.boolean(), named: z.boolean().optional() }).optional(), // named: "(Named Character)"
  baseSize: z
    .strictObject({ width: z.number().optional(), depth: z.number().optional(), unit: z.string().optional(), text: z.string().optional() })
    .optional(),
  slots: Slots.optional(),
  equipmentOptions: Options.optional(),
  rulesOptions: Options.optional(),
  limits: Limits.optional(),
  rules: z.array(Term),
  statuses: z.array(Term),
  profile: z.record(z.string(), z.string()).optional(), // the race profile it draws on, by dimension: { Race: Human, Rank: Veteran }
  reference: Reference.optional(),
  notes: z.string().optional(),
});
export type UnitRow = z.infer<typeof UnitRow>;

// A unit: one book entry (the card). rows[0] is its own line.
// Its army category (Core, Special …) is on the army list's entry, not here.
export const Unit = z.strictObject({
  ...common,
  kind: z.literal("unit"),
  class: z.enum(["unit", "mount"]), // a mount is only taken through another unit's option
  inherits: Term.optional(), // "State Troops~Unit": store only what differs
  rows: z.array(UnitRow).min(1),
});
export type Unit = z.infer<typeof Unit>;

// A piece of equipment: mundane, magic, a weapon of a war machine.
// A weapon's other profile (sweep F5): a brace of pistols in combat, a polearm used double-handed,
// a stone thrower under the template's centre. The item's own fields are its first profile.
export const WeaponProfile = z.strictObject({
  name: z.string(), // Combat, Double-handed, Under the template's centre …
  range: z.string().optional(),
  strength: Stat.optional(),
  armourPiercing: z.string().optional(),
  rules: z.array(Term),
});
export type WeaponProfile = z.infer<typeof WeaponProfile>;

// An item based on another (owner, 20 Dec): it names its basis and lists the fields it sets itself;
// every other field is the basis's, filled in whenever the library changes, so a change to the basis
// flows to it (as a unit's stats flow from its race). An alias is the case with no fields of its own.
// Build log, 20 Dec; src/library/based-on.ts.
const basedOnFields = {
  basedOn: Term.optional(), // "Based On": the item it's a variant of
  ownFields: z.array(z.string()).optional(), // the fields it sets itself, as stored field names
};

export const Equipment = z.strictObject({
  ...common,
  kind: z.literal("equipment"),
  ...basedOnFields,
  type: z.string().optional(), // weapon, armour, magic weapon, magic standard …
  countsAs: z.array(Term), // Match Key: Iron Shod Hooves counts as Hand Weapon
  aliases: z.array(z.string()), // Hand Weapon <- Sword, Axe
  stats: Stats, // on the bearer (barding M -1), or the weapon's S
  save: Stat.optional(),
  range: z.string().optional(), // as printed: Combat, 24"
  armourPiercing: z.string().optional(), // as printed: -1, -
  rules: z.array(Term),
  text: z.string().optional(),
  cost: Cost.optional(),
  profileName: z.string().optional(), // the first profile's name, where it has others (Ranged)
  otherProfiles: z.array(WeaponProfile).optional(),
});
export type Equipment = z.infer<typeof Equipment>;

// A magic item: kept apart from ordinary equipment (owner, 23 Nov), always with a type, because the
// rules about them go by type ("one of each type per bearer"). Its type is one the game's rules name
// (magic weapon, magic armour, talisman, arcane item, enchanted item, magic standard …).
// `extremelyCommon`: may be taken more than once in an army (written with a trailing * on its name).
export const MagicItem = z.strictObject({
  ...common,
  kind: z.literal("magic-item"),
  ...basedOnFields,
  type: z.string(),
  extremelyCommon: z.boolean(),
  // May be taken more than once by one bearer, adding up (the Dwarfs' Rule of Duplication: runes
  // marked * on the page). Written "yes" in the Repeats column.
  repeats: z.boolean().optional(),
  countsAs: z.array(Term), // Armour of Fortune counts as Heavy Armour
  stats: Stats,
  save: Stat.optional(),
  range: z.string().optional(),
  armourPiercing: z.string().optional(),
  rules: z.array(Term), // incl. Only(...) / MayBe(...): who may take it
  text: z.string().optional(),
  cost: Cost.optional(),
  profileName: z.string().optional(),
  otherProfiles: z.array(WeaponProfile).optional(),
});
export type MagicItem = z.infer<typeof MagicItem>;

// A special rule printed in a book.
export const SpecialRule = z.strictObject({
  ...common,
  kind: z.literal("special-rule"),
  ...basedOnFields,
  ruleType: z.string().optional(), // psychology, movement, magic … (for grouping and the quick reference)
  text: z.string().optional(),
  effectsAsWritten: z.string().optional(), // the sheet's programmatic Rules column; not read yet
});
export type SpecialRule = z.infer<typeof SpecialRule>;

// A spell (design/options-items-and-rules.md §5): casting value, range, type and what it does. A
// spell doesn't say which lore it's in: lores list their spells, so one spell can be in several.
export const Spell = z.strictObject({
  ...common,
  kind: z.literal("spell"),
  ...basedOnFields,
  spellType: z.string().optional(), // Enchantment, Hex, Magic Missile … (the game's own words)
  castingValue: z.string().optional(), // "7+ / 11+", as printed
  range: z.string().optional(), // 24", Self
  rules: z.array(Term), // special rules its attacks have
  text: z.string().optional(), // the effect
});
export type Spell = z.infer<typeof Spell>;

// A lore: its spells, in order, each optionally its signature spell and in a group (High / Low).
// A Wizard's lore choice (Rules Options "Battle Magic") names a lore; a rule with a lore of the same
// name (the Anvil of Doom's "Strike the Runes") gives its holder that lore's spells.
export const LoreMember = z.strictObject({
  spell: Term,
  signature: z.boolean().optional(),
  group: z.string().optional(),
});
export const Lore = z.strictObject({
  ...common,
  kind: z.literal("lore"),
  spells: z.array(LoreMember),
  text: z.string().optional(),
});
export type Lore = z.infer<typeof Lore>;

// A troop type, as the rulebook's table gives it (troop-types.csv). `rules` as printed.
export const TroopType = z.strictObject({
  ...common,
  kind: z.literal("troop-type"),
  alsoCalled: z.array(z.string()), // the name units are given: War Machines -> War Machine
  category: z.string().optional(), // Infantry, Cavalry …
  modelsPerRank: z.string().optional(),
  maximumRankBonus: z.string().optional(),
  unitStrengthPerModel: z.string().optional(),
  rules: z.string().optional(),
});
export type TroopType = z.infer<typeof TroopType>;

// More names for an item that may live in another book (aliases.csv; owner, 20 Dec: "hand weapon
// alias iron shod hooves"). Its book adds the names; the item stays where it is. Names an item that
// isn't loaded do nothing. `name` is the item's name; `item` is filled in when names are matched.
export const AliasList = z.strictObject({
  ...common,
  kind: z.literal("alias"),
  of: z.enum(["equipment", "magic-item", "special-rule", "spell", "unit"]), // the kind of item it names
  names: z.array(z.string()), // the other names: Iron Shod Hooves, Iron-shod Hooves
  item: z.string().nullable().optional(), // the item they're names for
});
export type AliasList = z.infer<typeof AliasList>;

// An ally an army may take a contingent from (sweep G8; design/army-lists.md §5: "TOW allies depend
// on the pair (host, ally)"). Read from an army's allies.csv; the host is the army list of its package.
export const Ally = z.strictObject({
  ...common,
  kind: z.literal("ally"),
  // `name`: the ally's army list, by name ("Kingdom of Bretonnia").
  builtOn: z.boolean().optional(), // true: the lists built on it (of books needing its book: its Armies of Infamy), not its own
  attitude: z.string().optional(), // a rule the contingent carries ("Uneasy Allies"); none: trusted
  category: z.string(), // the main roster's category its points count towards (Allies)
  contingent: z.string().optional(), // which of the game's contingent kinds it makes; none: the first
});
export type Ally = z.infer<typeof Ally>;

// A kind of command slot: champion, standard bearer … A role (General) is one with no code: no
// army's Slots name it.
export const SlotKind = z.strictObject({
  ...common,
  kind: z.literal("slot-kind"),
  code: z.string(), // C, SB, M, BSB, Crew, Steed
  equipment: z.array(Term), // +Standard
  aliases: z.array(z.string()),
});
export type SlotKind = z.infer<typeof SlotKind>;

// An army list: its entries (unit + category) and its composition rules.
export const ArmyList = z.strictObject({
  ...common,
  kind: z.literal("army-list"),
  // Its entries: a unit and the category it's taken in. A unit may be an entry more than once (Rangers
  // as Rare, and 0–1 as Core), and may be any book's (an Army of Infamy drawing on its army book, or
  // mercenaries from another army's list). An entry may have limits of its own ("0–1 as Core") and
  // give rules to units taken through it (mercenaries gain Mercenaries).
  entries: z.array(
    z.strictObject({
      unit: z.string(),
      category: z.string(),
      limits: Limits.optional(),
      rules: z.array(Term).optional(),
      reference: Reference.optional(),
      notes: z.string().optional(),
    }),
  ),
  composition: z.array(z.string()), // composition-rule keys
  // Adds its entries to another army list, named (sweep G21): a Regiment of Renown taken as
  // mercenaries in the Dwarf and Empire lists; an FAQ adding a unit. Not offered as a list itself.
  extends: z.string().optional(),
});
export type ArmyList = z.infer<typeof ArmyList>;

// An army-wide limit: Core at least 25%; 0–1 Helblaster per 1,000.
export const CompositionRule = z.strictObject({
  ...common,
  kind: z.literal("composition-rule"),
  category: z.string().optional(), // the Tier column: which category it limits
  limits: Limits,
});
export type CompositionRule = z.infer<typeof CompositionRule>;

// A patch: a named change to things already entered, like a rule card (owner, 23 Nov). An FAQ's
// erratum, a house rule making Lances free, a unit given a new slot. Written in the same columns and
// notation as the entry tabs, on per-kind patch tabs; a cell left blank changes nothing.
//   Cost and stats: a plain value sets it ("22~pi"); "+1~pi" / "-1" changes it by that much.
//   Options, rules, equipment: the inheritance words ("+X" adds, "-X" removes, "None" clears, the same
//   name replaces in place; a plain list replaces the whole list).
// Patches apply in sequence: packages in their applied order, then the patch's place in its package.
// "Switches off" names earlier patches this one replaces while it's on (the design's supersedes).
// Design: design/rules-overlay.md (rules as scope + change, applied in order); spec/foundations
// (an FAQ is one patch per erratum, each takeable or skippable).
export const PatchChange = z.strictObject({
  target: Term, // the thing changed, by name; `item` is filled in when names are matched
  targetKind: z.enum(["unit", "equipment", "special-rule", "composition-rule", "magic-item", "spell"]),
  row: z.string().optional(), // a unit's command row by its code (C, SB); absent = the unit's own line
  unit: UnitRow.partial().optional(), // the cells written, for a unit
  equipment: z
    .strictObject({
      stats: Stats.optional(),
      save: Stat.optional(),
      cost: Cost.optional(),
      rules: z.array(Term).optional(),
      text: z.string().optional(),
      type: z.string().optional(),
      range: z.string().optional(),
      armourPiercing: z.string().optional(),
    })
    .optional(),
  rule: z.strictObject({ text: z.string().optional(), ruleType: z.string().optional() }).optional(),
  // A magic item's cells (its own columns; an FAQ changing points, a profile, who may take it).
  magicItem: z
    .strictObject({
      type: z.string().optional(),
      stats: Stats.optional(),
      save: Stat.optional(),
      cost: Cost.optional(),
      rules: z.array(Term).optional(),
      text: z.string().optional(),
      range: z.string().optional(),
      armourPiercing: z.string().optional(),
    })
    .optional(),
  // A spell's cells (an FAQ changing a casting value or an effect).
  spell: z
    .strictObject({ spellType: z.string().optional(), castingValue: z.string().optional(), range: z.string().optional(), rules: z.array(Term).optional(), text: z.string().optional() })
    .optional(),
  composition: z.strictObject({ category: z.string().optional(), limits: Limits.optional() }).optional(),
});
export type PatchChange = z.infer<typeof PatchChange>;

export const Patch = z.strictObject({
  ...common,
  kind: z.literal("patch"),
  switchesOff: z.array(z.string()), // names of patches this one replaces while it's on
  changes: z.array(PatchChange), // in order
});
export type Patch = z.infer<typeof Patch>;

// A source: a book, PDF or website the rules and lore cite (the bibliography).
// Items cite it by name in their reference ("Forces of Fantasy;64").
// Design: spec/pillars/background-and-narrative.md §3 (a source is the work; the reference sits on
// the citing item). Editions, ISBNs and what the owner owns are in the tail (foundations/tail.md).
export const Source = z.strictObject({
  ...common,
  kind: z.literal("source"),
  sourceKind: z.string().optional(), // book, PDF, website …
  by: z.string().optional(), // publisher or author
  published: z.string().optional(), // year, or date (2025-06-19)
  link: z.string().optional(),
  tags: z.array(z.string()).optional(), // to filter the bibliography by ("Empire")
});
export type Source = z.infer<typeof Source>;

// A package's value for one of the game's settings (a row of its Settings tab): a house rule saying
// "per 1,000 points counts started thousands", say.
export const SettingValue = z.strictObject({
  ...common,
  kind: z.literal("setting"),
  setting: z.string(), // the setting's name
  value: z.string(),
});
export type SettingValue = z.infer<typeof SettingValue>;

// A sandbox: the space contexts live in. "Pick-up" is permanent and has no world features (no
// places, log or dates); a world will be a sandbox with them (owner, 22 Nov).
export const Sandbox = z.strictObject({
  ...common,
  kind: z.literal("sandbox"),
  world: z.boolean(), // has world features (things, links, events, a log)
  permanent: z.boolean().optional(),
  description: z.string().optional(),
  // Earlier: the "main" tree. Now only a hint for worlds with no display order yet: the first tree
  // in the order is the one shown first (owner, 26 Nov: "we don't really need a main").
  tree: z.string().optional(),
  // The order kinds and link kinds are listed and shown in (owner, 26 Nov: "priority display order");
  // keys; any not listed come after, by name.
  kindOrder: z.array(z.string()).optional(),
  // Groups of item templates (owner, 11 Dec: "a quick way of creating a group of templates of the same
  // sort to broadly categorise them … templates may be part of more than 1 group"): only how Kinds
  // shows them. kind-groups.ts.
  kindGroups: z.array(z.strictObject({ key: z.string(), name: z.string(), kinds: z.array(z.string()) })).optional(),
  // The same groups on the other Kinds boards (owner, 12 Dec: packages, events, models, model packages
  // "get the board view as well"), by board. board-groups.ts.
  boardGroups: z.record(z.string(), z.array(z.strictObject({ key: z.string(), name: z.string(), kinds: z.array(z.string()) }))).optional(),
  // The world's settings (owner, 12 Dec: "feels like we're starting to need a settings tab"): variables any
  // model can read, and how journeys are worked out. Absent: the starting set. world-settings.ts.
  settings: z.strictObject({
    variables: z.array(z.strictObject({ name: z.string(), value: z.string(), about: z.string().optional() })).optional(),
    slice: z.string().optional(),
    sliceBy: z.enum(["time", "distance"]).optional(),
    giveUp: z.string().optional(),
    // Playing events on the Diagram (owner, 12 Dec: "the values of speed multipliers is settings (ie. 0.5,
    // 2, 3, etc [1 is a given]), likewise the time steps"): the speeds offered, the steps, and what 1× is.
    speeds: z.array(z.string()).optional(),
    steps: z.array(z.string()).optional(),
    tick: z.string().optional(),
    // What a plain number on a feature does (owner, 13 Dec): adds (absent), or sets the value. modifiers.ts.
    plainNumber: z.enum(["add", "replace"]).optional(),
    // Where the traveller's models sit (owner, 15 Dec): under the event's own choice (absent), or over it.
    // traveller-models.ts.
    travellerOrder: z.enum(["below-event", "above-event"]).optional(),
  }).optional(),
  // Where boxes were dragged in the Diagram (owner, 25 Nov: arrange by hand), per tree and per
  // direction. A box with no position here is laid out automatically. Only how it's drawn.
  diagrams: z.array(z.strictObject({
    tree: z.string(), // the tree link kind (or "group:<thing key>": a group's frame, arranged by hand)
    direction: z.enum(["across", "down"]),
    positions: z.array(z.strictObject({ thing: z.string(), x: z.number(), y: z.number() })),
  })).optional(),
});
export type Sandbox = z.infer<typeof Sandbox>;
export const PICKUP = "pickup";

// A context: a game and the packages switched on for it, in groups — what a roster is built against.
// A pick-up game is a context with no world; a world holds one context per game played in it.
// Design: design/v2-reconciliation.md §1 (build rows: a manifest context names its game and lists its
// packages in four groups, each in order: books → FAQs → house rules → campaign; the game brings its
// core); design/army-lists.md §3 (composition packages attach at the roster or above); build-log
// Part B decisions 21, 26, 29; rebuild build log (composition sets chosen per context).
export const ContextPackage = z.strictObject({
  package: z.string(), // package key
  on: z.boolean(), // listed but switched off stays listed
});
export type ContextPackage = z.infer<typeof ContextPackage>;

export const Context = z.strictObject({
  ...common,
  kind: z.literal("context"),
  game: z.string(), // the game's short name: its core is always on
  sandbox: z.string().optional(), // the sandbox it's in; absent = Pick-up (never shown when list building)
  books: z.array(ContextPackage),
  faqs: z.array(ContextPackage),
  house: z.array(ContextPackage),
  campaign: z.array(ContextPackage), // only in a world
  composition: z.array(ContextPackage), // composition sets: Standard, Grand Melee, a tournament pack …
  settings: z.record(z.string(), z.string()).optional(), // this game's own values: setting name -> value
  off: z.array(z.string()).optional(), // single cards switched off here though their package is on (a patch, a rule …)
  // FAQs come from an option, not from switching a book on (owner, 19 Dec): "latest" (the default) gives
  // each book on its latest FAQ; "none" gives none. An FAQ listed in `faqs` (on or off) is that book's own choice.
  faqOption: z.enum(["latest", "none"]).optional(),
  // Published rules as of a date (2025-08-02): the latest FAQ published by then; books published later
  // are not offered. For every book, and for a book on its own (book's package key -> date).
  rulesAsOf: z.string().optional(),
  rulesAsOfByBook: z.record(z.string(), z.string()).optional(),
});
export type Context = z.infer<typeof Context>;

// A roster: what the user chose, never worked-out values (design/rosters.md §1–3). Built against a
// context (a pick-up game, or later a world's context) from one army list, to a points target.
export const RosterUnit = z.strictObject({
  id: z.string(), // unique within the roster
  unit: z.string(), // the unit's key
  size: z.number().int().min(1),
  picks: z.array(z.string()), // options taken, by where and name: "options|Handguns instead of Crossbow", "slot:Sergeant|…"
  slots: z.array(z.string()), // command taken, by name: "Sergeant", "Musician"
  // How many models take a slot that may be taken more than once (owner, 28 Nov: "any number of
  // models may be upgraded to Giant Slayers"): { "Giant Slayer": 3 }. A slot not listed counts 1.
  slotCounts: z.record(z.string(), z.number().int().min(1)).optional(),
  roles: z.array(z.string()).optional(), // the game's roles it's ticked for (General): src/lists/roles.ts
  category: z.string().optional(), // the army list entry it was taken through, when its unit is an entry more than once
  attachedTo: z.string().optional(), // the id of the unit it accompanies (a detachment: the game's attachments)
  note: z.string().optional(), // the owner's own note, shown in the game view
  battleNote: z.string().optional(), // a note for the battle being played (Show → Battle → Battle notes)
  // The unit as a character of its own (owner, 24 Nov): a name ("Marcus Aurelius"), an icon, a
  // description. Later a world record can hold these, with the list pointing at it.
  title: z.string().optional(),
  icon: z.string().optional(), // a symbol or emoji for now
  description: z.string().optional(),
});
export type RosterUnit = z.infer<typeof RosterUnit>;

export const Roster = z.strictObject({
  ...common,
  kind: z.literal("roster"),
  context: z.string(), // the context's key
  armyList: z.string(), // the army list's key
  target: z.number(), // points
  units: z.array(RosterUnit),
  // The list as an army of its own (owner, 24 Nov): its name is the list's name (above); an icon
  // and a banner come with images (parked); a description.
  icon: z.string().optional(),
  banner: z.string().optional(),
  description: z.string().optional(),
  settings: z.record(z.string(), z.string()).optional(), // this list's own values: setting name -> value
  // A contingent (a branch of a grand army: design/army-lists.md §4): the roster it's part of, the ally
  // row it was taken through, and the game's contingent kind. Its points count towards the host's.
  contingentOf: z.strictObject({ roster: z.string(), ally: z.string(), kind: z.string() }).optional(),
});
export type Roster = z.infer<typeof Roster>;

// --- World kinds ---------------------------------------------------------------------------------
// Design: design/world-structure.md §1–5 (things, kinds, links, places, maps); data structure §6.
// A world is a sandbox with `world: true`. Everything below belongs to one world (`world` = the
// sandbox's key) and is world content: kinds and link kinds are the world's own, not code (§2).

// How a whilst-here change to a running total is undone on leaving (owner, 15 Dec).
const UNWIND = z.enum(["left", "given"]);

// Models named for a variable (owner, 15 Dec: build log "the traveller's models, and models on features"):
// on an item or template, the models it brings when it moves; on a feature, those used whilst inside it.
// Model keys, each giving one variable (the first for a variable wins). `during`: while the event runs;
// `afterwards`: back to its baseline once it's over (kept, not used yet: it waits for the timeline). A
// feature carries during models only. traveller-models.ts.
const NamedModels = z.strictObject({ during: z.array(z.string()).optional(), afterwards: z.array(z.string()).optional() });

// A kind of thing: what a thing of this kind is expected to have. Offered, never enforced (§2).
export const KindField = z.strictObject({
  name: z.string(), // "population"
  about: z.string().optional(), // a line saying what goes in it
  choices: z.array(z.string()).optional(), // allowed values: a dropdown (owner, 27 Nov: "paved vs mud")
  otherNames: z.array(z.string()).optional(), // also called (owner, 6 Dec): Quick add takes any of them
  words: z.array(z.string()).optional(), // words a value can be described by (flat, hilly), as well as or instead of an exact value (owner, 6 Dec)
  // What a model reads it as, as well as its name (owner, 13 Dec: "'weariness,tiredness' is a valid input and
  // a model which has either would pick it up"). field-variables.ts.
  variables: z.array(z.string()).optional(),
  // How a feature's value of it changes a number (owner, 13 Dec): flat (absent), per unit of time or of
  // distance. A value can say otherwise ("+1 per hour"). modifiers.ts.
  per: z.enum(["time", "distance"]).optional(),
  // No longer read (owner, 15 Dec: whether a change lasts follows the value); kept so older worlds load,
  // with an information flag.
  persists: z.boolean().optional(),
  // A change to a running total undone on leaving (owner, 15 Dec: "boost of three whilst in, drop the
  // boost after exiting"), and how (shown only when ticked): "left", what's left of it (as if it never
  // happened), or "given", the amount it gave. Absent: as the levels down from the model say.
  whilstHere: z.boolean().optional(),
  unwind: UNWIND.optional(),
});
export type KindField = z.infer<typeof KindField>;

// A field of an item's or connector's own, defined there (see fieldDefs).
export const OwnFieldDef = KindField.extend({ of: z.string().optional(), copy: z.string().optional(), byDirection: z.boolean().optional() });
export type OwnFieldDef = z.infer<typeof OwnFieldDef>;

// One icon look for everything that has an icon (owner, 12 Dec: "Shape, fill colour, border and
// colour; simple prestored icons (eg the pins, fortress, crowns); upload your own (still to be done).
// Again, single pop up"). The symbol is a letter or emoji, typed or picked from the stored ones; the
// rest is the mark it sits on. Absent fields: no shape (the symbol alone), the app's colours.
export const IconLook = z.strictObject({
  symbol: z.string().optional(),
  shape: z.enum(["none", "circle", "square", "diamond", "shield", "pin", "triangle", "hexagon"]).optional(), // triangle, hexagon: owner, 12 Dec
  colour: z.string().optional(), // the fill
  border: z.string().optional(), // the border's colour
  line: z.enum(["none", "thin", "thick"]).optional(), // the border's weight; absent: thin
});
export type IconLook = z.infer<typeof IconLook>;

export const ThingKind = z.strictObject({
  ...common,
  kind: z.literal("thing-kind"),
  world: z.string(),
  // A flavour of another kind (owner, 26 Nov: City and Fortress as flavours of Place): it has the
  // parent's fields too, and whatever expects the parent accepts it, even one added later.
  flavourOf: z.string().optional(), // the parent kind's key
  icon: z.string().optional(), // a symbol or emoji, shown on the Diagram and in lists
  look: IconLook.omit({ symbol: true }).optional(), // the mark the icon sits on (shape, fill, border)
  fields: z.array(KindField), // the fields offered on a thing of this kind
  about: z.string().optional(),
  // A kind is a template (owner, 5 Dec): features, presets and packages activated on it reach its
  // items (and its flavours' items), linked; see Feature below.
  features: z.array(z.string()).optional(), // feature, preset or package keys
  featuresOff: z.array(z.string()).optional(), // a feature key, or "route>feature" (off only as that route brings it)
  // Two of a feature (owner, 6 Dec: "two … one of which needs to be named … when hitting an instance
  // and being kept"): the names given to extra copies here, each by the activation it comes by
  // (`from`) and which of that activation's copies it is (`nth`, absent: the first).
  copies: z.array(z.strictObject({ feature: z.string(), from: z.string(), nth: z.number().optional(), name: z.string() })).optional(),
  // Its own values for its features' fields (owner, 6 Dec): set on the template without a preset;
  // its items and flavours read them, and their own values win. `of` is the feature's key.
  // Also its values for its own and its parents' fields (owner, 10 Dec: "Fields in item templates need
  // to be able to take a preset"): `of` is then the template the field is from (template-values.ts).
  values: z.array(z.lazy(() => ThingField)).optional(),
  // Named presets of its fields (owner, 10 Dec: Peasant, Soldier): an item picks one (Thing.presets) and
  // reads its values, linked. Each value's `of` is the template the field is from.
  // Its rows (owner, 11 Dec: "individual rows to be preset and not preset if not there … those fields
  // not there shouldn't get touched"): "of|field" for each field it sets, even to blank. Absent (earlier
  // presets): the fields with a value.
  presets: z.array(z.strictObject({ name: z.string(), values: z.array(z.lazy(() => ThingField)), rows: z.array(z.string()).optional() })).optional(),
  // Inherited fields hidden here, as "of|field" (owner, 6 Dec: "drop or hide fields that don't apply").
  fieldsHidden: z.array(z.string()).optional(),
  // Tucked away in Kinds (owner, 11 Dec: "a flag on the template to be able to hide certain ones -
  // mainly … generic parents"): left out of the lists and board unless asked; its flavours still show.
  tucked: z.boolean().optional(),
  // A generic item (owner, 12 Dec: "item templates need the option to become generic stubs - for example
  // for journeys, building a horse for every journey doesn't really work. likewise if you have tracking on
  // items, 'horse' may end up in about 50 places at once"): it can stand wherever an item is picked (what
  // moves, transport), read through its own values; never placed, tracked or counted. Its flavours too,
  // unless they say otherwise. generic-items.ts.
  generic: z.boolean().optional(),
  // Other names it goes by (owner, 6 Dec: "one 'political area' card known variously as Country,
  // Barony"): Quick add takes any; each item can show the one it was given (Thing.kindNames).
  otherNames: z.array(z.string()).optional(),
  // What its items may take (owner, 5 Dec: "a kind allows groups, each strict or warn"): the feature
  // groups allowed (sub-groups with them); a feature outside them is refused, or with `warn`, flagged.
  // Absent: anything. A flavour without its own reads its parent's.
  featuresAllowed: z.strictObject({ groups: z.array(z.string()), warn: z.boolean().optional() }).optional(),
  // Its items with a size are crossed as this network type (owner, 13 Dec: "the template should have the
  // option in the network settings of 'treat nodes with size like this network type' … with the override at
  // the node level"); a flavour reads its parent's. crossings.ts.
  crossedAs: z.string().optional(),
  // The models it brings when it moves (owner, 15 Dec: race is a kind): its items' unless they name their own.
  models: NamedModels.optional(),
});
export type ThingKind = z.infer<typeof ThingKind>;

// A field a link kind offers on its links: the same both ways (distance), or one value each way
// (speed: 4 uphill, 7 down).
export const LinkField = z.strictObject({
  name: z.string(), // "distance"
  about: z.string().optional(),
  byDirection: z.boolean().optional(), // true: a value from → to and one to → from
  choices: z.array(z.string()).optional(), // allowed values: a dropdown (owner, 27 Nov: "paved vs mud")
  // A position along it is measured by this field (owner, 7 Dec: "configurable … able to affect more
  // than one field … half way up elevation"). Any number; none ticked on a type: any field kept the
  // same both ways, as before (1 Dec).
  measures: z.boolean().optional(),
});
export type LinkField = z.infer<typeof LinkField>;

// A field filled in on a link. `direction` only for a field kept each way: "from to" is travelling
// from the link's from end to its to end, "to from" the other way.
export const LinkValue = z.strictObject({
  field: z.string(),
  value: z.string(),
  direction: z.enum(["from to", "to from"]).optional(),
});
export type LinkValue = z.infer<typeof LinkValue>;

// Something sitting along a connector (owner, 7 Dec: "qualitative, potentially give a distance, until
// they were nominated as an item"): on a connection, a road (its item) or a stretch (on the link it
// stands for), not an item of its own. A description ("Fergie's toll house"); later, or a feature with
// its values. Its position is as a sitting link's: measured from a point or another thing on it, towards
// another, with distances or shares in `fields` matched by name to the stretches' fields; none: no
// distance. Build log "7 Dec 2026: World — sits on, along a connector".
// Where a range ends (owner, 13 Dec), on an entry along a connection or on an item's sitting link.
export const RangeEnd = z.strictObject({
  from: z.string().optional(),
  towards: z.string().optional(),
  away: z.boolean().optional(),
  fields: z.array(LinkValue).optional(),
  fraction: z.boolean().optional(),
  kept: z.array(LinkValue).optional(),
});

export const AlongEntry = z.strictObject({
  id: z.string(), // unique on its holder
  text: z.string().optional(), // a description; with a feature, its name ("Fergie's")
  // Or a feature that can sit along a connector (its `sitsOn`), with its values here (owner, 7 Dec:
  // "feature: {toll house: {name: Fergies}}"). Feature or preset key.
  feature: z.string().optional(),
  values: z.array(z.strictObject({ field: z.string(), value: z.string() })).optional(),
  measuredFrom: z.string().optional(), // thing key, or another entry on it (along:…)
  towards: z.string().optional(),
  fraction: z.boolean().optional(),
  fields: z.array(LinkValue).optional(),
  // A range (owner, 13 Dec: "we have 2x2 cases - feature/not feature x range/no range"): a feature entry is
  // one when its feature sits along as a range; a description entry, when `range` is ticked. Its `end` is
  // placed as a point is: from an anchor (an item or entry on it, an end of the road; blank: its own start),
  // towards or away from another (blank: as a point measures; "@next": the next point along), by a distance
  // or a share in `fields` (blank: at the anchor). `kept`: where it last was, along the whole from where it
  // reads, per field, for when an anchor is taken away ("keeps its last position"). Build log "13 Dec:
  // things along a connection: points and ranges, one idea".
  range: z.boolean().optional(),
  end: RangeEnd.optional(),
  // Its anchor taken away with nothing to re-anchor it by (owner, 15 Dec: "3 miles past where the ford was
  // (35% along)", flagged yellow, never offered as a choice): what it was, in words, until an anchor is
  // chosen. It's measured meanwhile from where the whole reads. spans.ts.
  lost: z.string().optional(),
  // Beside it, not on it (owner, 13 Dec: "a tick which is 'sits off' or 'sits alongside' … The marshes may be
  // a point of interest that run for 4 miles along the road, but the main route goes along a causeway"):
  // placed as ever; its features don't act on the way, and it's never a stop.
  beside: z.boolean().optional(),
  // As first built (#280), read as an end: `to` an anchor; `toFields` a distance from where the start is
  // measured from. Not written any more.
  to: z.string().optional(),
  toFields: z.array(LinkValue).optional(),
});
export type AlongEnd = NonNullable<AlongEntry["end"]>;
export type AlongEntry = z.infer<typeof AlongEntry>;

// A kind of link, declared once (§3): which way it runs, whether it makes a tree, what it expects.
export const LinkKind = z.strictObject({
  ...common,
  kind: z.literal("link-kind"),
  world: z.string(),
  reverseName: z.string().optional(), // read from the other end: "in" → "holds"
  // A flavour of another network type (owner, 1 Dec: paved road of road; any depth, as kinds of item):
  // it has its parent's fields as well as its own, draws and takes as its parent unless set, whatever
  // holds or shows its parent holds or shows it. Link-kind key.
  flavourOf: z.string().optional(),
  // One way or both. A flavour leaves it empty to run as its parent does (owner, 6 Dec); read it with
  // directionOf or linkKindAsRead, which fill it in.
  direction: z.enum(["one-way", "both ways"]).optional(),
  // What it makes: none = connections (links between two items); one parent = a tree (one at a time);
  // several parents = groups (many at once); links = a link container (owner, 27 Nov): an item that
  // holds connections, not items. For a link container, expectsTo is the holder's item kinds and
  // expectsFrom the connection kinds (link-kind keys) it holds. Containers are always one-way.
  hierarchy: z.enum(["none", "one parent", "several parents", "links"]),
  // Which kinds of item it takes (owner, 26 Nov). Thing-kind keys, flavours counting; the nearest
  // kind in an item's line decides, so a flavour can be put back after its kind is excluded.
  // Either one list for both ends (scope), or a list per end (endsDiffer), never both (owner, 26 Nov).
  scope: z.array(z.string()).optional(), // both ends (when the ends don't differ)
  endsDiffer: z.boolean().optional(), // true: expectsFrom / expectsTo apply, scope doesn't
  expectsFrom: z.array(z.string()).optional(), // the inside / from end
  expectsTo: z.array(z.string()).optional(), // the container / to end
  exclude: z.array(z.string()).optional(), // kinds not taken at either end (their flavours too)
  strictness: z.enum(["strict", "warn"]).optional(), // strict (the default): a misfit is refused; warn: allowed, flagged
  // New items made in its view on the Diagram (owner, 29 Nov: "default is to not allow"): only the
  // kinds it takes (absent), or any kind.
  newItems: z.enum(["any"]).optional(),
  // For a tree: items sitting loose in it (nothing above, nothing inside) shown or not, and ones
  // hidden here by hand (owner, 26 Nov: a dynasty of Nuln's rulers without everyone else).
  loose: z.enum(["show", "hide"]).optional(), // absent: show
  hiddenHere: z.array(z.string()).optional(), // earlier: thing keys hidden; upgraded on read into inScope
  // A tree's scope (owner, 28 Nov): items brought in at the top though they hold nothing yet. Items in
  // the tree by a link are in scope anyway; everything else it would take is out of scope.
  inScope: z.array(z.string()).optional(),
  // A derived tree (owner, 2 Dec: "derive copy … a mask"): it follows another tree, storing only where
  // it differs. Its own links are moves; in `inScope` with a parent in the base, moved to the top here;
  // `takenOut`, not in this tree (what they held moves up). `basedOnBranch`: only that item and what's
  // under it in the base, the item at the top.
  basedOn: z.string().optional(), // tree link kind key
  basedOnBranch: z.string().optional(), // thing key
  takenOut: z.array(z.string()).optional(),
  // A group kind: how its groups' frames are drawn on the Diagram (owner, 30 Nov; on the kind, one
  // template for all its groups); absent: what a member brings from a tree drawn as that tree, an
  // item's copies and groups in a group ringed.
  groupLook: z.strictObject({
    broughtTrees: z.enum(["as trees", "as items"]).optional(),
    repeatLines: z.boolean().optional(),
    nestedLines: z.boolean().optional(),
    borderColour: z.string().optional(), // its frames' border (owner, 1 Dec); blank: the app's grey
    borderLine: z.enum(["solid", "dashed", "dotted"]).optional(), // blank: dashed
  }).optional(),
  // What its links carry: named fields, offered on each link (owner, 27 Nov: "links may carry multiple
  // values … and those values may be asymmetrical"). §3's "carries a value"; speed by direction (§4),
  // conductance by direction (§6). "A kind" (fear, kinship type) comes later.
  fields: z.array(LinkField).optional(),
  // A network type's matching kind of item (owner, 1 Dec: "auto create an item template for a network
  // connector"): Road for road. A link container kind that holds this network type is held by it unless
  // changed. Thing-kind key.
  itemKind: z.string().optional(),
  // Earlier (27 Nov): what its links could be part of. Upgraded on read into a link container kind.
  partOfTakes: z.array(z.string()).optional(),
  // Earlier (27 Nov, one day): a single value. Upgraded on read into `fields` (race-dimensions.ts).
  carries: z.enum(["nothing", "value"]).optional(),
  valueName: z.string().optional(),
  // How its links are drawn on maps and the Diagram (owner, 27 Nov). Absent: worked out from its
  // place in the world's order; a link can override colour and line.
  colour: z.string().optional(), // "#2f6f8f"
  line: z.enum(["solid", "dashed", "dotted"]).optional(),
  arrows: z.boolean().optional(), // one-way links drawn with an arrow; absent: yes
  // Where a connector meets a box, and its shape (owner, 1 Dec: "move freely around the edge rather
  // than snapping into the centre of a side … more fluid/bendy"). Absent: anywhere on the edge, curved.
  ends: z.enum(["edge", "side"]).optional(), // edge: where the line to the other box crosses it; side: the middle of a side
  curve: z.enum(["curved", "straight"]).optional(),
  // Diagram settings for its view (owner, 28 Nov): how a selected box is marked when this tree or network
  // is shown. Absent: the app's own.
  selectedColour: z.string().optional(), // border colour
  selectedLine: z.enum(["solid", "dashed", "dotted"]).optional(), // border style
  selectedFill: z.boolean().optional(), // filled with a tint of the colour (highlighted); absent: yes
  about: z.string().optional(),
  // Connectors (F4; owner, 6 Dec: "the available options can be shown on the connector template, the
  // specific ones are chosen on the connection itself"): the connector features, presets, packages or
  // groups its connectors may take (absent: any); and the item features they may join an item at (a
  // jetty, a wharf), with the one taken unless a connector chooses (absent: none).
  connectorFeatures: z.array(z.string()).optional(),
  joinsAt: z.strictObject({ features: z.array(z.string()), default: z.string().optional() }).optional(),
  // Not read (#288 put "crossed as" here by mistake; owner, 13 Dec: "We had a three step waterfall. I wouldn't
  // want arrival by boat translate into moving across the town by boat"): the item template's, then the item's,
  // then the journey's. Kept so data saved meanwhile still loads.
  crossedAs: z.string().optional(),
});
export type LinkKind = z.infer<typeof LinkKind>;

// A field filled in on a thing. `of` is the thing-kind it belongs to (fields are named per kind:
// settlement population ≠ polity population, §2); absent = a one-off field on this thing only.
export const ThingField = z.strictObject({
  of: z.string().optional(), // thing-kind key
  field: z.string(),
  value: z.string(), // the exact value; blank when only a word is given
  word: z.string().optional(), // one of the field's words (owner, 6 Dec: "qualitative descriptions as well as the current")
  copy: z.string().optional(), // a feature's value for its named second copy (the South gate's guards)
});
export type ThingField = z.infer<typeof ThingField>;

// One of a thing's names (§10): language or culture, era, kind (official, common, epithet), source.
export const ThingName = z.strictObject({
  name: z.string(),
  language: z.string().optional(),
  era: z.string().optional(),
  nameKind: z.string().optional(),
  source: z.string().optional(),
  // A functional other name (owner, 2 Dec): shown instead of its name in one tree (County of Averland
  // in "holding"), and there counting as this kind (Polity) for what the tree takes.
  shownIn: z.string().optional(), // tree link kind key
  asKind: z.string().optional(), // thing kind key
});
export type ThingName = z.infer<typeof ThingName>;

// A thing in the world (§1): a place, and later people, organisations, objects …
export const Thing = z.strictObject({
  ...common,
  kind: z.literal("thing"),
  world: z.string(),
  kinds: z.array(z.string()), // thing-kind keys; several allowed (Nuln: settlement + polity)
  // With a size, crossed as this network type (owner, 13 Dec: "overridden by item card"); absent: as its
  // item template says. crossings.ts.
  crossedAs: z.string().optional(),
  icon: z.string().optional(), // overrides its kind's icon
  look: IconLook.omit({ symbol: true }).optional(), // overrides its kind's mark
  colour: z.string().optional(), // its outline on the Diagram ("#2f6f8f"); blank: by depth
  // What it is as a container (owner, 30 Nov: one of none, tree, group or link container): "tree" may
  // hold in several trees (different views of the same thing); a group or a link container by one
  // kind. Absent: worked out from its links. Kept when emptied, so an empty group stays a group.
  container: z.strictObject({
    type: z.enum(["tree", "group", "links"]),
    kinds: z.array(z.string()), // the link kinds it holds by: tree kinds, one group kind, one link container kind
  }).optional(),
  excludedMembers: z.array(z.string()).optional(), // as a group: items brought in by a member, left out
  startsAt: z.string().optional(), // made of links: the item it's read from (Altdorf → Middenheim); thing key
  summary: z.string().optional(), // one line, shown under the name
  description: z.string().optional(), // the entry's text
  fields: z.array(ThingField),
  otherNames: z.array(ThingName).optional(),
  tags: z.array(z.string()).optional(),
  // Features activated here (owner, 5 Dec): linked, never copied. Its own values are in `fields`, with
  // `of` the feature's key (a difference from what's inherited).
  features: z.array(z.string()).optional(), // feature, preset or package keys
  featuresOff: z.array(z.string()).optional(), // a feature key, or "route>feature" (off only as that route brings it)
  // Two of a feature (owner, 6 Dec: "two … one of which needs to be named … when hitting an instance
  // and being kept"): the names given to extra copies here, each by the activation it comes by
  // (`from`) and which of that activation's copies it is (`nth`, absent: the first).
  copies: z.array(z.strictObject({ feature: z.string(), from: z.string(), nth: z.number().optional(), name: z.string() })).optional(),
  // A feature's own name on this one (owner, 7 Dec: "naming the feature on the instance"): Toll house,
  // called Fergie's here. The first of it; a second copy is named in `copies`. Feature key.
  // Its name here, and which of the feature's names it goes by here (`as`, owner 8 Dec: "Jelly Wharf ·
  // Jetty"); name "" when only `as` is set.
  featureNames: z.array(z.strictObject({ feature: z.string(), name: z.string(), as: z.string().optional() })).optional(),
  // Fields of its own (owner, 8 Dec: "a standard 'add a field' pop up"): their hints, other names,
  // words and allowed values, for a field no template or feature defines. `of` absent: its own field;
  // `of` a feature (and `copy` a named second copy): a field added to that feature here only.
  fieldDefs: z.array(z.lazy(() => OwnFieldDef)).optional(),
  fieldsHidden: z.array(z.string()).optional(), // its templates' fields hidden here, as "of|field" (owner, 6 Dec)
  along: z.array(AlongEntry).optional(), // a road's item: what sits along it, not an item (owner, 7 Dec)
  // Stub features (owner, 7 Dec: "'Stub Features' by name also works for items"): a feature by its name
  // only ("Old well"), with no fields or values ("what's the point"); flagged until made an item.
  stubFeatures: z.array(z.string()).optional(),
  kindNames: z.array(z.strictObject({ kind: z.string(), name: z.string() })).optional(), // a template shown by another of its names here
  presets: z.array(z.strictObject({ kind: z.string(), preset: z.string() })).optional(), // the preset picked on a template (owner, 10 Dec)
  // The models it brings when it moves, over its templates' (owner, 15 Dec). traveller-models.ts.
  models: NamedModels.optional(),
});
export type Thing = z.infer<typeof Thing>;

// A link between two things (§3), with optional dates (start / end readable, §7) and a value.
// A link has no name of its own (`name` is left blank): it is always shown by its ends.
export const Link = z.strictObject({
  ...common,
  kind: z.literal("link"),
  world: z.string(),
  from: z.string(), // thing key
  linkKind: z.string(), // link-kind key
  to: z.string(), // thing key
  fields: z.array(LinkValue).optional(), // what it carries: its link kind's fields, and any of its own
  value: z.string().optional(), // earlier (27 Nov, one day): a single value; upgraded on read into `fields`
  // A group membership can bring more than the member itself (owner, 26 Nov: "a container brings its
  // items with it"): its contents in one tree, or, for a group, its members. Worked out each time,
  // so what's added there later is in the group too.
  brings: z.enum(["contents", "members"]).optional(),
  broughtFrom: z.array(z.string()).optional(), // for contents: the trees (link kind keys) they're taken from (owner, 28 Nov: several)
  start: z.string().optional(), // in-world date, as written, until calendars come
  end: z.string().optional(),
  note: z.string().optional(), // the link's own note (owner, 27 Nov: a link's own card)
  // Roads and the like (owner, 27 Nov; design §3–4): the world item this link is a stretch of (the
  // Great North Road: a thing with its own name, entry and links), and the world item that stands for
  // this link itself, once it needs links of its own ("a link that needs links becomes a thing").
  partOf: z.array(z.string()).optional(), // thing keys: the link containers it's in (several allowed, as groups)
  asThing: z.string().optional(), // thing key
  // A position along a road or a stretch (owner, 1 Dec; design §4 "sits on a segment at a measured
  // position"): the link runs from a place to the road (a link container) or to a stretch's world item,
  // and is measured from this item (an end, a place on it, or another item sitting on it). How far is
  // in the link's own fields, matched by name to the stretches' fields ("distance 11"). Nothing
  // derived is stored.
  measuredFrom: z.string().optional(), // thing key
  // Which way from there (owner, 1 Dec: "towards H / towards K"): an item on it; blank: inward from
  // an end, else the road's reading direction. A share of the way ("50%", "1/2", or a plain number with
  // `fraction` ticked) is of the way from measuredFrom to towards.
  towards: z.string().optional(), // thing key
  fraction: z.boolean().optional(), // true: a plain number is a share of the way (0.5 = half), not a distance
  colour: z.string().optional(), // drawn in this colour, not its link kind's
  line: z.enum(["solid", "dashed", "dotted"]).optional(), // drawn with this line, not its link kind's
  ends: z.enum(["edge", "side"]).optional(), // as its link kind's, or its own
  curve: z.enum(["curved", "straight"]).optional(),
  // Its features (F4): chosen here, from what its network type offers; switched off by route, and its
  // own values (`of` the feature), as on an item. Rolled across to the world item that stands for it.
  features: z.array(z.string()).optional(),
  featuresOff: z.array(z.string()).optional(),
  // Two of a feature (owner, 6 Dec: "two … one of which needs to be named … when hitting an instance
  // and being kept"): the names given to extra copies here, each by the activation it comes by
  // (`from`) and which of that activation's copies it is (`nth`, absent: the first).
  copies: z.array(z.strictObject({ feature: z.string(), from: z.string(), nth: z.number().optional(), name: z.string() })).optional(),
  // A feature's own name on this one (owner, 7 Dec: "naming the feature on the instance"): Toll house,
  // called Fergie's here. The first of it; a second copy is named in `copies`. Feature key.
  // Its name here, and which of the feature's names it goes by here (`as`, owner 8 Dec: "Jelly Wharf ·
  // Jetty"); name "" when only `as` is set.
  featureNames: z.array(z.strictObject({ feature: z.string(), name: z.string(), as: z.string().optional() })).optional(),
  // Fields of its own (owner, 8 Dec: "a standard 'add a field' pop up"): their hints, other names,
  // words and allowed values, for a field no template or feature defines. `of` absent: its own field;
  // `of` a feature (and `copy` a named second copy): a field added to that feature here only.
  fieldDefs: z.array(z.lazy(() => OwnFieldDef)).optional(),
  values: z.array(z.lazy(() => ThingField)).optional(),
  // Where it joins each end (F4): an item feature key; "" for none; absent: its network type's default.
  fromAt: z.string().optional(),
  toAt: z.string().optional(),
  // An item sitting along as a range (owner, 13 Dec: "size on an item … roll with your suggestion when it
  // comes to the marsh"): its sitting link starts where it's placed and ends at `rangeEnd`, as a range
  // entry's `end` does (`end` here is when the link stops being so).
  range: z.boolean().optional(),
  rangeEnd: RangeEnd.optional(),
  beside: z.boolean().optional(), // sitting beside what it's on, not on it (as an entry's `beside`)
  along: z.array(AlongEntry).optional(), // what sits along it, not an item (owner, 7 Dec)
});
export type Link = z.infer<typeof Link>;

// A feature (owner, 4–5 Dec; build log "5 Dec 2026: World — features design" and "6 Dec 2026: World —
// F1a, the stored shape"): what an item has (walls, barracks, a jetty), as a kind is what it is. One
// sort, four forms: a group of features (and sub-groups); a feature with its fields; a preset, a
// feature with values filled in (stone walls); a package, a list of features and presets. Activated
// on kinds and items, never copied: linked all the way down.
export const FeatureValue = z.strictObject({ field: z.string(), value: z.string() });
export type FeatureValue = z.infer<typeof FeatureValue>;
export const Feature = z.strictObject({
  ...common,
  kind: z.literal("feature"),
  world: z.string(),
  form: z.enum(["group", "feature", "preset", "package"]),
  // Where it can go (owner, 7 Dec: "remove the distinction between connector and item feature … tick
  // boxes"): on items, on connectors (as a whole), either or both; a preset follows its feature. Read with
  // appliesTo (features.ts). `for` is the earlier shape (one or the other; absent: items), read when
  // `on` isn't set.
  on: z.array(z.enum(["items", "connectors"])).optional(),
  for: z.enum(["items", "connectors"]).optional(),
  in: z.string().optional(), // a group or feature: the group it sits in
  // Other types it's in too (owner, 12 Dec: types "the same sort of thing" as template groups, a feature in
  // several). Read with featureTypes (features.ts).
  alsoIn: z.array(z.string()).optional(),
  // A feature can be a flavour of another (owner, 10 Dec: "Gate house a subclass of wall"): it has the
  // parent's fields (less those hidden here, "parent|field") and its own, and is taken wherever the
  // parent is named. feature-flavours.ts.
  flavourOf: z.string().optional(),
  fieldsHidden: z.array(z.string()).optional(),
  fields: z.array(KindField).optional(), // a feature: its fields
  otherNames: z.array(z.string()).optional(), // also called (owner, 6 Dec): Quick add takes any of them
  of: z.string().optional(), // a preset: its feature
  values: z.array(FeatureValue).optional(), // a preset: the values it fills in
  has: z.array(z.string()).optional(), // a package: its features and presets
  // A feature that rules out others (owner, 5 Dec: "precludes"): each a feature, preset, package or group
  // that can't be on with it; refused, or with `warn`, flagged. Either way round.
  precludes: z.array(z.strictObject({ feature: z.string(), warn: z.boolean().optional() })).optional(),
  // It can sit along a connector at a position, before it's an item (owner, 7 Dec: "features should
  // have the option of 'sits on' … they would get distance values"). A preset follows its feature.
  // Without it a feature can still be on a connector as a whole; it just has no place along it.
  sitsOn: z.boolean().optional(),
  // Sitting along: at a point, or over a range (owner, 13 Dec: "let the differentiator be set up on the
  // feature itself rather than the instance"). Blank: a point. A preset and a flavour follow their feature.
  sitsAs: z.enum(["point", "range"]).optional(),
  // Models used whilst a traveller is inside it (owner, 15 Dec: "putting models on features"): during only.
  // A preset and a flavour read their feature's after their own. feature-models.ts.
  models: NamedModels.optional(),
  // Open when (owner, 20 Dec: blocks): a formula condition ("not (transport is Cart)", "mod(t, 1) >= 0.25");
  // while it's false a traveller coming to it waits; if it can never be true, the journey stops there. blocks.ts.
  openWhen: z.string().optional(),
  about: z.string().optional(),
});
export type Feature = z.infer<typeof Feature>;

// --- Events and models (owner, 9 Dec: propagation from first principles) ----------------------------
// Research: spec/research/propagation-first-principles.md (WorldBuilder, branch
// propagation-first-principles) §4–7, example 1: a person travelling a set route. Events sit in their
// own place under Kinds for now (owner, 9 Dec), until the timeline and the log come.

// One input a model reads (§7): its name in the formula, a default, and the field it reads on the
// moved item, its transport or the connector, when that field goes by another name ("travel speed").
export const ModelInput = z.strictObject({
  name: z.string(), // a plain word, used in the formula: speed, start, drop
  about: z.string().optional(),
  default: z.string().optional(), // the model's own value; blank: none (missing is flagged)
  // The fields it reads, the first found (owner, 10 Dec: "Moving pace and walking pace"); absent: a
  // field of the input's own name.
  reads: z.array(z.string()).optional(),
  fromWorld: z.boolean().optional(), // a world variable read as an input while working out (world-settings.ts); never stored
});
export type ModelInput = z.infer<typeof ModelInput>;

// A package of fields (owner, 11 Dec: "Packages of fields as well for use across template"): a named
// list of fields, added to a template, feature or network type in one go. Copied in, as a starting
// list: changing the package later doesn't change what it was added to. field-lists.ts.
export const FieldPackage = z.strictObject({
  ...common,
  kind: z.literal("field-package"),
  world: z.string(),
  about: z.string().optional(),
  fields: z.array(KindField),
});
export type FieldPackage = z.infer<typeof FieldPackage>;

// A model (§5): how fast, as a formula over its inputs and t (time since setting off), and how far:
// along a connector's length, or by places (hops). The owner's own, editable and visible (owner,
// 9 Dec: "I need the ability to put my own in so I can play with it"); the ready-made ones are copies.
// A model as set up on a journey or in a package (owner, 12 Dec): the model, and each name it reads given
// a flat value or fed by another model (a slot of its own, set up the same way), or the same instance as
// another slot (`same`: its id). model-setup.ts.
export type ModelSlot = { id: string; model: string; inputs?: SlotInput[] };
export type SlotInput = { name: string; value?: string; fixed?: boolean; model?: ModelSlot; same?: string };
export const ModelSlot: z.ZodType<ModelSlot> = z.lazy(() =>
  z.strictObject({
    id: z.string(),
    model: z.string(),
    inputs: z.array(SlotInputSchema).optional(),
  }),
);
export const SlotInputSchema: z.ZodType<SlotInput> = z.lazy(() => z.strictObject({ name: z.string(), value: z.string().optional(), fixed: z.boolean().optional(), model: ModelSlot.optional(), same: z.string().optional() }));

export const Model = z.strictObject({
  ...common,
  kind: z.literal("model"),
  world: z.string(),
  about: z.string().optional(),
  // How far: miles along the route, or places reached; or "wait", a wait model (owner, 10 Dec): its
  // formula is how long a stop takes, reading the place's characteristics.
  // "carried" (owner, 11 Dec: "numbers and ringfence … speed could take weariness at the previous time
  // slice as a factor which is in itself calculated based on prior moving time"): a value the journey
  // carries from place to place (weariness, money). carried.ts.
  // "package" (owner, 11 Dec: "models should also be able to come as packages … model presets more as
  // the package of specific models to prepopulate with"): its top box (`box`) holds them; no formula.
  measure: z.enum(["length", "places", "wait", "carried", "package"]),
  // Travel: what its output is a rate of, per unit time (owner, 13 Dec: "the model has to know that speed is
  // defined as len/time … where as a different model may track pathogens instead of length"): a field, and
  // a leg is done when the connector's amount of it is covered. Absent: length. journeys.ts.
  of: z.string().optional(),
  splitAll: z.boolean().optional(), // a plain model: stop at places on the way (connectors split at what sits on them), copied onto a journey that picks it (owner, 12 Dec). A package keeps its own in its `box`.
  // A package is exactly the event card's top box (owner, 12 Dec: "I have the top box on an event card,
  // this is basically the packages, so let's make them equivalent"): the top model and what feeds it,
  // the wait at places, values, stopping at places on the way, slices. The same fields as a journey's.
  // Absent: nothing set yet. event-layers.ts.
  box: z.lazy(() => TopBox).optional(),
  // What it gives, named at the start of its formula line (owner, 12 Dec: "the output variable should be
  // named at the start of the line and parsed via an ="): "pace = speed × mud". Absent: speed (travel),
  // wait (a wait); a carried model's is `carries`. model-lines.ts.
  output: z.string().optional(),
  // Apply the features' modifiers to what it gives (owner, 13 Dec: "effectively it just becomes a two stage
  // calc"); absent: as worked out, the modifiers flagged. An event, template or package can override it.
  applyModifiers: z.boolean().optional(),
  // A running total's: how a whilst-here change to it is undone on leaving (owner, 15 Dec: "I think it's a
  // model flag … can it operate on the base"): "left" (absent), what's left of it; "given", the amount
  // given. A package, template, event, network type, item type or leg can change it; a feature's field last.
  unwind: UNWIND.optional(),
  rate: z.string(), // how fast, per unit of time: "speed", "max(lowest, start - drop * floor(t))"; carried: its change per unit time while moving
  carries: z.string().optional(), // carried: the value's name, read by other models' formulas (weariness)
  start: z.string().optional(), // carried: its value setting off (a formula; blank: 0)
  waiting: z.string().optional(), // carried: its change per unit time while waiting at a place (blank: none)
  arriving: z.string().optional(), // carried: its new value on reaching a place (blank: unchanged)
  steps: z.enum(["continuous", "whole"]).optional(), // whole: progress is read at each whole unit; absent: continuous
  // How finely it's worked out (owner, 12 Dec: "where do I see and change this 1/256 … a setting on each
  // model's card … alongside which variable is sliced"): a slice's size ("1/256", "0.5") and what's sliced,
  // time (units of time) or distance (the connector's measure; for a model by places, a share of a stretch).
  // Absent: 1/256 of a unit of time. An event's own setting wins.
  slice: z.string().optional(),
  sliceBy: z.enum(["time", "distance"]).optional(),
  inputs: z.array(ModelInput),
});
export type Model = z.infer<typeof Model>;

// A value given on a journey for one of its model's inputs (or length), at some level (§6.3, §7).
// `fixed` (owner, 13 Dec: "a fix tickbox … which would make the value invariant"): no modifier changes it.
export const JourneyValue = z.strictObject({ input: z.string(), value: z.string(), fixed: z.boolean().optional() });
export type JourneyValue = z.infer<typeof JourneyValue>;

// What an event moves, and how (§6: the propagation item attached to the event). The route is nodes
// plus edges (owner, 9 Dec): places[i] to places[i + 1] by links[i]; "" where no connector is chosen
// (a gap, flagged). Settings cascade, the most specific winning: a stretch, its network type, the trip.
export const Journey = z.strictObject({
  what: z.string().optional(), // the thing moved (Bob)
  transport: z.string().optional(), // what carries it, if named (Bessie): its fields read first
  places: z.array(z.string()), // thing keys, in order
  links: z.array(z.string()), // link keys, one fewer than places; "" for none
  model: z.string().optional(), // the model for the whole trip (model key)
  values: z.array(JourneyValue).optional(), // for the whole trip
  // A network type's own: a model, a transport (owner, 9 Dec: "per mode of transport"), values, and
  // features switched off on all its stretches (owner, 10 Dec: "allow a disable for features, including
  // for all"): `featuresOff` by feature key, `allOff` every feature.
  networks: z.array(z.strictObject({ networkType: z.string(), model: z.string().optional(), setup: ModelSlot.optional(), split: z.enum(["yes", "no"]).optional(), transport: z.string().optional(), values: z.array(JourneyValue).optional(), featuresOff: z.array(z.string()).optional(), allOff: z.boolean().optional(), unwind: UNWIND.optional() })).optional(),
  // A stretch's own: a model, a transport, values, and features switched off for this journey (owner,
  // 9 Dec: "switch off features for the purposes of the journey - eg the rest house on the road"), or
  // all of them (10 Dec); `split`: broken at what sits on it (owner, 10 Dec), each becoming a node.
  stretches: z.array(z.strictObject({ link: z.string(), model: z.string().optional(), setup: ModelSlot.optional(), transport: z.string().optional(), values: z.array(JourneyValue).optional(), featuresOff: z.array(z.string()).optional(), allOff: z.boolean().optional(), split: z.enum(["yes", "no"]).optional(), noSplitAt: z.array(z.string()).optional(), crossedAs: z.string().optional(), unwind: UNWIND.optional(), showSpans: z.boolean().optional() })).optional(), // crossedAs: a crossing's network type (crossings.ts)
  splitAll: z.boolean().optional(), // every connector broken at what sits on it
  // Whether the features' modifiers change what each model gives (owner, 13 Dec: "Models, packages and
  // templates get a tick to apply output modifiers"): set here, it overrides each model's own tick.
  applyModifiers: z.enum(["yes", "no"]).optional(),
  // How whilst-here changes to running totals are undone on leaving, over each model's own (owner, 15 Dec);
  // a network type, item type or leg can change it below.
  unwind: UNWIND.optional(),
  // The event template it follows (owner, 12 Dec: "this is the templates"): its lower part (what moves,
  // transport, by network type, by item type) and, unless the event picks its own, its top box.
  template: z.string().optional(),
  // A node's own (owner, 10 Dec: "each node should have the same treatment as each connection"): a wait
  // (overriding), else a wait model reading the node's characteristics, with values; its features
  // switched off, or all. `place` is a thing key, or an entry along a connector (along:…).
  // `carried`: a running total set on arriving there (weariness 0 after a night at an inn), by its name.
  // `interact` (owner, 12 Dec: "interact with nodes … at each node (represents a traveller bypassing the
  // town)"): "no" goes straight past it (no wait, no running totals set, its features not read); "yes"
  // stops there even where the levels above go past. A place on a connector is a stop only if it interacts.
  // The spans along a leg (owner, 15 Dec: "'Show spans' gives a collapsible box"; "treat it as any other
  // section please"; "The ticks only declutter not deactivate"): `showSpans` on the journey, and on a
  // stretch to differ from it, only shows them. A span's own settings, as a stretch's; a span with any
  // cuts its leg at its ends (no stop there unless `stop` or a `wait` is set). journeys.ts sectionsOf.
  showSpans: z.boolean().optional(),
  // `until` (owner, 20 Dec): after any wait, it waits on until this condition holds (a formula condition:
  // "weariness < 2", "mod(t, 1) >= 0.25"), on a stop, an item type and a span's stop alike.
  spans: z.array(z.strictObject({ link: z.string(), span: z.string(), model: z.string().optional(), values: z.array(JourneyValue).optional(), featuresOff: z.array(z.string()).optional(), allOff: z.boolean().optional(), transport: z.string().optional(), stop: z.boolean().optional(), wait: z.string().optional(), until: z.string().optional() })).optional(),
  stops: z.array(z.strictObject({ place: z.string(), interact: z.enum(["yes", "no"]).optional(), wait: z.string().optional(), until: z.string().optional(), model: z.string().optional(), values: z.array(JourneyValue).optional(), featuresOff: z.array(z.string()).optional(), allOff: z.boolean().optional(), carried: z.array(JourneyValue).optional() })).optional(),
  // An item type's own (owner, 10 Dec: "each item type a setting in a section like network settings"):
  // for every node of that template (or its flavours).
  kinds: z.array(z.strictObject({ kind: z.string(), split: z.enum(["yes", "no"]).optional(), wait: z.string().optional(), until: z.string().optional(), model: z.string().optional(), values: z.array(JourneyValue).optional(), featuresOff: z.array(z.string()).optional(), allOff: z.boolean().optional(), unwind: UNWIND.optional() })).optional(),
  // The wait model at places (owner, 12 Dec: one choice in the top box, so a package or template can set
  // it and an event change it); "" for none. It goes first among the models, so it's the one used.
  waitModel: z.string().optional(),
  // The journey's models and model packages (owner, 11 Dec: "it should just be 'add another model' (so you
  // can add as many as you want)"): one model per variable (how fast, wait, each running total), the
  // first given wins. Absent: read from the earlier `model`, `waitModel` and `carried`.
  models: z.array(z.string()).optional(),
  // Which model gives a variable to which reader (owner, 11 Dec: "a model which is an input to a top model
  // may also require model inputs … the top model takes one weariness model and some other factor takes a
  // different one"): `reader` a model key, or "journey" for the journey's own (how fast, wait). Absent:
  // the first on the list that gives it.
  bindings: z.array(z.strictObject({ reader: z.string(), variable: z.string(), model: z.string() })).optional(),
  // Which model carries a value, where more than one carries that name (owner, 11 Dec); else the one there is.
  carried: z.array(z.strictObject({ name: z.string(), model: z.string() })).optional(),
  // How fast, as one model or package set up (owner, 12 Dec: "either the model or package gets selected"):
  // the top model, each name it reads flat or fed by a model, and so on down. Absent: worked out from
  // `models` and `bindings` as before. `package`: the package it was set up from, if any.
  setup: ModelSlot.optional(),
  setupFrom: z.string().optional(),
  // Following the package's set-up as it changes (owner, 12 Dec: "if I make a change to a model it also
  // seems like I have to reset every event"); a change made on the journey stops it.
  slice: z.string().optional(), // as a model's; the event's wins over its models'
  sliceBy: z.enum(["time", "distance"]).optional(),
  setupFollows: z.boolean().optional(), // false: detached (its own `setup`); absent: follows
  // Where it differs from what it follows: one name of one slot (by slot id), set as here.
  setupDiffs: z.array(z.strictObject({ slot: z.string(), name: z.string(), input: z.lazy(() => SlotInputSchema) })).optional(),
  // The dot that shows where it is on the slider's line and the diagram (owner, 12 Dec: "make the slider dot
  // icon configurable"): the same icon look as items (owner, 12 Dec: "the same functionality as item …
  // template & card icon"). Absent shape: a circle.
  dot: IconLook.optional(),
  // Its route's colour on the Diagram and the event card (owner, 12 Dec); absent: the dot's colour.
  routeColour: z.string().optional(),
  // Where the traveller's values are ranges ("speed 5-10", owner 20 Dec): how it chooses within them, as
  // fast as it can (absent) or no faster than it needs (ending no later). ranges.ts.
  rangeRule: z.enum(["fastest", "needed"]).optional(),
});
export type Journey = z.infer<typeof Journey>;

// The top box of an event card, as a package holds it (owner, 12 Dec): the journey's own top fields.
export const TopBox = Journey.pick({ setupFrom: true, setup: true, setupFollows: true, setupDiffs: true, models: true, bindings: true, waitModel: true, values: true, splitAll: true, slice: true, sliceBy: true, applyModifiers: true, unwind: true });
export type TopBox = z.infer<typeof TopBox>;

// An event (§6.2): something that happens in the world whether or not anything is worked out from it
// ("Bob makes a journey"). For now with only a journey; dates and the log come with the timeline.
export const WorldEvent = z.strictObject({
  ...common,
  kind: z.literal("event"),
  world: z.string(),
  summary: z.string().optional(),
  description: z.string().optional(),
  start: z.string().optional(), // in-world date, as written, until calendars come
  journey: Journey.optional(),
});
export type WorldEvent = z.infer<typeof WorldEvent>;

// An event template (owner, 12 Dec: "Then I have down to networks and items. This is the templates"):
// the lower part of an event card (what moves, transport, by network type, by item type), with its top
// box following a package (or set here). Its journey has no route. Events follow it. event-layers.ts.
export const EventTemplate = z.strictObject({
  ...common,
  kind: z.literal("event-template"),
  world: z.string(),
  about: z.string().optional(),
  journey: Journey,
});
export type EventTemplate = z.infer<typeof EventTemplate>;

export const WORLD_KINDS = ["thing-kind", "link-kind", "feature", "thing", "link", "model", "event", "event-template", "field-package"] as const;

export const Item = z.discriminatedUnion("kind", [Game, Package, RaceProfile, Unit, Equipment, MagicItem, SpecialRule, Spell, Lore, SlotKind, TroopType, ArmyList, CompositionRule, Patch, AliasList, Ally, Source, SettingValue, Sandbox, Context, Roster, ThingKind, LinkKind, Feature, Thing, Link, Model, WorldEvent, EventTemplate, FieldPackage]);
export type Item = z.infer<typeof Item>;
export type ItemKind = Item["kind"];
