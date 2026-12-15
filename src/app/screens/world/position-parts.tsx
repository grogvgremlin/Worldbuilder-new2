// Positions along a road or a stretch on the cards (owner, 1 Dec):
//   - a sitting link's position in words: as stored ("distance 11 from Kleindorf") and derived ("on
//     Kleindorf – Heideck: 1 in, 11 to Heideck (derived)");
//   - Sit on a road or stretch… on an item's card: the road or stretch, the link kind, the item it's
//     measured from, and the fields its stretches carry, suggested by name so names stay the same;
//   - Position on a link's card: measured from, the suggested fields, and where it is (derived);
//   - Along it with values: each point's place along the road per field, with what sits between;
//   - What sits along a connection, road or stretch without being an item (owner, 7 Dec): a description
//     and, if given, a position (along.ts), added and changed on the card it sits along; a point or a
//     range, and where a range ends (owner, 13 Dec).
// Design: design/world-structure.md §4 (measured positions). Core: src/world/positions.ts.
import { keepPlaceChoices, keepSpansAt, setLinkRange } from "../../../world/spans";
import { useState, type ReactNode } from "react";
import type { AlongEnd, AlongEntry, Item, Link, Thing } from "../../../items/items";
import { changeLink, joinPairs, linkValue, offersFor, setLinkValue } from "../../../world/links";
import { addAlong, endOf, isRange, NEXT, placeAlongAnew, setAlongEnd, alongFeatureValues, setAlongFeatureValue, sitsAlongFeatures, alongOf, changeAlong, isAlongKey, alongName, alongKey, alongHolder, removeAlong, setAlongValue } from "../../../world/along";
import { SwipeRow } from "../../swipe";
import { TextBox } from "./text-box";
import { sittingLinks, canSitOn, fieldsAlong, measuresAlong, measuringPoints, moveToStretch, defaultTowards, placedLink, readsFrom, sitsAsRange, stretchFor, type Measure, type Sitting } from "../../../world/positions";
import { linkKindsIn, thingsIn } from "../../../world/world";
import { placeKindOf, promoteAlong, promotedWhole } from "../../../world/along-promote";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { CardFold } from "./card-fold";
import { ValueBox } from "./text-box";
import { FlagIcon } from "./misfit-list";
import { linkOf, itemName } from "../../../world/lookups";

type Save = (items: Item[]) => Promise<void>;

const num = (n: number) => String(Math.round(n * 1000) / 1000);

function nameIn(items: Item[], key: string | undefined): string {
  if (!key) return "?";
  if (isAlongKey(key)) return alongName(items, key);
  return itemName(items, key, "(not there)");
}

// "distance 11 from Kleindorf towards Heideck", "distance 0.5 of the way …", or "from Kleindorf, no distance".
function storedWords(items: Item[], link: Link, field?: string): string {
  // A range with no anchor at its start (owner, 15 Dec): centred on the middle.
  if (link.measuredFrom === undefined && sitsAsRange(items, link)) return "centred on the middle";
  // Its anchor gone with nothing to re-anchor it by (owner, 15 Dec): flagged until one's chosen.
  const lost = (link as Link & { lost?: string }).lost;
  if (lost) return `⚠ ${lost}: choose what it's measured from`;
  const from = nameIn(items, link.measuredFrom);
  const towards = link.towards ? ` towards ${nameIn(items, link.towards)}` : "";
  const values = (field ? [field] : fieldsAlong(items, link.world, link.to)).map((f) => (linkValue(link, f) ? `${f} ${linkValue(link, f)}${link.fraction ? " of the way" : ""}` : "")).filter(Boolean);
  return values.length ? `${values.join(" · ")} from ${from}${towards}` : `from ${from}${towards}, no distance`;
}

// Towards (owner, 1 Dec): the items on it other than where it's measured from; blank: the default way.
function TowardsField({ items, whole, from, value, defaultEnd, onChange, exclude }: { items: Item[]; whole: string; from: string; value: string; defaultEnd?: string; onChange: (v: string) => void; exclude?: string }) {
  const world = worldOfKey(items, whole);
  const points = measuringPoints(items, world, whole).filter((k) => k !== from && k !== exclude);
  return (
    <div className="field">
      <span className="label">Towards</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{defaultEnd && defaultEnd !== from ? `(blank: towards ${nameIn(items, defaultEnd)})` : "(blank: the way it reads)"}</option>
        {points.map((k) => <option key={k} value={k}>{nameIn(items, k)}</option>)}
      </select>
    </div>
  );
}

// The world a whole (a road's or stretch's item, or a connection) is in.
function worldOfKey(items: Item[], key: string): string {
  const found = items.find((i) => i.key === key);
  return found && "world" in found && typeof found.world === "string" ? found.world : "";
}

// Asks whether a position that falls on one stretch should sit on that stretch rather than the road
// (owner, 1 Dec); moves it if so.
async function offerStretch(items: Item[], world: string, link: Link, save: Save): Promise<void> {
  const s = stretchFor(items, world, link);
  if (!s?.stretch) return;
  const stretch = `${nameIn(items, s.start)} – ${nameIn(items, s.finish)}`;
  const ok = confirm(`${nameIn(items, link.from)} falls on ${stretch}.\n\nOK: put it on that stretch (the stretch becomes a world item; it's then ${s.field} ${num(s.into!)} from ${nameIn(items, s.start)}).\nCancel: keep it on ${nameIn(items, link.to)}.`);
  if (!ok) return;
  const moved = moveToStretch(items, world, link.key);
  if (moved.problem) return alert(moved.problem);
  await save(moved.items);
}

// "on Kleindorf – Heideck: distance 1 in, 11 to Heideck (derived)", or the flag's reason.
function derivedWords(items: Item[], s: Sitting): string {
  if (!s.stretch) return "";
  const stretch = `${nameIn(items, s.start)} – ${nameIn(items, s.finish)}`;
  if (s.into === undefined && s.share !== undefined) return `on ${stretch}: ${num(s.share * 100)}% of the way from ${nameIn(items, s.link.measuredFrom)} (no ${s.field} known)`;
  if (s.left !== undefined && s.left < 1e-9) return `on ${stretch}: at its end, ${s.field} ${num(s.into ?? 0)} from ${nameIn(items, s.start)} (derived)`;
  const left = s.left !== undefined ? `, ${num(s.left)} to ${nameIn(items, s.finish)}` : "";
  return `on ${stretch}: ${s.field} ${num(s.into ?? 0)} in${left} (derived)`;
}

// A sitting link's position: as stored, then derived (or flagged), one line per field that places it.
export function PositionLines({ data, link }: { data: AppData; link: Link }) {
  const placed = placedLink(data.items, link.world, link);
  return (
    <>
      <span className="sub position-line">{storedWords(data.items, link)}</span>
      {placed.map((s) => (s.stretch || s.flag) && (
        <span key={s.field} className="sub position-line">
          {s.flag && <><FlagIcon level={s.flag.level} /> {s.flag.why}</>}
          {!s.flag && derivedWords(data.items, s)}
        </span>
      ))}
    </>
  );
}

// Sit on a road or stretch… (an item's card, editing): the road or stretch, then the link kind, the item
// it's measured from (its Reads from end to start with) and the suggested fields; then Sit on it.
export function SitOnForm({ data, thing, save }: { data: AppData; thing: Thing; save: Save }) {
  const world = thing.world;
  const [whole, setWhole] = useState("");
  const [kind, setKind] = useState("");
  const [from, setFrom] = useState("");
  const [towards, setTowards] = useState("");
  const [fraction, setFraction] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const wholes = thingsIn(data.items, world).filter((t) => t.key !== thing.key && canSitOn(data.items, world, t.key)).sort((a, b) => a.name.localeCompare(b.name));
  if (wholes.length === 0) return null;
  const close = () => (setWhole(""), setKind(""), setFrom(""), setTowards(""), setFraction(false), setValues({}));
  if (!whole) {
    return (
      <select className="tree-select" value="" onChange={(e) => {
        const w = e.target.value;
        if (!w) return;
        setWhole(w);
        setFrom(readsFrom(data.items, world, w) ?? "");
        const first = offersFor(data.items, world, [[thing.key, w]], true).find((o) => o.fits === "yes" && o.canPick);
        setKind(first?.kind.key ?? "");
      }}>
        <option value="">Sit on a road or stretch…</option>
        {wholes.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
      </select>
    );
  }
  const offers = offersFor(data.items, world, [[thing.key, whole]], true).filter((o) => o.fits === "yes" && o.canPick);
  const points = measuringPoints(data.items, world, whole);
  const fields = fieldsAlong(data.items, world, whole);
  const sit = async () => {
    if (!kind) return alert("Pick a link kind (or make one under Kinds → Network types).");
    const result = joinPairs(data.items, world, [[thing.key, whole]], kind);
    if (!result.links.length) return alert(result.problems.join("\n") || "Not connected.");
    let items = changeLink(result.items, result.links[0], { measuredFrom: from || points[0], towards: towards || undefined, fraction: fraction || undefined });
    for (const [f, v] of Object.entries(values)) if (v.trim()) items = setLinkValue(items, result.links[0], f, v);
    await save(items);
    close();
    const made = linkOf(items, result.links[0]);
    if (made) await offerStretch(items, world, made, save);
  };
  return (
    <div className="holds-block">
      <div className="sub field-group">Sit on {nameIn(data.items, whole)}</div>
      <div className="field">
        <span className="label">By</span>
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">(a link kind)</option>
          {offers.map((o) => <option key={o.kind.key} value={o.kind.key}>{o.kind.name}</option>)}
        </select>
      </div>
      <div className="field">
        <span className="label">Measured from</span>
        <select value={from} onChange={(e) => setFrom(e.target.value)}>
          {points.map((k) => <option key={k} value={k}>{nameIn(data.items, k)}</option>)}
        </select>
      </div>
      <TowardsField items={data.items} whole={whole} from={from || points[0]} value={towards} defaultEnd={defaultTowards(data.items, world, whole, from || points[0])} onChange={setTowards} exclude={thing.key} />
      {fields.map((f) => (
        <div key={f} className="field">
          <span className="label">{f}</span>
          <ValueBox value={values[f] ?? ""} placeholder="e.g. 11, 50%, 1/2" onSave={(v) => setValues({ ...values, [f]: v })} />
        </div>
      ))}
      {fields.length > 0 && <label className="choice"><input type="checkbox" checked={fraction} onChange={() => setFraction(!fraction)} /> Fraction of the way (0.5 = half)</label>}
      {fields.length === 0 && <p className="sub">Its stretches carry no fields yet: give it a position later, on the link's card.</p>}
      <div className="buttons">
        <button onClick={sit}>Sit on it</button>
        <button onClick={close}>Cancel</button>
      </div>
    </div>
  );
}

// Position (a link's card), for a link to a road or a stretch's item: what it's measured from (or not a
// position), the fields its stretches carry not yet on this link, and where it is.
export function PositionFold({ data, link, save }: { data: AppData; link: Link; save: Save }) {
  const world = link.world;
  if (!canSitOn(data.items, world, link.to) && link.measuredFrom === undefined) return null;
  const points = measuringPoints(data.items, world, link.to).filter((k) => k !== link.from);
  const missing = fieldsAlong(data.items, world, link.to).filter((f) => !linkValue(link, f));
  return (
    <CardFold card="link" id="position" title="Position">
      <p className="sub">Where {nameIn(data.items, link.from)} sits along {nameIn(data.items, link.to)}: measured from an item on it, by the fields its stretches carry.</p>
      <div className="field">
        <span className="label">Measured from</span>
        <select value={link.measuredFrom ?? ""} onChange={(e) => save(changeLink(data.items, link.key, { measuredFrom: e.target.value || undefined }))}>
          <option value="">(not a position)</option>
          {link.measuredFrom && !points.includes(link.measuredFrom) && <option value={link.measuredFrom}>{nameIn(data.items, link.measuredFrom)} (not on it)</option>}
          {points.map((k) => <option key={k} value={k}>{nameIn(data.items, k)}</option>)}
        </select>
      </div>
      {link.measuredFrom !== undefined && (
        <TowardsField items={data.items} whole={link.to} from={link.measuredFrom} value={link.towards ?? ""} defaultEnd={defaultTowards(data.items, world, link.to, link.measuredFrom)} onChange={(v) => save(changeLink(data.items, link.key, { towards: v || undefined }))} exclude={link.from} />
      )}
      {link.measuredFrom !== undefined && missing.map((f) => (
        <div key={f} className="field">
          <span className="label">{f} <span className="sub">(suggested)</span></span>
          <ValueBox value="" placeholder="e.g. 11, 50%, 1/2" onSave={(v) => save(setLinkValue(data.items, link.key, f, v))} />
        </div>
      ))}
      {link.measuredFrom !== undefined && <label className="choice"><input type="checkbox" checked={!!link.fraction} onChange={() => save(changeLink(data.items, link.key, { fraction: link.fraction ? undefined : true }))} /> Fraction of the way (0.5 = half; 50% and 1/2 always are)</label>}
      {/* The marsh as an item (owner, 13 Dec): an item sitting along can be a range, as an entry can. */}
      {link.measuredFrom !== undefined && <BesideTick on={!!link.beside} set={(on) => save(data.items.map((i) => (i.key === link.key && i.kind === "link" ? (on ? { ...i, beside: true } : (({ beside: _, ...rest }) => rest)(i)) : i)) as Item[])} />}
      {link.measuredFrom !== undefined && <SitsAs range={!!link.range} onChange={(r) => save(setLinkRange(data.items, link.key, r))} />}
      {link.measuredFrom !== undefined && link.range && <WhereItEnds items={data.items} end={link.rangeEnd ?? {}} anchors={points} fields={fieldsAlong(data.items, world, link.to)} setEnd={(end) => save(setLinkRange(data.items, link.key, true, end))} />}
      {link.measuredFrom !== undefined && <p className="link-list"><PositionLines data={data} link={link} /></p>}
      {link.measuredFrom !== undefined && stretchFor(data.items, world, link) && (
        <button className="link" onClick={() => offerStretch(data.items, world, link, save)}>Put it on the stretch it falls on…</button>
      )}
    </CardFold>
  );
}

// Along it (owner, 13 Dec: "tidy up 3", one list): everything along a road, a stretch's item or a connection,
// items and entries alike, in order by position (each point and what sits after it, with each field's
// place along it); the whole's length per field; what sits on it unplaced. An entry (no card) shows its
// description in italics and, editing, is changed or removed here (swipe left); an item opens its card.
export function AlongIt({ data, nav, whole, editing, save }: { data: AppData; nav: Nav; whole: string; editing: boolean; save: Save }) {
  const [open, setOpen] = useState<string | null>(null);
  const world = worldOfKey(data.items, whole);
  const measures = measuresAlong(data.items, world, whole);
  const name = (k: string | undefined) => nameIn(data.items, k);
  const sitters = sittingLinks(data.items, world, whole);
  const row = (place: string, link: Link, words: ReactNode, key = link.key) => {
    if (!isAlongKey(place)) {
      return (
        <div key={key} className="along-sitter">
          <span>· <SitterName data={data} nav={nav} place={place} /></span>
          <span className="sub">{words}{link.range ? endWords(data.items, link.rangeEnd ?? {}) : ""}{link.beside ? " · beside it" : ""}</span>
        </div>
      );
    }
    return <EntryRow key={key} data={data} nav={nav} whole={whole} entryKey={place} words={words} editing={editing} open={open === place} setOpen={(o) => setOpen(o ? place : null)} save={save} />;
  };
  const adding = editing ? <AddAlong data={data} whole={whole} save={save} opened={setOpen} /> : null;
  if (measures.length === 0) {
    if (!sitters.length) return adding ?? <p className="sub">Nothing along it yet.</p>;
    return (
      <div className="holds-block measured-along">
        <div className="sub field-group">Along it, not placed (its stretches carry no fields yet)</div>
        <ul className="along-list">
          {sitters.map((l) => <li key={l.key}>{row(l.from, l, <SitterWords data={data} nav={nav} link={l} />)}</li>)}
        </ul>
        {adding}
      </div>
    );
  }
  const points = [...measures[0].points.keys()];
  const placedBy = new Map<string, Sitting>(); // each sitting link, by the first field that places it
  for (const m of measures) for (const s of m.sitting) if (s.stretch && !placedBy.has(s.link.key)) placedBy.set(s.link.key, s);
  const after = (point: string) => [...placedBy.values()].filter((s) => s.start === point).sort((a, b) => (a.into ?? 0) - (b.into ?? 0));
  const unplaced = measures[0].sitting.filter((s) => !placedBy.has(s.link.key));
  const allSitting = new Map(measures.flatMap((m) => m.sitting).map((s) => [s.link.key, s]));
  const unplacedAll = [...allSitting.values()].filter((s) => !placedBy.has(s.link.key) && !unplaced.includes(s));
  const lengthWords = (m: Measure) => {
    const derived = m.length !== undefined && (m.stated === undefined || [...m.lengths.values()].some((l) => l.derived));
    return `${m.field} ${m.length !== undefined ? num(m.length) : "?"}${m.length !== undefined && derived && m.stated === undefined ? " (derived)" : m.stated !== undefined ? " (stated)" : ""}`;
  };
  return (
    <div className="holds-block measured-along">
      <div className="sub field-group">Along it · {measures.map(lengthWords).join(" · ")}</div>
      <ul className="along-list">
        {points.map((p) => (
          <li key={p}>
            <div className="along-point">
              <button className="link" onClick={() => nav.open({ name: "place", key: p })}>{name(p)}</button>
              <span className="sub">{measures.map((m) => `${m.field} ${m.points.get(p) !== undefined ? num(m.points.get(p)!) : "?"}`).join(" · ")}</span>
            </div>
            {after(p).map((s) => row(s.place, s.link, (
              <>
                <SitterWords data={data} nav={nav} link={s.link} field={s.link.to === whole ? undefined : s.field} />
                {s.left !== undefined && s.left < 1e-9 ? " (at its end)" : ""}
              </>
            )))}
          </li>
        ))}
      </ul>
      {[...unplaced, ...unplacedAll].length > 0 && (
        <>
          <div className="sub field-group">On it, not placed</div>
          <ul className="along-list">
            {[...unplaced, ...unplacedAll].map((s) => <li key={s.link.key}>{row(s.place, s.link, (
              <>
                <SitterWords data={data} nav={nav} link={s.link} />
                {s.flag && <> · <FlagIcon level={s.flag.level} /> {s.flag.why}</>}
              </>
            ))}</li>)}
          </ul>
        </>
      )}
      {adding}
    </div>
  );
}

// For the road's card: what sits on it, even with no fields measured yet.
export function hasSitters(items: Item[], world: string, whole: string): boolean {
  return sittingLinks(items, world, whole).length > 0;
}

// An item sitting along: its card; something along it that isn't an item: its description, in italics.
function SitterName({ data, nav, place }: { data: AppData; nav: Nav; place: string }) {
  if (isAlongKey(place)) return <em>{nameIn(data.items, place)}</em>;
  return <button className="link" onClick={() => nav.open({ name: "place", key: place })}>{nameIn(data.items, place)}</button>;
}

function SitterWords({ data, nav, link, field }: { data: AppData; nav: Nav; link: Link; field?: string }) {
  if (isAlongKey(link.key)) return <span className="sub">{storedWords(data.items, link, field)}</span>;
  return <button className="link sub" onClick={() => nav.open({ name: "link", key: link.key })}>{storedWords(data.items, link, field)}</button>;
}

// An entry along it (owner, 7 Dec: what sits along without being an item): its description and its
// feature's values, where it sits, a range's end; editing, change it (its description and position) or
// remove it (swipe left).
function EntryRow({ data, nav, whole, entryKey, words, editing, open, setOpen, save }: { data: AppData; nav: Nav; whole: string; entryKey: string; words: ReactNode; editing: boolean; open: boolean; setOpen: (open: boolean) => void; save: Save }) {
  const world = worldOfKey(data.items, whole);
  const holder = alongHolder(data.items, whole);
  const entry = alongOf(data.items, whole).find((e) => alongKey(holder, e.id) === entryKey);
  if (!entry) return null;
  const values = alongFeatureValues(data.items, entry).filter((v) => v.value).map((v) => `${v.field} ${v.value}`).join(", ");
  const ends = measuresAlong(data.items, world, whole).flatMap((m) => m.spans).filter((x) => x.key === entryKey && x.flag);
  const row = (
    <div className="along-sitter">
      <span>· <em>{alongName(data.items, entryKey)}</em>{values ? <span className="sub"> · {values}</span> : null}</span>
      <span className="sub">
        {words}
        {spanWords(data.items, entry)}
        {entry.beside ? " · beside it" : ""}
        {ends.map((x) => <span key={`to|${x.field}`} className="position-line"><FlagIcon level={x.flag!.level} /> {x.flag!.why}</span>)}
      </span>
      {editing && <button className="link" onClick={() => setOpen(!open)}>{open ? "Done" : "Change"}</button>}
    </div>
  );
  return (
    <div className="along-entry">
      {editing ? <SwipeRow action="Remove" onAction={() => save(removeAlong(keepSpansAt(data.items, entryKey), entryKey))}>{row}</SwipeRow> : row}
      {editing && open && <AlongEditor data={data} nav={nav} whole={whole} entryKey={entryKey} save={save} />}
    </div>
  );
}

// Add something along it that isn't an item: by its description, or as a feature that sits along; it
// opens to be placed.
function AddAlong({ data, whole, save, opened }: { data: AppData; whole: string; save: Save; opened: (key: string) => void }) {
  const world = worldOfKey(data.items, whole);
  const sitting = sitsAlongFeatures(data.items, world);
  const [added, setAdded] = useState(0); // a fresh, empty box once one is added
  const add = async (entry: { text?: string; feature?: string }) => {
    if (!entry.text && !entry.feature) return;
    const made = addAlong(data.items, whole, entry);
    if (made.problem) return alert(made.problem);
    await save(made.items);
    setAdded((n) => n + 1);
    opened(made.key);
  };
  return (
    <div className="holds-block along-entries">
      <TextBox key={added} className="filter" value="" placeholder="+ Something along it (Fergie's toll house)" onSave={(text) => add({ text })} />
      {sitting.length > 0 && (
        <select className="tree-select" value="" onChange={(e) => add({ feature: e.target.value })}>
          <option value="">+ A feature along it…</option>
          {sitting.map((f) => <option key={f.key} value={f.key}>{f.name}</option>)}
        </select>
      )}
    </div>
  );
}

// One entry's description and position.
function AlongEditor({ data, nav, whole, entryKey, save }: { data: AppData; nav: Nav; whole: string; entryKey: string; save: Save }) {
  const world = worldOfKey(data.items, whole);
  const holder = alongHolder(data.items, whole);
  const entry = alongOf(data.items, whole).find((e) => alongKey(holder, e.id) === entryKey);
  if (!entry) return null;
  const points = measuringPoints(data.items, world, whole).filter((k) => k !== entryKey);
  // A range with nothing at its start sits centred on the middle (owner, 15 Dec): offered as "none".
  const free = isRange(data.items, entry) && !entry.measuredFrom && !(entry.fields ?? []).some((v) => v.value.trim());
  const from = entry.measuredFrom ?? (free ? "" : points[0] ?? "");
  const keeps = keepPlaceChoices(data.items, world, whole, entryKey);
  const fields = fieldsAlong(data.items, world, whole);
  const sitting = sitsAlongFeatures(data.items, world);
  const value = (f: string) => entry.fields?.find((v) => v.field === f && !v.direction)?.value ?? "";
  return (
    <div className="holds-block along-editor">
      {sitting.length > 0 && (
        <div className="field">
          <span className="label">Is</span>
          <select value={entry.feature ?? ""} onChange={(e) => save(changeAlong(data.items, entryKey, { feature: e.target.value || undefined }))}>
            <option value="">(a description only)</option>
            {sitting.map((f) => <option key={f.key} value={f.key}>{f.name}</option>)}
          </select>
        </div>
      )}
      <div className="field">
        <span className="label">{entry.feature ? "Name" : "Description"}</span>
        <TextBox className="field-box" value={entry.text ?? ""} placeholder={entry.feature ? "Its name (Fergie's)" : "What it is (Fergie's toll house)"} onSave={(v) => save(changeAlong(data.items, entryKey, { text: v || undefined }))} />
      </div>
      {alongFeatureValues(data.items, entry).map((v) => (
        <div key={v.field} className="field">
          <span className="label">{v.field}{!v.own && v.value ? <span className="sub"> (preset)</span> : null}</span>
          <ValueBox field={v.field} value={v.value} onSave={(x) => save(setAlongFeatureValue(data.items, entryKey, v.field, x))} />
        </div>
      ))}
      <div className="field">
        <span className="label">Measured from</span>
        <select value={from} onChange={(e) => {
          const v = e.target.value;
          const keep = keeps.find((c) => `keep:${c.from}` === v);
          save(keep ? placeAlongAnew(data.items, entryKey, keep.placed) : changeAlong(data.items, entryKey, { measuredFrom: v || undefined }));
        }}>
          {/* The top options (owner, 15 Dec): what its anchor was measured from, and so on up, each keeping it where it is. */}
          {keeps.length > 0 && (
            <optgroup label="Keeping it where it is">
              {keeps.map((c) => <option key={c.from} value={`keep:${c.from}`}>{nameIn(data.items, c.from)} ({c.placed.fields.map((f) => `${f.field} ${f.value}`).join(", ")})</option>)}
            </optgroup>
          )}
          <optgroup label={keeps.length ? "By hand (its distance as typed)" : "Measured from"}>
            {isRange(data.items, entry) && <option value="">(none: centred on the middle)</option>}
            {points.map((k) => <option key={k} value={k}>{nameIn(data.items, k)}</option>)}
          </optgroup>
        </select>
      </div>
      <TowardsField items={data.items} whole={whole} from={from} value={entry.towards ?? ""} defaultEnd={defaultTowards(data.items, world, whole, from)} onChange={(v) => save(changeAlong(data.items, entryKey, { towards: v || undefined }))} exclude={entryKey} />
      {fields.map((f) => (
        <div key={f} className="field">
          <span className="label">{f}</span>
          <ValueBox value={value(f)} placeholder="blank: no distance; e.g. 11, 50%, 1/2" onSave={(v) => save(setAlongValue(data.items, entryKey, f, v))} />
        </div>
      ))}
      {fields.length > 0 && <label className="choice"><input type="checkbox" checked={!!entry.fraction} onChange={() => save(changeAlong(data.items, entryKey, { fraction: entry.fraction ? undefined : true }))} /> Fraction of the way (0.5 = half; 50% and 1/2 always are)</label>}
      {fields.length === 0 && <p className="sub">No distance: it carries no fields to measure by yet (a distance field on the connector gives one).</p>}
      <BesideTick on={!!entry.beside} set={(on) => save(changeAlong(data.items, entryKey, { beside: on || undefined }))} />
      <RangeFields data={data} whole={whole} entry={entry} entryKey={entryKey} points={points} fields={fields} save={save} />
      <MakeItAnItem data={data} nav={nav} entryKey={entryKey} feature={!!entry.feature} save={save} />
    </div>
  );
}

// A range's end in words: " · runs to The Bell", " · runs from its start, length 10, away from Averheim".
function spanWords(items: Item[], e: AlongEntry): string {
  return isRange(items, e) ? endWords(items, endOf(e, e.measuredFrom)) : "";
}

function endWords(items: Item[], end: AlongEnd): string {
  const from = end.from ? nameIn(items, end.from) : "its start";
  const amount = (end.fields ?? []).filter((f) => !f.direction && f.value.trim()).map((f) => `${f.field} ${f.value}`).join(", ");
  if (!amount) return end.from ? ` · runs to ${from}` : " · a range (where it ends not set)";
  const way = end.towards === NEXT ? "the next point along" : end.towards ? nameIn(items, end.towards) : "";
  return ` · runs to ${amount} from ${from}${way ? `, ${end.away ? "away from" : "towards"} ${way}` : end.away ? ", the other way" : ""}`;
}

// A range (owner, 13 Dec: "we have 2x2 cases - feature/not feature x range/no range"): a description says
// here whether it's one; a feature entry, as its feature says. Its end is placed as a point is: from an
// anchor (blank: its own start), towards or away from another (or the next point along), by a distance or
// a share (blank: at the anchor). It follows its anchors; one taken away, it stays where it was (flagged).
function RangeFields({ data, entry, entryKey, points, fields, save }: { data: AppData; whole: string; entry: AlongEntry; entryKey: string; points: string[]; fields: string[]; save: Save }) {
  const range = isRange(data.items, entry);
  const end = endOf(entry, entry.measuredFrom);
  const choice = entry.feature ? (
    <p className="sub">{range ? "A range" : "At a point"}, as its feature sits along (set on the feature).</p>
  ) : (
    <SitsAs range={range} onChange={(r) => save(changeAlong(data.items, entryKey, { range: r || undefined, to: undefined, toFields: undefined, ...(r ? {} : { end: undefined }) }))} />
  );
  return (
    <>
      {choice}
      {range && <WhereItEnds items={data.items} end={end} anchors={points.filter((k) => k !== entryKey)} fields={fields} setEnd={(next) => save(setAlongEnd(data.items, entryKey, next))} />}
    </>
  );
}

// Beside it, not on it (owner, 13 Dec: "The marshes may be a point of interest that run for 4 miles along the
// road, but the main route goes along a causeway").
function BesideTick({ on, set }: { on: boolean; set: (on: boolean) => void }) {
  return <label className="choice"><input type="checkbox" checked={on} onChange={() => set(!on)} /> Beside it, not on it (placed here, but its features don't act on the way, and it's never a stop)</label>;
}

function SitsAs({ range, onChange }: { range: boolean; onChange: (range: boolean) => void }) {
  return (
    <div className="field">
      <span className="label">Sits as</span>
      <select value={range ? "range" : "point"} onChange={(e) => onChange(e.target.value === "range")}>
        <option value="point">A point</option>
        <option value="range">A range</option>
      </select>
    </div>
  );
}

// Where a range ends, an entry's or an item's.
function WhereItEnds({ items, end, anchors, fields, setEnd: save }: { items: Item[]; end: AlongEnd; anchors: string[]; fields: string[]; setEnd: (end: AlongEnd) => void }) {
  const setEnd = (patch: Partial<AlongEnd>) => save({ ...end, ...patch, kept: undefined });
  const value = (f: string) => end.fields?.find((v) => v.field === f && !v.direction)?.value ?? "";
  const setValue = (f: string, v: string) => {
    const kept = (end.fields ?? []).filter((x) => x.field !== f || x.direction);
    return setEnd({ fields: v.trim() ? [...kept, { field: f, value: v.trim() }] : kept });
  };
  return (
    <>
      <div className="sub field-group">Where it ends</div>
      <div className="field">
        <span className="label">From</span>
        <select value={end.from ?? ""} onChange={(e) => setEnd({ from: e.target.value || undefined })}>
          <option value="">its start</option>
          {anchors.map((k) => <option key={k} value={k}>{nameIn(items, k)}</option>)}
        </select>
      </div>
      <div className="field">
        <span className="label">{end.away ? "Away from" : "Towards"}</span>
        <select value={end.towards ?? ""} onChange={(e) => setEnd({ towards: e.target.value || undefined })}>
          <option value="">(blank: the way it reads)</option>
          <option value={NEXT}>the next point along</option>
          {anchors.filter((k) => k !== end.from).map((k) => <option key={k} value={k}>{nameIn(items, k)}</option>)}
        </select>
      </div>
      <label className="choice"><input type="checkbox" checked={!!end.away} onChange={() => setEnd({ away: end.away ? undefined : true })} /> Away from it (the other way)</label>
      {fields.map((f) => (
        <div key={f} className="field">
          <span className="label">{f}</span>
          <ValueBox value={value(f)} placeholder="blank: at the point it's from; e.g. 10, 50%, 1/2" onSave={(v) => setValue(f, v)} />
        </div>
      ))}
      {fields.length > 0 && <label className="choice"><input type="checkbox" checked={!!end.fraction} onChange={() => setEnd({ fraction: end.fraction ? undefined : true })} /> Fraction of the way</label>}
      <p className="sub">It follows what it's measured from; if that's taken away, it stays where it last was (flagged). Something added along it later doesn't move it. What it is acts only on the part it covers.</p>
    </>
  );
}

// Make it an item (owner, 7 Dec: "nominated as an item … a stub for the first and 'place' for the
// second"): by a connection type, sitting at the same position; then its card opens.
function MakeItAnItem({ data, nav, entryKey, feature, save }: { data: AppData; nav: Nav; entryKey: string; feature: boolean; save: Save }) {
  const world = worldOfKey(data.items, promotedWhole(data.items, entryKey).holder);
  const kinds = linkKindsIn(data.items, world).filter((k) => k.hierarchy === "none");
  const usual = kinds.find((k) => k.name.trim().toLowerCase() === "sits on") ?? kinds[0];
  const [kind, setKind] = useState(usual?.key ?? "");
  const as = feature && placeKindOf(data.items, world) ? "a Place, with this feature and its values" : "a stub (no item template yet)";
  const make = async () => {
    const done = promoteAlong(data.items, world, entryKey, kind);
    if (done.problem) return alert(done.problem);
    await save(done.items);
    if (done.thing) nav.open({ name: "place", key: done.thing });
  };
  return (
    <div className="holds-block">
      <div className="sub field-group">Make it an item</div>
      <p className="sub">It becomes {as}, sitting here at the same position.</p>
      <div className="field">
        <span className="label">Sits on by</span>
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          {kinds.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
        </select>
      </div>
      <div className="buttons"><button disabled={!kind} onClick={make}>Make it an item</button></div>
    </div>
  );
}
