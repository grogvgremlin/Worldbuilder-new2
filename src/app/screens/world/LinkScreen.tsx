// A link's own card (owner, 26–27 Nov): its two ends, its link kind, what it carries, its dates as
// written, a note, and how it's drawn (its own colour and line, or its link kind's). Changing an end
// or the kind goes through the same check as joining; a link that no longer fits says so.
// Design: design/world-structure.md §3 (direction, carries), §7 (start and end readable on any
// dated link). Core: src/world/links.ts.
import { knownFields } from "../../../world/field-lists";
import { useState } from "react";
import type { Item, Link, Thing } from "../../../items/items";
import { changeEnd, fieldsOfLink, linkValue, removeLinkField, setLinkValue, type LinkDirection, changeLink, changeLinkKind, copyLink, linkKindOf, linkKindStyle, linkStyle, removeLink, swapEnds } from "../../../world/links";
import { isStrict, misfit, linkKindLine, linkKindsOf } from "../../../world/kinds";
import { thingKindsIn, thingsIn } from "../../../world/world";
import { usualJoin } from "../../../world/features";
import { addPartOf, asThingKinds, canBePartOf, holderKindsFor, linkTitle, makeLinkAThing, partOfMisfit, removePartOf, splitLink, unlinkThing } from "../../../world/links";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { TextBox, ValueBox } from "./text-box";
import { FieldPopup, type FieldShape } from "./field-popup";
import { setOwnField } from "../../../world/own-fields";
import { SwipeRow } from "../../swipe";
import { whenMade } from "./pending";
import { CardFold, useCardFolds } from "./card-fold";
import { Locked, NavLink, useCardEdit } from "./card-edit";
import { changeLinkField, linkFieldOwner } from "../../../world/kinds";
import { FeaturesSection } from "./features-viewer";
import { AlongEntries, PositionFold } from "./position-parts";
import { alongOf } from "../../../world/along";

export function LinkScreen({ data, nav, linkKey }: { data: AppData; nav: Nav; linkKey: string }) {
  const [, setChanged] = useState(0);
  const folds = useCardFolds("link"); // Fold all / Open all: every section, folded to start
  const { editing, bar } = useCardEdit(data, false);
  const link = data.items.find((i): i is Link => i.kind === "link" && i.key === linkKey);
  if (!link) return <p className="hint">This link isn't in the world any more.</p>;
  const world = link.world;
  const kind = linkKindOf(data.items, link.linkKind);
  const save = async (items: Item[]) => (await data.setItems(items), setChanged((n) => n + 1));
  const attempt = (result: { items: Item[]; problem?: string }) => (result.problem ? alert(result.problem) : save(result.items));
  const things = thingsIn(data.items, world).sort((a, b) => a.name.localeCompare(b.name));
  const name = (key: string) => things.find((t) => t.key === key)?.name ?? key;
  const why = misfit(data.items, world, link.linkKind, "from", link.from) ?? misfit(data.items, world, link.linkKind, "to", link.to);
  const style = linkStyle(data.items, world, link);
  const kindStyle = kind ? linkKindStyle(data.items, world, kind) : style;

  return (
    <article className="card link-card" key={folds.epoch}>
      {bar}
      <h1 className="link-heading">
        <button className="link" onClick={() => nav.open({ name: "place", key: link.from })}>{name(link.from)}</button>{" "}
        <span className="link-word">{kind?.name ?? link.linkKind}</span>{" "}
        <button className="link" onClick={() => nav.open({ name: "place", key: link.to })}>{name(link.to)}</button>
      </h1>
      {kind?.reverseName && kind.direction === "one-way" && <p className="sub">Read from {name(link.to)}: {kind.reverseName} {name(link.from)}.</p>}
      {folds.controls}
      {why && (
        <p className="sub warn">
          ⚠ {why} · <button className="link" onClick={() => nav.open({ name: "link-kind", key: link.linkKind })}>Change what it takes</button>
        </p>
      )}

      <CardFold card="link" id="ends" title="Ends" locked={!editing}>
      <div className="field">
        <span className="label">{kind?.direction === "both ways" ? "One end" : "From"}</span>
        <select value={link.from} onChange={(e) => attempt(changeEnd(data.items, world, link.key, "from", e.target.value))}>
          {things.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
        </select>
      </div>
      <div className="field">
        <span className="label">{kind?.direction === "both ways" ? "The other" : "To"}</span>
        <select value={link.to} onChange={(e) => attempt(changeEnd(data.items, world, link.key, "to", e.target.value))}>
          {things.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
        </select>
      </div>
      {kind?.direction === "one-way" && <button onClick={() => attempt(swapEnds(data.items, world, link.key))}>⇄ Swap ends</button>}
      <JoinsAtRows data={data} link={link} name={name} save={save} />

      </CardFold>
      <CardFold card="link" id="kind" title="Link kind" locked={!editing}>
      <div className="field">
        <span className="label">Kind</span>
        <select value={link.linkKind} onChange={(e) => attempt(changeLinkKind(data.items, world, link.key, e.target.value))}>
          {linkKindsOf(data.items, world).map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
        </select>
      </div>
      <p className="sub"><NavLink onClick={() => nav.open({ name: "link-kind", key: link.linkKind })}>Open "{kind?.name ?? link.linkKind}"</NavLink>: what it takes, what it carries, how its links are drawn.</p>

      </CardFold>
      <FeaturesSection data={data} nav={nav} holder={link} editing={editing} save={save} card="link" />
      {/* What sits along a connection without being an item (owner, 7 Dec). A road's stretch keeps its
          own; the road's card shows them all in order. */}
      {kind?.hierarchy === "none" && (
        <CardFold card="link" id="along" title={`Sits along it${alongOf(data.items, link.key).length ? ` · ${alongOf(data.items, link.key).length}` : ""}`}>
          <AlongEntries data={data} nav={nav} whole={link.key} editing={editing} save={save} />
        </CardFold>
      )}
      <Locked editing={editing}>
        <Carries data={data} nav={nav} link={link} name={name} save={save} editing={editing} />
        <PositionFold data={data} link={link} save={save} />
      </Locked>

      <AsAThing data={data} nav={nav} link={link} things={things} save={save} editing={editing} />

      <CardFold card="link" id="when" title="When" locked={!editing}>
      <p className="sub">As written, until calendars come.</p>
      <div className="field">
        <span className="label">Start</span>
        <TextBox className="field-box" value={link.start ?? ""} placeholder="e.g. 2502, or the Great Plague" onSave={(v) => save(changeLink(data.items, link.key, { start: v }))} />
      </div>
      <div className="field">
        <span className="label">End</span>
        <TextBox className="field-box" value={link.end ?? ""} placeholder="blank: still so" onSave={(v) => save(changeLink(data.items, link.key, { end: v }))} />
      </div>

      </CardFold>
      <CardFold card="link" id="note" title="Note" locked={!editing}>
      <TextBox multiline className="description-box" value={link.note ?? ""} placeholder="Why, who says so, what came of it" onSave={(v) => save(changeLink(data.items, link.key, { note: v }))} />

      </CardFold>
      <CardFold card="link" id="drawn" title="How it's drawn" locked={!editing}>
      <label className="colour-row">
        <span className="sub">Colour</span>
        <input type="color" value={style.colour} onChange={(e) => save(changeLink(data.items, link.key, { colour: e.target.value }))} />
        {link.colour && <button className="link" onClick={() => save(changeLink(data.items, link.key, { colour: undefined }))}>Use the link kind's</button>}
      </label>
      <div className="field">
        <span className="label">Line</span>
        <select value={link.line ?? ""} onChange={(e) => save(changeLink(data.items, link.key, { line: (e.target.value || undefined) as Link["line"] }))}>
          <option value="">The link kind's ({kindStyle.line})</option>
          <option value="solid">Solid</option>
          <option value="dashed">Dashed</option>
          <option value="dotted">Dotted</option>
        </select>
      </div>
      <div className="field">
        <span className="label">Ends</span>
        <select value={link.ends ?? ""} onChange={(e) => save(changeLink(data.items, link.key, { ends: (e.target.value || undefined) as Link["ends"] }))}>
          <option value="">The link kind's ({kindStyle.ends === "edge" ? "anywhere on the edge" : "middle of a side"})</option>
          <option value="edge">Anywhere on a box's edge</option>
          <option value="side">The middle of a side</option>
        </select>
      </div>
      <div className="field">
        <span className="label">Shape</span>
        <select value={link.curve ?? ""} onChange={(e) => save(changeLink(data.items, link.key, { curve: (e.target.value || undefined) as Link["curve"] }))}>
          <option value="">The link kind's ({kindStyle.curve})</option>
          <option value="curved">Curved</option>
          <option value="straight">Straight</option>
        </select>
      </div>

      </CardFold>
      <div className="buttons">
        {kind?.hierarchy === "none" && <button onClick={async () => {
          const copy = copyLink(data.items, link.key);
          if (copy.problem) return alert(copy.problem);
          await data.setItems(copy.items);
          nav.back();
          nav.open({ name: "link", key: copy.key! });
        }}>Copy this connector</button>}
        {editing && <button className="danger" onClick={async () => {
          if (!confirm(`Remove this link: ${name(link.from)} ${kind?.name ?? ""} ${name(link.to)}?`)) return;
          await data.setItems(removeLink(data.items, link.key));
          nav.back();
        }}>Remove this connector</button>}
      </div>
    </article>
  );
}

// What it carries: its link kind's fields, then any of its own. A field kept each way has a value for
// each direction, named by its ends ("Nuln → Wurtbad"). Swipe one of its own fields left to remove it.
// A field its network type offers is changed there, for every connector of the type (owner, 12 Dec: "fields
// in connectors … need to be able to be editable in edit").
function Carries({ data, nav, link, name, save, editing }: { data: AppData; nav: Nav; link: Link; name: (key: string) => string; save: (items: Item[]) => Promise<void>; editing: boolean }) {
  const [typeField, setTypeField] = useState<string | null>(null);
  // A field of its own, made or changed in the one field pop-up (owner, 8 Dec): "new", or its name. Its
  // definition is kept on the link, so it stays before it has a value.
  const [open, setOpen] = useState<string | null>(null);
  const fields = fieldsOfLink(data.items, link);
  const ways: { direction: LinkDirection; label: string }[] = [
    { direction: "from to", label: `${name(link.from)} → ${name(link.to)}` },
    { direction: "to from", label: `${name(link.to)} → ${name(link.from)}` },
  ];
  const saveOwn = async (f: FieldShape, value: string | undefined, was?: string): Promise<string | void> => {
    const done = setOwnField(data.items, link.key, { ...f }, was, fields.map((x) => x.name));
    if (done.problem) return done.problem;
    await save(value ? setLinkValue(done.items, link.key, f.name, value) : done.items);
  };
  const opened = open && open !== "new" ? fields.find((f) => f.name === open && !f.offered) : undefined;
  const box = (field: string, direction?: LinkDirection) => (
    <ValueBox field={field} value={linkValue(link, field, direction)} choices={fields.find((f) => f.name === field)?.choices} placeholder="e.g. 40 miles, +2" onSave={(v) => save(setLinkValue(data.items, link.key, field, v, direction))} />
  );
  return (
    <CardFold card="link" id="carries" title="What it carries">
      {fields.length === 0 && <p className="sub">Its link kind offers no fields: add them there (what its links carry), or give this link one of its own below.</p>}
      {fields.map((f) => {
        const rows = f.byDirection ? (
          ways.map((w) => (
            <div key={w.direction} className="field">
              <span className="label">{f.name} <span className="sub">{w.label}</span></span>
              {box(f.name, w.direction)}
            </div>
          ))
        ) : (
          <div className="field">
            <span className="label">{f.name}</span>
            {box(f.name)}
          </div>
        );
        const owner = f.offered ? linkFieldOwner(data.items, link.linkKind, f.name) : undefined;
        return f.offered ? (
          <div key={f.name}>{rows}{editing && owner && <div className="value-actions"><button className="link" onClick={() => setTypeField(f.name)}>Change {f.name} (on {owner.name})…</button> <NavLink onClick={() => nav.open({ name: "link-kind", key: owner.key })}>Open {owner.name}</NavLink></div>}</div>
        ) : (
          <SwipeRow key={f.name} action="Remove" onAction={() => save(removeLinkField(data.items, link.key, f.name))}>
            <div>{rows}<div className="value-actions"><button className="link" onClick={() => setOpen(f.name)}>Change {f.name}…</button></div></div>
          </SwipeRow>
        );
      })}
      <div className="buttons"><button onClick={() => setOpen("new")}>+ A field just for this connector…</button></div>
      {open === "new" && <FieldPopup title="A field just for this connector" known={knownFields(data.items, link.world)} asks={{ value: true, eachWay: true }} onClose={() => setOpen(null)} onSave={(f, value) => saveOwn(f, value)} />}
      {typeField && (() => {
        const owner = linkFieldOwner(data.items, link.linkKind, typeField);
        const def = owner?.fields?.find((x) => x.name === typeField);
        if (!owner || !def) return null;
        return (
          <FieldPopup title={`${typeField}, on ${owner.name}: every connector of it`} start={def} asks={{ names: false, eachWay: true, measures: true }} onClose={() => setTypeField(null)}
            taken={(owner.fields ?? []).map((x) => x.name).filter((n) => n !== typeField)}
            onSave={async (next) => { await save(changeLinkField(data.items, owner.key, typeField, { ...def, ...next })); setTypeField(null); }} />
        );
      })()}
      {opened && (
        <FieldPopup title={`${opened.name}, on this connector only`} start={{ ...(opened.def ?? { name: opened.name }), byDirection: opened.byDirection }} value={opened.byDirection ? undefined : linkValue(link, opened.name)} asks={{ value: true, eachWay: true }} onClose={() => setOpen(null)}
          onSave={(f, value) => saveOwn(f, value, opened.name)} onRemove={() => save(removeLinkField(data.items, link.key, opened.name))} />
      )}
    </CardFold>
  );
}

// Part of (owner, 27 Nov): the world item this link is part of (a link container: a road, a river, a
// border, a trade route …), chosen or made here. And the link as a world item of its own, once it needs a name, an entry or
// links of its own (design §3: "a link that needs links of its own becomes a thing").
function AsAThing({ data, nav, link, things, save, editing }: { data: AppData; nav: Nav; link: Link; things: Thing[]; save: (items: Item[]) => Promise<void>; editing: boolean }) {
  const world = link.world;
  const kinds = thingKindsIn(data.items, world);
  // A new one starts as the first kind a link container kind holding this link takes (its settings).
  const holders = holderKindsFor(data.items, world, link.linkKind);
  const [kind, setKind] = useState(holders[0] ?? kinds[0]?.key ?? "");
  const [asKind, setAsKind] = useState(asThingKinds(data.items, link.key)[0] ?? kinds[0]?.key ?? ""); // the kind of item this link becomes
  const stood = things.find((t) => t.key === link.asThing);
  const inside = (link.partOf ?? []).map((k) => things.find((t) => t.key === k)).filter((t): t is Thing => !!t);
  const fit = (key: string) => canBePartOf(data.items, world, link.key, key);
  const choices = things.filter((t) => t.key !== link.asThing && !link.partOf?.includes(t.key) && fit(t.key) !== "no");
  const add = async (items: Item[], key: string) => {
    const result = addPartOf(items, link.key, key);
    if (result.problem) return alert(result.problem);
    await save(result.items);
  };
  // A new one, made through its card (owner, 28 Nov), with this connector in it.
  const makeWhole = () => {
    if (!kind) return; // every item has a kind (owner, 28 Nov)
    nav.open({ name: "new-item", world, kind, title: "A new link container, with this connector in it", token: whenMade((items, key) => addPartOf(items, link.key, key).items) });
  };
  const noKinds = linkKindsOf(data.items, world, "links").length === 0;
  return (
    <>
      <CardFold card="link" id="part-of" title="Part of">
      <p className="sub">Link containers this link is in, along with other links (a road, a river, a border): items with their own name, entry and links. It can be in several.</p>
      {noKinds && <p className="sub warn">No link container kinds yet: add one under Kinds → Containers (a link container), saying which items hold which links.</p>}
      <ul className="list">
        {inside.map((t) => {
          const wrong = partOfMisfit(data.items, world, link.key, t.key);
          const row = (
            <button onClick={() => nav.open({ name: "place", key: t.key })}>
              <span className="title">{t.name}{wrong ? " ⚠" : ""}</span>
              <span className="sub">{wrong ?? "its links, in order"}</span>
            </button>
          );
          // Taken out by a swipe, once Edit is pressed.
          return <li key={t.key}>{editing ? <SwipeRow action="Take out" onAction={() => save(removePartOf(data.items, link.key, t.key))}>{row}</SwipeRow> : row}</li>;
        })}
      </ul>
      {!noKinds && editing && (
        <>
          <select className="tree-select" value="" onChange={(e) => e.target.value && add(data.items, e.target.value)}>
            <option value="">Put it in…</option>
            {choices.map((t) => <option key={t.key} value={t.key}>{t.name}{fit(t.key) === "warn" ? " ⚠" : ""}</option>)}
          </select>
          <div className="inline-add">
            <span className="sub">Or a new one, a</span>
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              {(holders.length ? kinds.filter((k) => holders.includes(k.key)) : kinds).map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
            </select>
            <button onClick={makeWhole}>+ New…</button>
          </div>
        </>
      )}

      </CardFold>

      <Locked editing={editing}><SplitAt data={data} nav={nav} link={link} things={things} save={save} /></Locked>

      <CardFold card="link" id="as-thing" title="As a world item" locked={!editing}>
      {stood ? (
        <p className="sub">
          <NavLink onClick={() => nav.open({ name: "place", key: stood.key })}>{stood.name}</NavLink> stands for this link: its name, entry and links of its own. ·{" "}
          <button className="link" onClick={() => save(unlinkThing(data.items, link.key))}>Let go</button>
        </p>
      ) : (
        <>
          <p className="sub">When this link needs a name, an entry or links of its own (a bridge, a treaty, a stretch ruled by someone), make it a world item, from an item template.</p>
          <div className="inline-add">
            <select value={asKind} onChange={(e) => setAsKind(e.target.value)}>
              {kinds.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
            </select>
            <button disabled={!asKind} onClick={async () => {
              const starts = asThingKinds(data.items, link.key); // all the road's kinds, unless another was picked
              const result = makeLinkAThing(data.items, world, link.key, starts[0] === asKind ? starts : [asKind]);
              if (result.problem) return alert(result.problem);
              await save(result.items);
              nav.open({ name: "place", key: result.thing! });
            }}>Make this link a world item</button>
          </div>
        </>
      )}
      </CardFold>
    </>
  );
}

// Split this link at an item (owner, 27 Nov: "splitting an existing link into two pieces and inserting
// an item"): A–B becomes A–X and X–B, both with what this link is part of, its fields and dates (correct each
// half's distance after). An existing item, or a new one made here.
function SplitAt({ data, nav, link, things, save }: { data: AppData; nav: Nav; link: Link; things: Thing[]; save: (items: Item[]) => Promise<void> }) {
  const world = link.world;
  const kinds = thingKindsIn(data.items, world);
  const ends = [link.from, link.to];
  const endKinds = things.find((t) => t.key === link.from)?.kinds ?? [];
  const [kind, setKind] = useState(endKinds[0] ?? kinds[0]?.key ?? "");
  const [done, setDone] = useState<string | null>(null); // the second half, once split
  const strict = isStrict(data.items, link.linkKind);
  const fits = (key: string) => !misfit(data.items, world, link.linkKind, "from", key) && !misfit(data.items, world, link.linkKind, "to", key);
  const split = async (items: Item[], at: string) => {
    const result = splitLink(items, world, link.key, at);
    if (result.problem) return alert(result.problem);
    await save(result.items);
    setDone(result.second!);
  };
  // Split at a new item, made through its card (owner, 28 Nov).
  const splitNew = () => {
    if (!kind) return; // every item has a kind (owner, 28 Nov)
    nav.open({ name: "new-item", world, kind, title: "A new item, this connector split at it", token: whenMade((items, key) => splitLink(items, world, link.key, key).items) });
  };
  const second = done ? data.items.find((i): i is Link => i.kind === "link" && i.key === done) : undefined;
  return (
    <CardFold card="link" id="split" title="Split">
      {second ? (
        <p className="sub">
          Split in two: this link now ends at {things.find((t) => t.key === link.to)?.name}, and{" "}
          <NavLink onClick={() => nav.open({ name: "link", key: second.key })}>{linkTitle(data.items, second)}</NavLink> carries on. Both kept this link's fields: check each half's (a distance).
        </p>
      ) : (
        <p className="sub">Put an item partway along (an inn, a crossroads, a ford): this link becomes two, through it.</p>
      )}
      <select className="tree-select" value="" onChange={(e) => e.target.value && split(data.items, e.target.value)}>
        <option value="">Split at an item…</option>
        {things.filter((t) => !ends.includes(t.key) && (!strict || fits(t.key))).map((t) => <option key={t.key} value={t.key}>{t.name}{fits(t.key) ? "" : " ⚠"}</option>)}
      </select>
      <div className="inline-add">
        <span className="sub">Or at a new item, a</span>
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          {kinds.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
        </select>
        <button onClick={splitNew}>+ New…</button>
      </div>
    </CardFold>
  );
}

// Where it joins each end (F4; build log 5 Dec: "a slot of the features it may join at, with a default,
// which can be none"): its network type offers them; chosen here, the feature is on that end's item.
function JoinsAtRows({ data, link, name, save }: { data: AppData; link: Link; name: (key: string) => string; save: (items: Item[]) => Promise<void> }) {
  const offer = linkKindLine(data.items, link.linkKind).find((k) => k.joinsAt)?.joinsAt;
  if (!offer || offer.features.length === 0) return null;
  const usual = usualJoin(offer);
  const nameOf = (key: string) => data.items.find((i) => i.key === key)?.name ?? "?";
  const set = (end: "from" | "to", value: string) => {
    const field = end === "from" ? "fromAt" : "toAt";
    save(data.items.map((i) => {
      if (i.key !== link.key || i.kind !== "link") return i;
      const next = { ...i } as Link;
      if (value === "default") delete next[field];
      else next[field] = value;
      return next;
    }));
  };
  return (
    <>
      {(["from", "to"] as const).map((end) => {
        const chosen = end === "from" ? link.fromAt : link.toAt;
        return (
          <div className="field" key={end}>
            <span className="label">Joins {name(link[end])} at</span>
            <select value={chosen === undefined ? "default" : chosen} onChange={(e) => set(end, e.target.value)}>
              <option value="default">{usual ? `${nameOf(usual)} (the usual)` : "nothing (the usual)"}</option>
              {offer.features.filter((f) => f !== usual).map((f) => <option key={f} value={f}>{nameOf(f)}</option>)}
              {usual && <option value="">nothing</option>}
            </select>
          </div>
        );
      })}
    </>
  );
}
