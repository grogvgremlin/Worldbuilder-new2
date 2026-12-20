// One item as a card that reads like the book entry, with a switch to its stored form as text.
// Every name that matched an item is a link to it. Stubs are marked "not entered yet".
// Data structure: rebuild/data-structure.md §9.

import { bookOf, kindOf } from "../../library/bibliography";
import { useState } from "react";
import YAML from "yaml";
import type { ArmyList, CompositionRule, Equipment, Game, Item, Limit, Source, Options as OptionsCell, Package, Patch, RaceProfile, SlotKind, SpecialRule, Spell, Lore, Stat, Stats, Term, Unit, UnitRow } from "../../items/items";
import { writeStat } from "../../notation/values";
import { unitAsPrinted } from "../../rules/race-deltas";
import { dimensionsOf, gameOf } from "../../items/race-dimensions";
import { changeText } from "../../packages/patch-tabs";
import type { AppData } from "../app-data";
import type { Nav } from "../App";
import * as words from "../words";
import { nameOf } from "./GameScreen";
import { basisOf } from "../../library/based-on";
import { booksUsing, otherNames, type SplitHow } from "../../library/split";

type Ctx = { items: Item[]; byKey: Map<string, Item>; nav: Nav };
type View = "entered" | "stored";

export function ItemScreen({ data, nav, itemKey }: { data: AppData; nav: Nav; itemKey: string }) {
  const [view, setView] = useState<View>("entered");
  const [, setMoved] = useState(0);
  const item = data.items.find((i) => i.key === itemKey);
  if (!item) return <p>Not on the device any more.</p>;
  const ctx: Ctx = { items: data.items, byKey: new Map(data.items.map((i) => [i.key, i])), nav };
  return (
    <section className="card">
      <h1>{item.name}</h1>
      <p className="sub">
        {item.kind.replace("-", " ")}
        {item.homePackage && (
          <>
            {" · "}
            <button className="link" onClick={() => nav.open({ name: "package", key: item.homePackage! })}>{nameOf(item.homePackage, data.items)}</button>
          </>
        )}
        {citation(item) && (
          <>
            {" · "}
            <SourceLink reference={citation(item)!} ctx={ctx} />
          </>
        )}
      </p>
      {item.status === "stub" && <p className="stub">Not entered yet: only its name is known.</p>}
      <nav className="segments">
        <button className={view === "entered" ? "on" : ""} onClick={() => setView("entered")}>As entered</button>
        <button className={view === "stored" ? "on" : ""} onClick={() => setView("stored")}>Stored form</button>
      </nav>
      {view === "stored" ? <pre className="text">{YAML.stringify(item, { lineWidth: 0 })}</pre> : <Card item={item} ctx={ctx} view={view} />}
      {item.notes && <p className="hint">{item.notes}</p>}
      <BasedOn item={item} data={data} ctx={ctx} onChanged={() => setMoved((n) => n + 1)} />
      <SplitNames item={item} data={data} onChanged={() => setMoved((n) => n + 1)} />
      <UsedBy item={item} ctx={ctx} />
      {item.homePackage && item.status !== "stub" && <MoveToBook item={item} data={data} onMoved={() => setMoved((n) => n + 1)} />}
    </section>
  );
}

function Card({ item, ctx, view }: { item: Item; ctx: Ctx; view: View }) {
  switch (item.kind) {
    case "unit":
      return <UnitCard unit={item} ctx={ctx} />;
    case "equipment":
      return <EquipmentCard eq={item} ctx={ctx} />;
    case "magic-item":
      return (
        <>
          {item.extremelyCommon && <p className="sub">Extremely common: may be taken more than once.</p>}
          {item.repeats && <p className="sub">Repeats: one model may take it more than once, adding up.</p>}
          <EquipmentCard eq={{ ...item, kind: "equipment", aliases: [] }} ctx={ctx} />
        </>
      );
    case "special-rule":
      return <RuleCard rule={item} />;
    case "spell":
      return <SpellCard spell={item} ctx={ctx} />;
    case "lore":
      return <LoreCard lore={item} ctx={ctx} />;
    case "race-profile":
      return <RaceCard race={item} ctx={ctx} />;
    case "slot-kind":
      return <SlotKindCard slot={item} ctx={ctx} />;
    case "army-list":
      return <ArmyListCard list={item} ctx={ctx} />;
    case "composition-rule":
      return <CompositionCard rule={item} />;
    case "package":
      return <PackageCard pkg={item} ctx={ctx} />;
    case "source":
      return <SourceCard source={item} ctx={ctx} />;
    case "patch":
      return <PatchCard patch={item} ctx={ctx} />;
    default:
      return null;
  }
}

// --- Pieces ---------------------------------------------------------------------------------------

function Links({ terms, ctx }: { terms: Term[] | undefined; ctx: Ctx }) {
  if (!terms?.length) return null;
  return (
    <>
      {terms.map((t, i) => (
        <span key={i}>
          {i > 0 && ", "}
          {t.change === "remove" && "not "}
          {t.change === "replace" && "replacing "}
          <ItemLink name={words.termText(t)} itemKey={t.item} ctx={ctx} />
          {t.as && t.as !== "Unit" && <span className="sub"> ({t.as.toLowerCase()})</span>}
        </span>
      ))}
    </>
  );
}

function ItemLink({ name, itemKey, ctx }: { name: string; itemKey: string | null | undefined; ctx: Ctx }) {
  if (!itemKey || !ctx.byKey.has(itemKey)) return <span>{name}</span>;
  const stub = ctx.byKey.get(itemKey)!.status === "stub";
  return (
    <button className={"link" + (stub ? " stub-link" : "")} onClick={() => ctx.nav.open({ name: "item", key: itemKey })}>
      {name}
    </button>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  if (children === undefined || children === null || children === "" || children === false) return null;
  return (
    <div className="field">
      <span className="label">{label}</span>
      <span>{children}</span>
    </div>
  );
}

const STATS = ["M", "WS", "BS", "S", "T", "W", "I", "A", "Ld"];

// A worked-out value ("-" for none) or an entered one.
function cell(value: unknown): string {
  if (value === undefined) return "";
  if (value === "-") return "-";
  return writeStat(value as Stat);
}

// The game's statline (Library → the game → Configuration), from the item's key: tow.unit.… -> tow.
function statNames(ctx: Ctx, itemKey: string): string[] {
  const game = ctx.items.find((i): i is Game => i.kind === "game" && i.shortName === itemKey.split(".")[0]);
  return game?.statlines.model.length ? game.statlines.model : STATS;
}

function StatTable({ lines, stats: STATS }: { lines: { name: string; stats: Stats; save?: Stat }[]; stats: string[] }) {
  const hasSave = lines.some((l) => l.save !== undefined);
  return (
    <div className="grid-wrap">
      <table className="stats">
        <thead>
          <tr>
            <th></th>
            {STATS.map((s) => <th key={s}>{s}</th>)}
            {hasSave && <th>Save</th>}
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <th>{l.name}</th>
              {STATS.map((s) => <td key={s}>{cell(l.stats[s])}</td>)}
              {hasSave && <td>{writeStat(l.save)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// --- Cards ----------------------------------------------------------------------------------------

// The Library shows a unit as entered: its lines as typed (a champion's change as "+1"). Working
// lines out (race, options taken, mount) is the roster card's job (owner, 22 Nov).
function UnitCard({ unit: stored, ctx }: { unit: Unit; ctx: Ctx }) {
  // As entered: stats shown as printed (race + the difference stored).
  const unit = unitAsPrinted(stored, ctx.items, ctx.byKey);
  const own = unit.rows[0];
  const category = ctx.items.find((i): i is ArmyList => i.kind === "army-list" && i.entries.some((e) => e.unit === unit.key))?.entries.find((e) => e.unit === unit.key)?.category;
  const slotNames = new Map(ctx.items.filter((i): i is SlotKind => i.kind === "slot-kind").map((s) => [s.code, s.name]));
  const slotCodes = new Set(unit.rows.map((r) => r.slotCode).filter((c): c is string => !!c));
  // Worked out from the race cell, the unit it's based on, the line as entered and kit; a plain
  // standard bearer has no line of its own; mounts and steeds have theirs.
  const lines = unit.rows
    .filter((r) => r === own || Object.keys(r.stats).length > 0)
    .map((r) => ({ name: r.name ?? (r === own ? unit.name : r.type), stats: r.stats, save: r.save }));
  const limits = own.limits?.limits ?? [];
  const unitLimits = limits.filter((l) => !isOptionsLimit(l) && !slotCodes.has(l.counts));
  return (
    <>
      {unit.inherits && (
        <p className="hint">
          Based on <ItemLink name={unit.inherits.name} itemKey={unit.inherits.item} ctx={ctx} />: what isn't written here comes from it.
        </p>
      )}
      <Field label="Category">{unit.class === "mount" ? "Mount (taken through another unit)" : category}</Field>
      <Field label="Troop type">{own.troopType && (own.troopType.type + (own.troopType.character ? " (character)" : ""))}</Field>
      <Field label="Size">{words.rangeText(own.size)}</Field>
      <Field label="Cost">{words.costText(own.cost)}</Field>
      <Field label="Base">{own.baseSize && (own.baseSize.text ?? `${own.baseSize.width}×${own.baseSize.depth} ${own.baseSize.unit ?? ""}`)}</Field>
      <Field label="Profile">{Object.values(own.profile ?? {}).join(" · ")}</Field>
      {lines.some((l) => Object.keys(l.stats).length > 0) && <StatTable stats={statNames(ctx, unit.key)} lines={lines} />}
      <Field label="Equipment">{own.equipment.length > 0 && <Links terms={own.equipment} ctx={ctx} />}</Field>
      <Field label="Special rules">{own.rules.length > 0 && <Links terms={own.rules} ctx={ctx} />}</Field>
      <Field label="Status">{own.statuses.length > 0 && <Links terms={own.statuses} ctx={ctx} />}</Field>
      <Field label="Command">
        {own.slots &&
          (own.slots.none
            ? "None"
            : own.slots.slots.map((s) => words.slotText(s, s.fromUnitRows ? unit.rows.find((r) => r.slotCode === s.code) : undefined, slotNames)).join(", "))}
      </Field>
      <OptionsField label="Options" cell={own.equipmentOptions} limit={limits.find((l) => l.counts.toLowerCase() === "equipment options")} ctx={ctx} />
      <OptionsField label="Rules options" cell={own.rulesOptions} limit={limits.find((l) => l.counts.toLowerCase() === "rules options")} ctx={ctx} />
      {own.limits?.none && <Field label="Limit">None (not the inherited one)</Field>}
      {unitLimits.length > 0 && <Field label="Limit">{unitLimits.map((l) => (l.counts === "unit" ? words.limitAmountText(l) : words.limitText(l))).join("; ")}</Field>}
      {unit.rows.slice(1).map((r, i) => (
        <SlotRow key={i} row={r} ctx={ctx} slotNames={slotNames} limits={limits.filter((l) => l.counts === r.slotCode)} />
      ))}
    </>
  );
}

function isOptionsLimit(limit: Limit): boolean {
  return ["equipment options", "rules options"].includes(limit.counts.toLowerCase());
}

// An options cell under its heading; a limit on the whole set ("0–1 per 1,000 pts may take") heads it.
function OptionsField({ label, cell, limit, ctx }: { label: string; cell: OptionsCell | undefined; limit?: Limit; ctx: Ctx }) {
  const blocks = words.optionBlocks(cell);
  if (blocks.length === 0) return null;
  const linked = (cell?.groups ?? []).flatMap((g) => g.options).filter((o) => o.item);
  return (
    <div className="field block">
      <span className="label">{label}</span>
      {limit && <span className="sub">{words.limitAmountText(limit)} may take:</span>}
      {blocks.map((b, i) => (
        <div key={i} className="option-block">
          {b.heading && <span>{b.heading}</span>}
          <ul className="plain">{b.choices.map((c, j) => <li key={j}>{c}</li>)}</ul>
        </div>
      ))}
      {linked.length > 0 && (
        <p className="sub">
          See:{" "}
          {linked.map((o, i) => (
            <span key={i}>
              {i > 0 && ", "}
              <ItemLink name={o.name} itemKey={o.item} ctx={ctx} />
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

function SlotRow({ row, ctx, slotNames, limits }: { row: UnitRow; ctx: Ctx; slotNames: Map<string, string>; limits: Limit[] }) {
  const kind = row.slotCode ? slotNames.get(row.slotCode) ?? row.slotCode : row.type;
  return (
    <div className="slot">
      <h3>
        {row.name ?? kind} <span className="sub">{words.costText(row.cost)}{kind !== row.name ? ` · ${kind}` : ""}</span>
      </h3>
      <Field label="Equipment">{row.equipment.length > 0 && <Links terms={row.equipment} ctx={ctx} />}</Field>
      <Field label="Profile">{Object.values(row.profile ?? {}).join(" · ")}</Field>
      <OptionsField label="Options" cell={row.equipmentOptions} ctx={ctx} />
      <OptionsField label="Rules options" cell={row.rulesOptions} ctx={ctx} />
      {[...(row.limits?.limits ?? []), ...limits].map((l, i) => (
        <Field key={i} label="Limit">{l.of?.length ? `${l.of.join(", ")}: ${words.limitAmountText(l)}` : words.limitAmountText(l)}</Field>
      ))}
      {row.notes && <p className="hint">{row.notes}</p>}
    </div>
  );
}

function EquipmentCard({ eq, ctx }: { eq: Equipment; ctx: Ctx }) {
  const statEffects = STATS.filter((s) => eq.stats[s] !== undefined).map((s) => `${s} ${writeStat(eq.stats[s])}`);
  return (
    <>
      <Field label="Type">{eq.type}</Field>
      <Field label="Range">{eq.range}</Field>
      <Field label="Effects">{statEffects.join(", ")}</Field>
      <Field label="AP">{eq.armourPiercing}</Field>
      <Field label="Save">{writeStat(eq.save)}</Field>
      <Field label="Rules">{eq.rules.length > 0 && <Links terms={eq.rules} ctx={ctx} />}</Field>
      <Field label="Counts as">{eq.countsAs.length > 0 && <Links terms={eq.countsAs} ctx={ctx} />}</Field>
      <Field label="Also called">{eq.aliases.join(", ")}</Field>
      <Field label="Cost">{words.costText(eq.cost)}</Field>
      {eq.otherProfiles?.length ? (
        // A weapon with several profiles (sweep F5): the item's own fields are the first.
        <Field label="Profiles">
          <ul className="plain">
            <li>{eq.profileName ?? "As above"}</li>
            {eq.otherProfiles.map((p) => (
              <li key={p.name}>
                {p.name}: {[p.range && `R ${p.range}`, p.strength !== undefined && `S ${writeStat(p.strength)}`, p.armourPiercing && `AP ${p.armourPiercing}`].filter(Boolean).join(", ")}
                {p.rules.length > 0 && <>, <Links terms={p.rules} ctx={ctx} /></>}
              </li>
            ))}
          </ul>
        </Field>
      ) : null}
      {eq.text && <p>{eq.text}</p>}
    </>
  );
}

// A spell reads like the book's: type, casting value, range, then what it does.
function SpellCard({ spell, ctx }: { spell: Spell; ctx: Ctx }) {
  return (
    <>
      <Field label="Type">{spell.spellType}</Field>
      <Field label="Casting value">{spell.castingValue}</Field>
      <Field label="Range">{spell.range}</Field>
      <Field label="Rules">{spell.rules.length > 0 && <Links terms={spell.rules} ctx={ctx} />}</Field>
      {spell.text && <p>{spell.text}</p>}
    </>
  );
}

// A lore: its spells in order, each a link; the signature spell marked; groups (High / Low) named.
function LoreCard({ lore, ctx }: { lore: Lore; ctx: Ctx }) {
  return (
    <>
      {lore.text && <p>{lore.text}</p>}
      <ul className="plain">
        {lore.spells.map((m, i) => (
          <li key={i}>
            <ItemLink name={m.spell.name} itemKey={m.spell.item} ctx={ctx} />
            {m.signature && <span className="sub"> · signature spell</span>}
            {m.group && <span className="sub"> · {m.group}</span>}
          </li>
        ))}
      </ul>
    </>
  );
}

function RuleCard({ rule }: { rule: SpecialRule }) {
  return (
    <>
      {rule.text && <p>{rule.text}</p>}
      <Field label="Effects (as written)">{rule.effectsAsWritten}</Field>
    </>
  );
}

function RaceCard({ race, ctx }: { race: RaceProfile; ctx: Ctx }) {
  return (
    <>
      {dimensionsOf(gameOf(race.key, ctx.items)).map((d) => (
        <Field key={d.name} label={d.name}>{race.profile[d.name] || (d.blank ? `${d.blank} (blank)` : "")}</Field>
      ))}
      <StatTable stats={statNames(ctx, race.key)} lines={[{ name: race.name, stats: race.stats }]} />
      <Field label="Rules">{race.rules.length > 0 && <Links terms={race.rules} ctx={ctx} />}</Field>
    </>
  );
}

// A slot kind is a mask (owner, 24 Nov: "make clear that it's a mask"): not a model of its own, but
// what every command model in its slot takes on (its name and kit) unless the unit says otherwise.
function SlotKindCard({ slot, ctx }: { slot: SlotKind; ctx: Ctx }) {
  const wearers = ctx.items
    .filter((i): i is Unit => i.kind === "unit")
    .flatMap((u) => u.rows.filter((r) => r.slotCode === slot.code).map((r) => ({ unit: u, name: r.name ?? slot.name })));
  return (
    <>
      <p className="mask-note">
        A mask, not a model of its own: each unit's <b>{slot.code}</b> slot wears it. Its models take this name and kit unless their unit gives them their own
        {wearers.length > 0 ? `, as ${[...new Set(wearers.map((w) => w.name))].slice(0, 4).join(", ")} do.` : "."}
      </p>
      <Field label="Code">{slot.code}</Field>
      <Field label="Carries">{slot.equipment.length > 0 && <Links terms={slot.equipment} ctx={ctx} />}</Field>
      <Field label="Also called">{slot.aliases.join(", ")}</Field>
      {wearers.length > 0 && (
        <div className="field block">
          <span className="label">Worn by</span>
          <span>
            {wearers.map((w, i) => (
              <span key={i}>
                {i > 0 && ", "}
                {w.name} <span className="sub">(</span>
                <ItemLink name={w.unit.name} itemKey={w.unit.key} ctx={ctx} />
                <span className="sub">)</span>
              </span>
            ))}
          </span>
        </div>
      )}
    </>
  );
}

function ArmyListCard({ list, ctx }: { list: ArmyList; ctx: Ctx }) {
  const categories = [...new Set(list.entries.map((e) => e.category))];
  return (
    <>
      {categories.map((c) => (
        <div className="field block" key={c}>
          <span className="label">{c}</span>
          <span>
            {list.entries.filter((e) => e.category === c).map((e, i) => (
              <span key={e.unit}>
                {i > 0 && ", "}
                <ItemLink name={nameOf(e.unit, ctx.items)} itemKey={e.unit} ctx={ctx} />
              </span>
            ))}
          </span>
        </div>
      ))}
      <div className="field block">
        <span className="label">Composition</span>
        <ul className="plain">
          {list.composition.map((k) => {
            const rule = ctx.byKey.get(k) as CompositionRule | undefined;
            return <li key={k}>{rule ? `${rule.name}: ${rule.limits.limits.map(words.limitText).join("; ")}` : k}</li>;
          })}
        </ul>
      </div>
    </>
  );
}

// A patch reads as its changes, each in the sheet's own words, with what it changes linked.
function PatchCard({ patch, ctx }: { patch: Patch; ctx: Ctx }) {
  return (
    <>
      <Field label="Switches off">{patch.switchesOff.join(", ")}</Field>
      <div className="field block">
        <span className="label">Changes, in order</span>
        <ul className="plain">
          {patch.changes.map((c, i) => (
            <li key={i}>
              <ItemLink name={c.target.name} itemKey={c.target.item} ctx={ctx} />
              <span className="sub"> {changeText(c).slice(changeText(c).indexOf(":") + 1)}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function CompositionCard({ rule }: { rule: CompositionRule }) {
  return (
    <>
      <Field label="Category">{rule.category}</Field>
      <Field label="Limit">{rule.limits.limits.map(words.limitText).join("; ")}</Field>
    </>
  );
}

function PackageCard({ pkg, ctx }: { pkg: Package; ctx: Ctx }) {
  return (
    <p>
      <button className="link" onClick={() => ctx.nav.open({ name: "package", key: pkg.key })}>Open the package</button>
    </p>
  );
}

// Moving an item to another book (its home: the folder it downloads into). Its key doesn't change,
// so everything that names it still finds it.
function MoveToBook({ item, data, onMoved }: { item: Item; data: AppData; onMoved: () => void }) {
  const game = item.key.split(".")[0];
  const books = data.items.filter((i): i is Package => i.kind === "package" && i.game === game && !i.stubsFor && i.key !== item.homePackage);
  const move = async (to: string) => {
    if (!to) return;
    const target = books.find((b) => b.key === to)!;
    if (!confirm(`Move ${item.name} to ${target.name}?`)) return;
    await data.moveItem(item.key, to);
    onMoved();
  };
  return (
    <div className="field">
      <span className="label">Lives in</span>
      <select value="" onChange={(e) => move(e.target.value)}>
        <option value="">{nameOf(item.homePackage!, data.items)} — move to another book…</option>
        {books.map((b) => <option key={b.key} value={b.key}>{b.name}</option>)}
      </select>
    </div>
  );
}

// Where an item is printed: its own reference, or for a unit its own line's.
function citation(item: Item): Item["reference"] {
  return item.reference ?? (item.kind === "unit" ? item.rows[0].reference : undefined);
}

// "Forces of Fantasy, p. 64", with the book a link to its bibliography entry when there is one.
function SourceLink({ reference, ctx }: { reference: NonNullable<Item["reference"]>; ctx: Ctx }) {
  const source = ctx.items.find((i): i is Source => i.kind === "source" && i.name === reference.source);
  return (
    <>
      {source ? <ItemLink name={reference.source} itemKey={source.key} ctx={ctx} /> : reference.source}
      {reference.page && `, p. ${reference.page}`}
    </>
  );
}

// A book (or PDF, website) and everything that cites it, by kind.
function SourceCard({ source, ctx }: { source: Source; ctx: Ctx }) {
  const book = bookOf(source, ctx.items);
  const citing = ctx.items.filter((i) => citation(i)?.source === source.name);
  const byKind = new Map<string, Item[]>();
  for (const i of citing) byKind.set(i.kind, [...(byKind.get(i.kind) ?? []), i]);
  return (
    <>
      <Field label="Kind">{kindOf(source, ctx.items)}</Field>
      <Field label="By">{source.by}</Field>
      <Field label="Published">{source.published}</Field>
      <Field label="Version">{book?.version}</Field>
      <Field label="Corrects">
        {book?.corrects?.map((k, i) => (
          <span key={k}>
            {i > 0 && ", "}
            <ItemLink name={nameOf(k, ctx.items)} itemKey={k} ctx={ctx} />
          </span>
        ))}
      </Field>
      <Field label="Link">{source.link && <a href={source.link}>{source.link}</a>}</Field>
      <Field label="Tags">{source.tags?.join(", ")}</Field>
      <h2>Cited by ({citing.length})</h2>
      {[...byKind].map(([kind, list]) => (
        <details key={kind} className="stub-group">
          <summary>
            {kind.replace("-", " ")} <span className="sub">{list.length}</span>
          </summary>
          <ul className="plain">
            {list.map((i) => (
              <li key={i.key}>
                <ItemLink name={i.name} itemKey={i.key} ctx={ctx} />
                {citation(i)?.page && <span className="sub"> p. {citation(i)!.page}</span>}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </>
  );
}

// Everything that names this item.
// Who names this item, split by the package each is entered in; and, apart, what's linked to it
// (counts as it, through a Match Key: Iron Shod Hooves counts as a Hand Weapon) (owner, 23 Nov).
function UsedBy({ item, ctx }: { item: Item; ctx: Ctx }) {
  const names = (other: Item) => other.key !== item.key && JSON.stringify(other).includes(`"item":"${item.key}"`);
  const linksTo = (other: Item) => (other.kind === "equipment" || other.kind === "magic-item") && other.countsAs.some((t) => t.item === item.key);
  const linked = ctx.items.filter(linksTo);
  const named = ctx.items.filter((o) => names(o) && !linksTo(o));
  const byPackage = new Map<string, Item[]>();
  for (const o of named) byPackage.set(o.homePackage ?? "", [...(byPackage.get(o.homePackage ?? "") ?? []), o]);
  const list = (items: Item[]) =>
    items.map((u, i) => (
      <span key={u.key}>
        {i > 0 && ", "}
        <ItemLink name={u.name} itemKey={u.key} ctx={ctx} />
      </span>
    ));
  return (
    <>
      {linked.length > 0 && (
        <div className="field block">
          <span className="label">Linked by (counts as this)</span>
          <span>{list(linked)}</span>
        </div>
      )}
      {named.length > 0 && (
        <div className="field block">
          <span className="label">Named by</span>
          {[...byPackage].map(([pkg, items]) => (
            <details key={pkg} className="named-in">
              <summary>
                {pkg ? nameOf(pkg, ctx.items) : "Not in a package"} <span className="sub">{items.length}</span>
              </summary>
              <span>{list(items)}</span>
            </details>
          ))}
        </div>
      )}
    </>
  );
}

// --- Based on, variants and Split (owner, 20 Dec; src/library/based-on.ts, split.ts) ---------------

// Plain words for the fields a variant sets itself.
const FIELD_WORDS: Record<string, string> = {
  type: "type", stats: "stats", save: "armour value", range: "range", armourPiercing: "AP", rules: "special rules",
  countsAs: "counts as", text: "text", cost: "points", extremelyCommon: "extremely common", repeats: "repeats",
  profileName: "profile", otherProfiles: "other profiles", ruleType: "category", effectsAsWritten: "effects",
  spellType: "type", castingValue: "casting value",
};

// What this item is based on (and what it sets itself), and the items based on it.
function BasedOn({ item, data, ctx, onChanged }: { item: Item; data: AppData; ctx: Ctx; onChanged: () => void }) {
  const basis = basisOf(item);
  const variants = data.items.filter((i) => basisOf(i)?.item === item.key);
  if (!basis && variants.length === 0) return null;
  // Type is always written in a row, so it's always "its own": shown only where it differs.
  const basisItem = ctx.byKey.get(basis?.item ?? "") as Record<string, unknown> | undefined;
  const fields = item as unknown as Record<string, unknown>;
  const own = ("ownFields" in item ? item.ownFields ?? [] : []).filter((f) => !["type", "extremelyCommon"].includes(f) || JSON.stringify(fields[f]) !== JSON.stringify(basisItem?.[f]));
  const independent = async () => {
    if (!confirm(`Make ${item.name} independent? It keeps what it holds now and no longer follows ${basis!.name}.`)) return;
    await data.makeIndependent(item.key);
    onChanged();
  };
  return (
    <>
      {basis && (
        <p>
          Based on {basis.item ? <button className="link" onClick={() => ctx.nav.open({ name: "item", key: basis.item! })}>{basis.name}</button> : <span className="stub">{basis.name}</span>}
          <span className="sub"> · its own: {own.length ? own.map((f) => (FIELD_WORDS[f] ?? f) + (isBlankField(fields[f]) ? ": none" : "")).join(", ") : "nothing yet (the same)"}</span>{" "}
          <button onClick={independent}>Make independent</button>
        </p>
      )}
      {variants.length > 0 && (
        <p>
          Based on this:{" "}
          {variants.map((v, n) => (
            <span key={v.key}>
              {n > 0 && ", "}
              <button className="link" onClick={() => ctx.nav.open({ name: "item", key: v.key })}>{v.name}</button>
              <span className="sub"> ({nameOf(v.homePackage ?? "", data.items)})</span>
            </span>
          ))}
        </p>
      )}
    </>
  );
}

// Each of the item's other names, with Split: made its own item again in a book that uses the name.
function SplitNames({ item, data, onChanged }: { item: Item; data: AppData; onChanged: () => void }) {
  const names = item.status === "stub" ? [] : otherNames(item, data.items);
  if (names.length === 0) return null;
  return (
    <>
      <h2>Also called</h2>
      {names.map((name) => <SplitName key={name} item={item} name={name} data={data} onChanged={onChanged} />)}
    </>
  );
}

function SplitName({ item, name, data, onChanged }: { item: Item; name: string; data: AppData; onChanged: () => void }) {
  const using = booksUsing(name, data.items);
  const books = [...new Set([...using, item.homePackage ?? ""])].filter(Boolean);
  const [book, setBook] = useState(books[0]);
  const [how, setHow] = useState<SplitHow>("based-on");
  const split = async () => {
    const kept = how === "based-on" ? `based on ${item.name}, following it` : `a copy of ${item.name} that no longer follows it`;
    if (!confirm(`Split ${name} off into ${nameOf(book, data.items)}?\n\nIt becomes its own item, ${kept}; ${item.name} is no longer called ${name}.`)) return;
    await data.splitOff(item.key, name, book, how);
    onChanged();
  };
  return (
    <div className="clash">
      <b>{name}</b>
      <span className="sub"> {using.length ? `used in ${using.map((k) => nameOf(k, data.items)).join(", ")}` : "not used by name in any book"}</span>
      <p>
        Split off into{" "}
        <select value={book} onChange={(e) => setBook(e.target.value)}>
          {books.map((k) => <option key={k} value={k}>{nameOf(k, data.items)}</option>)}
        </select>
      </p>
      {(
        [
          ["based-on", `Based on ${item.name}: the same for now, and follows it`],
          ["independent", "Independent: a copy of its own"],
        ] as [SplitHow, string][]
      ).map(([value, label]) => (
        <label key={value} className="choice">
          <input type="radio" name={`split-${name}`} checked={how === value} onChange={() => setHow(value)} />
          <span>{label}</span>
        </label>
      ))}
      <button onClick={split}>Split</button>
    </div>
  );
}

// A field left blank on purpose ("none" in the file).
function isBlankField(value: unknown): boolean {
  if (value === undefined || value === null || value === "" || value === false) return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return Object.keys(value).length === 0;
  return false;
}
