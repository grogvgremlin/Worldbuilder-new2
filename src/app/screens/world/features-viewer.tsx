// World → an item's card (and a kind's): its features, read and changed (F1b, the viewer).
// Design: build log "5 Dec 2026: World — features design" (the viewer: By package / By type, every
// box folds, the side tab follows the same switch; differences ◆ with Revert; switch off; detach; a
// clash asks) and the mock-up rebuild/mockups/features-viewer-mockup.html. The reading and every
// change are in src/world/features.ts; this file only draws them.
// Read: what's on, with values and ◆ where the item differs. Edit (owner, 6 Dec: "nothing changes on
// a card unless Edit is pressed"): add from the picker, switch off and on, own values, Revert,
// detach, remove.
// On a kind's card (a kind is a template) the same viewer: what it brings reaches its items and its
// flavours, and so do a switch-off and its own values (owner, 6 Dec), ◆ with Revert as on an item.
// Not here yet: the Connectors view (F4), "keep both" on a clash.
import { knownFields } from "../../../world/field-lists";
import { useState, type ReactElement } from "react";
import type { Feature, Item, Link, Thing, ThingKind } from "../../../items/items";
import { linkTitle } from "../../../world/links";
import { byHand, fieldToFeature, instanceToFeature, instanceToPreset, matchingPreset, removeInstanceField, setInstanceField, usePreset } from "../../../world/feature-instance";
import { FieldPopup } from "./field-popup";
import { addStubFeature, othersWithStub, removeStubFeature, stubFeatureToFeature, stubFeatureToItem, stubFeaturesOf } from "../../../world/stub-features";
import type { Nav } from "../../App";
import { activateFeature, appliesTo, detachFeature, addCopy, setFeatureAlias, setFeatureName, featureMisfits, featuresOf, joinsHere, nameCopy, revertFeature, setFeatureOn, setFeatureValue, type Clash, type FeatureRead } from "../../../world/features";
import { featuresIn } from "../../../world/world";
import type { AppData } from "../../app-data";
import { CardFold, type Card } from "./card-fold";
import { useRemembered } from "./remembered";
import { TextBox, ValueBox } from "./text-box";

type Holder = Thing | ThingKind | Link; // a connector too (F4)
// A holder's name as a heading: a connector has none of its own, so its ends.
const holderName = (items: Item[], h: Holder) => (h.kind === "link" ? linkTitle(items, h) : h.name);
type View = "package" | "type" | "connectors"; // Connectors (F5): an item's only

export function FeaturesSection({ data, nav, holder, editing, save, card }: { data: AppData; nav?: Nav; holder: Holder; editing: boolean; save: (items: Item[]) => void; card: Card }) {
  const [kept, setView] = useRemembered<View>("features-view", "package");
  const view: View = kept === "connectors" && holder.kind !== "thing" ? "package" : kept;
  const [picking, setPicking] = useState(false);
  const reads = featuresOf(data.items, holder.key);
  const stubs = holder.kind === "thing" ? stubFeaturesOf(data.items, holder.key) : [];
  if (!editing && reads.length === 0 && stubs.length === 0) return null;
  const tools: Tools = { data, nav, holder, editing, save, view };
  return (
    <CardFold card={card} id="features" title={`Features${reads.length ? ` (${reads.filter((r) => !r.off).length})` : ""}`}>
      <div className="features-head">
        <ViewSwitch view={view} setView={setView} connectors={holder.kind === "thing"} />
        {editing && <button onClick={() => setPicking(true)}>+ Add a feature…</button>}
      </div>
      {reads.length === 0 && stubs.length === 0 && <p className="sub">None yet: add a feature, preset or package.</p>}
      {/* What it may not take, on here all the same (F2): a warn rule, or a strict one set after. */}
      {featureMisfits(data.items, holder.key).map((m) => <p key={`${m.feature}|${m.why}`} className="sub feature-misfit">{m.strict ? "⛔" : "⚠"} {m.why}</p>)}
      {view === "package" ? <ByPackage reads={reads} tools={tools} /> : view === "type" ? <ByType reads={reads} depth={0} tools={tools} /> : <ByConnector reads={reads} tools={tools} />}
      {stubs.length > 0 && <StubFeatures data={data} nav={nav} holder={holder} stubs={stubs} editing={editing} save={save} />}
      {picking && <FeaturePicker data={data} holder={holder} view={view} setView={setView} save={save} onClose={() => setPicking(false)} />}
    </CardFold>
  );
}

// Stub features (owner, 7 Dec): names only, on an item. Editing: Make it a feature (asking whether
// other items' stubs of that name go too; a new feature's card opens for its fields), Make it an item
// (that one only; its card opens), or Remove.
function StubFeatures({ data, nav, holder, stubs, editing, save }: { data: AppData; nav?: Nav; holder: Holder; stubs: string[]; editing: boolean; save: (items: Item[]) => void }) {
  const promote = async (name: string) => {
    const done = stubFeatureToItem(data.items, holder.world, holder.key, name);
    if (done.problem) return alert(done.problem);
    await save(done.items);
    if (done.thing && nav) nav.open({ name: "place", key: done.thing });
  };
  const toFeature = async (name: string) => {
    const others = othersWithStub(data.items, holder.world, holder.key, name);
    const also = others.length > 0 && confirm(`${others.length} other item${others.length === 1 ? " has" : "s have"} ${name} as a stub (${others.map((t) => t.name).join(", ")}). Make ${others.length === 1 ? "that" : "those"} the feature too?`);
    const done = stubFeatureToFeature(data.items, holder.world, holder.key, name, also ? others.map((t) => t.key) : []);
    if (!done.feature) return alert(done.problems.join("\n"));
    await save(done.items);
    if (done.problems.length) alert(done.problems.join("\n"));
    if (done.made && nav) nav.open({ name: "feature", key: done.feature, edit: true });
  };
  return (
    <div className="feature-box">
      <div className="feature-box-head sub">Stub features (names only)</div>
      {stubs.map((name) => (
        <div key={name} className="feature-row">
          <div className="feature-name">
            <b>{name}</b> <span className="sub">· a stub</span>
            {editing && (
              <span className="feature-actions">
                <button className="link" onClick={() => toFeature(name)}>Make it a feature</button>
                <button className="link" onClick={() => promote(name)}>Make it an item</button>
                <button className="link" onClick={() => save(removeStubFeature(data.items, holder.key, name))}>Remove</button>
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

type Tools = { data: AppData; nav?: Nav; holder: Holder; editing: boolean; save: (items: Item[]) => void; view: View };

function ViewSwitch({ view, setView, connectors }: { view: View; setView: (v: View) => void; connectors?: boolean }) {
  return (
    <nav className="segments small">
      <button className={view === "package" ? "on" : ""} onClick={() => setView("package")}>By package</button>
      <button className={view === "type" ? "on" : ""} onClick={() => setView("type")}>By type</button>
      {connectors && <button className={view === "connectors" ? "on" : ""} onClick={() => setView("connectors")}>Connectors</button>}
    </nav>
  );
}

const itemOf = (items: Item[], key: string) => items.find((i) => i.key === key);
const isFeature = (i: Item | undefined): i is Feature => i?.kind === "feature";

// --- By package: each activation its own box; features and presets added on their own together ----

function ByPackage({ reads, tools }: { reads: FeatureRead[]; tools: Tools }) {
  const tops = [...new Set(reads.map((r) => sectionOf(tools.data.items, r)))];
  return (
    <>
      {tops.map((top) => {
        const here = reads.filter((r) => sectionOf(tools.data.items, r) === top);
        return <Section key={top} top={top} reads={here} tools={tools} />;
      })}
    </>
  );
}

// The box a feature sits in: the kind it comes from (a template), the package activated here, or
// "by hand" (a feature or preset activated on its own).
function sectionOf(items: Item[], r: FeatureRead): string {
  const top = itemOf(items, r.route[0]);
  return isFeature(top) && top.form !== "package" ? "by hand" : r.route[0];
}

function Section({ top, reads, tools }: { top: string; reads: FeatureRead[]; tools: Tools }) {
  const { data, holder, editing, save } = tools;
  const item = itemOf(data.items, top);
  const fromKind = item?.kind === "thing-kind";
  const own = isFeature(item); // a package activated here
  // A connector's (F4): rolled across to the item standing for it, or the feature it joins here at.
  const fromLink = item?.kind === "link" ? (item.asThing === holder.key ? `From its connector (${linkTitle(data.items, item)})` : `Where ${linkTitle(data.items, item)} joins`) : undefined;
  const title = top === "by hand" ? (holder.kind === "link" ? "Chosen here" : "Added by hand") : fromLink ?? (fromKind ? `From ${item!.name} (${holder.kind === "thing" ? "its item template" : "the template it's a flavour of"})` : `📦 ${item?.name ?? "?"}`);
  return (
    <details className="fold feature-box" open>
      <summary>
        <span className="title">{title}</span>
        {own && <span className="sub"> package · linked</span>}
        {own && editing && (
          <span className="feature-actions" onClick={(e) => e.preventDefault()}>
            <button className="link" onClick={() => save(detachFeature(data.items, holder.key, top))}>Detach</button>
            <button className="link" onClick={() => save(setFeatureOn(data.items, holder.key, top, false))}>Remove</button>
          </span>
        )}
      </summary>
      {reads.map((r) => <FeatureRow key={r.id} r={r} tools={tools} />)}
    </details>
  );
}

// --- Connectors (F5): each feature it's joined at, with the connectors joining there ----------------

function ByConnector({ reads, tools }: { reads: FeatureRead[]; tools: Tools }) {
  const joins = joinsHere(tools.data.items, tools.holder.key);
  if (joins.length === 0) return <p className="sub">No connector joins it at a feature: a network type's card says where its connectors join items.</p>;
  return (
    <>
      {joins.map((j) => {
        const r = reads.find((x) => x.feature.key === j.feature);
        const name = r?.feature.name ?? itemOf(tools.data.items, j.feature)?.name ?? "?";
        return (
          <details key={j.feature} className="fold feature-box" open>
            <summary><span className="title">⚓ {name}</span><span className="sub"> · {j.links.length} connector{j.links.length === 1 ? "" : "s"}</span></summary>
            {r && (tools.editing || r.values.some((v) => v.value)) && <FeatureRow r={r} tools={tools} />}
            <ul className="plain joins-list">
              {j.links.map((k) => {
                const l = itemOf(tools.data.items, k);
                return <li key={k} className="sub">{l?.kind === "link" ? linkTitle(tools.data.items, l) : k}</li>;
              })}
            </ul>
          </details>
        );
      })}
    </>
  );
}

// --- By type: group › sub-group, folding --------------------------------------------------------

function ByType({ reads, depth, tools }: { reads: FeatureRead[]; depth: number; tools: Tools }) {
  const loose = reads.filter((r) => !r.groups[depth]);
  const groups = [...new Map(reads.filter((r) => r.groups[depth]).map((r) => [r.groups[depth].key, r.groups[depth]])).values()];
  return (
    <>
      {groups.map((g) => (
        <details key={g.key} className="fold feature-box" open>
          <summary><span className="title">{g.name}</span></summary>
          <ByType reads={reads.filter((r) => r.groups[depth]?.key === g.key)} depth={depth + 1} tools={tools} />
        </details>
      ))}
      {loose.length > 0 && depth === 0 && groups.length > 0 ? (
        <details className="fold feature-box" open>
          <summary><span className="title">No type</span></summary>
          {loose.map((r) => <FeatureRow key={r.id} r={r} tools={tools} />)}
        </details>
      ) : (
        loose.map((r) => <FeatureRow key={r.id} r={r} tools={tools} />)
      )}
    </>
  );
}

// --- One feature: its name (and the preset it came by), its values, its buttons ------------------

function FeatureRow({ r, tools }: { r: FeatureRead; tools: Tools }) {
  const { data, nav, holder, editing, save, view } = tools;
  const top = r.route[0];
  const topItem = itemOf(data.items, top);
  const byHand = isFeature(topItem) && topItem.form !== "package"; // a feature or preset activated here on its own
  const own = r.values.some((v) => v.own);
  // By type, where it comes from goes after its name, as the box says it By package.
  // By package, a kind's box names the package a feature came by on that kind.
  const viaKind = topItem?.kind === "thing-kind" ? itemOf(data.items, r.route[1]) : undefined;
  const viaPackage = isFeature(viaKind) && viaKind.form === "package" ? `📦 ${viaKind.name}` : undefined;
  const from = view === "type" ? (byHand ? "by hand" : topItem?.name) : viaPackage;
  const set = (field: string, value: string) => save(setFeatureValue(data.items, holder.key, r.feature.key, field, value, r.copy));
  const isCopy = r.id !== r.feature.key; // a second one (owner, 6 Dec): named here, its own values
  const [changing, setChanging] = useState<string | null>(null); // a field added here, open in the pop-up
  const changingRead = changing === null ? undefined : r.values.find((v) => v.field === changing);
  const ownName = r.preset ? r.preset.name : r.feature.name;
  const aliases = r.feature.otherNames ?? [];
  const calledAs = r.as ?? ownName;
  return (
    <div className={r.off ? "feature-row off" : "feature-row"}>
      <div className="feature-name">
        {/* Its name here first, then what it's called here (owner, 8 Dec: "jelly wharf · Jetty not
            port · jelly wharf"); in Edit, which of the feature's names it goes by. */}
        {!editing && r.name ? <><b>{r.name}</b> · {calledAs}</> : !editing || !aliases.length || isCopy || holder.kind === "thing-kind" ? <b>{calledAs}</b> : (
          <select className="alias-pick" value={calledAs} aria-label="Goes by" onChange={(e) => save(setFeatureAlias(data.items, holder.key, r.feature.key, e.target.value === ownName ? "" : e.target.value))}>
            {[ownName, ...aliases].map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        )}
        {r.copy && <b> · {r.copy}</b>}
        {/* Its own name here (owner, 7 Dec): any one, not only a second. */}
        {!isCopy && holder.kind !== "thing-kind" && editing && (
          <TextBox className="field-box copy-name" value={r.name ?? ""} placeholder={`its name here (optional: Fergie's)`} onSave={(v) => save(setFeatureName(data.items, holder.key, r.feature.key, v))} />
        )}
        {r.needsName && (editing ? (
          <TextBox className="field-box copy-name" value="" placeholder={`name this ${r.feature.name.toLowerCase()} (South gate)`} onSave={(v) => v.trim() && save(nameCopy(data.items, holder.key, r, v))} />
        ) : <span className="sub warn"> · a second one: needs a name</span>)}
        {r.preset && <span className="sub"> ({r.as ?? r.feature.name} preset)</span>}
        {from && <span className="sub"> · {from}</span>}
        {r.off && <span className="sub"> · <span className="diff-mark">◆</span> switched off</span>}
        {r.backOn && <span className="sub"> · <span className="diff-mark">◆</span> on here, off on {itemOf(data.items, r.backOn)?.name ?? "its template"}</span>}
        {editing && (
          <span className="feature-actions">
            {isCopy ? (
              r.copy && <button className="link" onClick={() => save(setFeatureOn(data.items, holder.key, r.id, r.off))}>{r.off ? "Switch on" : byHand ? "Remove" : "Switch off"}</button>
            ) : byHand ? (
              <>
                {r.preset && <button className="link" onClick={() => save(detachFeature(data.items, holder.key, top))}>Detach</button>}
                <button className="link" onClick={() => save(setFeatureOn(data.items, holder.key, top, false))}>{r.backOn ? "Revert" : "Remove"}</button>
              </>
            ) : (
              <button className="link" onClick={() => save(setFeatureOn(data.items, holder.key, r.feature.key, r.off))}>{r.off ? "Switch on" : "Switch off"}</button>
            )}
            {own && <button className="link" onClick={() => save(revertFeature(data.items, holder.key, r.feature.key, undefined, r.copy))}>Revert all</button>}
            {/* Straight to the feature's (or preset's) own card, in Edit (owner, 8 Dec). */}
            {nav && <button className="link" onClick={() => nav.open({ name: "feature", key: r.preset?.key ?? r.feature.key, edit: true })}>Edit {r.preset ? "preset" : "feature"}</button>}
          </span>
        )}
      </div>
      {!r.off && r.values.map((v) => {
        if (!editing && !v.value) return null;
        const field = r.feature.fields?.find((f) => f.name === v.field) ?? v.def;
        return (
          <div className={v.extra && editing ? "field extra" : "field"} key={v.field}>
            <span className="label">{v.own && !v.extra && <span className="diff-mark" title={`Differs: it follows "${v.inherited || "blank"}"`}>◆ </span>}{v.field}{v.extra && <span className="sub"> (here only)</span>}</span>
            {editing ? <ValueBox field={v.field} value={v.value} choices={field?.choices} placeholder={field?.about ?? "—"} onSave={(x) => set(v.field, x)} /> : <span>{v.value || "—"}</span>}
            {editing && v.own && !v.extra && <button className="link" onClick={() => save(revertFeature(data.items, holder.key, r.feature.key, v.field, r.copy))}>Revert</button>}
            {editing && v.extra && (
              <span className="value-actions">
                <button className="link" onClick={() => setChanging(v.field)}>Change field…</button>
                <button className="link" onClick={() => confirm(`Add ${v.field} to ${r.feature.name}, for everything it's on?`) && save(fieldToFeature(data.items, holder.key, r, v.field))}>Add to {r.feature.name}</button>
                <button className="link" onClick={() => save(removeInstanceField(data.items, holder.key, r, v.field))}>Remove</button>
              </span>
            )}
          </div>
        );
      })}
      {editing && !r.off && <InstanceTools r={r} tools={tools} />}
      {changingRead && (
        <FieldPopup title={`${changingRead.field}, on this ${r.name ?? r.as ?? r.feature.name} only`} start={changingRead.def ?? { name: changingRead.field }} value={changingRead.value} asks={{ value: true }} onClose={() => setChanging(null)}
          onRemove={() => save(removeInstanceField(data.items, holder.key, r, changingRead.field))}
          onSave={async (f, value) => {
            const done = setInstanceField(data.items, holder.key, r, f, value, changingRead.field);
            if (done.problem) return done.problem;
            await save(done.items);
          }} />
      )}
    </div>
  );
}

// On one item's feature, in Edit (owner, 8 Dec): a field for this one only, and promoting this one to a
// feature of its own or its values to a preset ("Choose from the 3": the third, a field added here to
// the feature, is on the field's row).
function InstanceTools({ r, tools }: { r: FeatureRead; tools: Tools }) {
  const { data, nav, holder, save } = tools;
  const [adding, setAdding] = useState(false);
  // Values the same as a preset's (owner, 8 Dec): offered when it was added by hand, so it can become it.
  const match = byHand(data.items, holder.key, r) ? matchingPreset(data.items, r) : undefined;
  const toFeature = async () => {
    const name = prompt(`A new feature from this ${r.feature.name}, with its fields and the ones added here: its name`, r.name ?? r.copy ?? "");
    if (!name?.trim()) return;
    const done = instanceToFeature(data.items, holder.key, r, name);
    if (done.problem) return alert(done.problem);
    await save(done.items);
    if (done.feature && nav) nav.open({ name: "feature", key: done.feature, edit: true });
  };
  const toPreset = () => {
    const name = prompt(`A new preset of ${r.feature.name} with these values: its name`);
    if (!name?.trim()) return;
    const done = instanceToPreset(data.items, holder.key, r, name);
    if (done.problem) return alert(done.problem);
    save(done.items);
  };
  return (
    <div className="instance-tools">
      <div className="feature-actions">
        {holder.kind !== "thing-kind" && <button className="link" onClick={() => setAdding(true)}>+ A field here only…</button>}
        {match && <button className="link" onClick={() => save(usePreset(data.items, holder.key, r, match.key))}>Same as preset {match.name}: use it</button>}
        <button className="link" onClick={toFeature}>Make it a feature…</button>
        <button className="link" onClick={toPreset}>Make a preset…</button>
      </div>
      {adding && (
        <FieldPopup title={`A field on this ${r.name ?? r.as ?? r.feature.name} only`} known={knownFields(data.items, r.feature.world)} asks={{ value: true }} onClose={() => setAdding(false)} onSave={async (f, value) => {
          const done = setInstanceField(data.items, holder.key, r, f, value);
          if (done.problem) return done.problem;
          await save(done.items);
        }} />
      )}
    </div>
  );
}

// --- The picker (the mock-up's side tab, now a side panel): packages, and features by group with presets folded ----

function FeaturePicker({ data, holder, view, setView, save, onClose }: { data: AppData; holder: Holder; view: View; setView: (v: View) => void; save: (items: Item[]) => void; onClose: () => void }) {
  const [find, setFind] = useState("");
  const [clash, setClash] = useState<{ key: string; clashes: Clash[]; as?: string } | null>(null);
  const all = featuresIn(data.items, holder.world).filter((f) => appliesTo(data.items, f, holder.kind === "link" ? "connectors" : "items"));
  const matches = (f: Feature) => !find.trim() || [f.name, ...(f.otherNames ?? [])].some((n) => n.toLowerCase().includes(find.trim().toLowerCase()));
  const nameOf = (key: string) => itemOf(data.items, key)?.name ?? "?";
  const [names, setNames] = useState<Record<string, string>>({});
  // `as`: added by one of its other names (owner, 8 Dec: "the aliases to pick from when it's attached").
  const add = (key: string, choice?: "there" | "new" | "both", as?: string) => {
    const out = activateFeature(data.items, holder.key, key, choice, names);
    if (out.clashes.length && !choice) return setClash({ key, clashes: out.clashes, as });
    setClash(null);
    const f = itemOf(data.items, key);
    const base = isFeature(f) && f.form === "preset" && f.of ? f.of : key;
    save(as ? setFeatureAlias(out.items, holder.key, base, as) : out.items);
  };
  const on = (key: string) => (holder.features ?? []).includes(key);
  // One more of a feature already on (owner, 6 Dec: two gatehouses), named as it's added.
  const another = (key: string) => {
    const name = prompt(`Another ${nameOf(key)} on ${holderName(data.items, holder)}: its name (South gate)`);
    if (name?.trim()) save(addCopy(data.items, holder.key, key, name));
  };
  // What it may take (F2): one refused shows why instead of Add; one only warned about says so.
  const button = (key: string) => {
    const f = itemOf(data.items, key);
    const single = isFeature(f) && f.form === "feature";
    // On already, by hand or by a package: one more of it, named.
    if (single && featuresOf(data.items, holder.key).some((r) => r.feature.key === key && !r.off)) return <button onClick={() => another(key)}>+ Another</button>;
    if (on(key)) return <button disabled>On</button>;
    const misfits = featureMisfits(data.items, holder.key, key);
    const strict = misfits.filter((m) => m.strict);
    if (strict.length) return <span className="not-taken" title={strict.map((m) => m.why).join("; ")}>Not taken<span className="sub">{strict[0].why}</span></span>;
    if (misfits.length) return <button title={misfits.map((m) => m.why).join("; ")} onClick={() => add(key)}>⚠ Add</button>;
    return <button onClick={() => add(key)}>Add</button>;
  };
  const packages = all.filter((f) => f.form === "package" && matches(f));
  const groups = all.filter((f) => f.form === "group");
  const packageList = packages.length > 0 && (
    <details className="fold" open={view === "package"}>
      <summary className="sub field-group">Packages</summary>
      <ul className="list picker-rows">
        {packages.map((p) => (
          <li key={p.key}>
            <span><span className="title">📦 {p.name}</span><span className="sub">{(p.has ?? []).map(nameOf).join(" + ") || "nothing in it yet"}</span></span>
            {button(p.key)}
          </li>
        ))}
      </ul>
    </details>
  );
  const featureRows = (list: Feature[]) => (
    <ul className="list picker-rows">
      {list.map((f) => {
        const presets = all.filter((p) => p.form === "preset" && p.of === f.key && (matches(p) || matches(f)));
        return (
          <li key={f.key} className="picker-feature">
            <div className="picker-line">
              <span><span className="title">• {f.name}</span><span className="sub">{[(f.otherNames ?? []).length ? `also ${f.otherNames!.join(", ")}` : "", (f.fields ?? []).map((x) => x.name).join(", ") || "no fields"].filter(Boolean).join(" · ")}</span></span>
              {button(f.key)}
            </div>
            {!on(f.key) && !featuresOf(data.items, holder.key).some((x) => x.feature.key === f.key && !x.off) && (f.otherNames ?? []).length > 0 && (
              <div className="picker-aliases">{f.otherNames!.map((a) => <button key={a} className="link" onClick={() => add(f.key, undefined, a)}>Add as {a}</button>)}</div>
            )}
            {presets.length > 0 && (
              <details className="fold">
                <summary className="sub">{presets.length} preset{presets.length === 1 ? "" : "s"}</summary>
                <ul className="list picker-rows">
                  {presets.map((p) => (
                    <li key={p.key}>
                      <span><span className="title">◇ {p.name}</span><span className="sub">{(p.values ?? []).map((v) => `${v.field} ${v.value}`).join(", ")}</span></span>
                      {button(p.key)}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
  const shows = (f: Feature) => matches(f) || all.some((p) => p.form === "preset" && p.of === f.key && matches(p));
  const groupBox = (g: Feature | undefined, depth: number): ReactElement | null => {
    const inside = all.filter((f) => f.form === "feature" && (g ? f.in === g.key : !f.in || !groups.some((x) => x.key === f.in)) && shows(f));
    const subs = g ? groups.filter((x) => x.in === g.key) : groups.filter((x) => !x.in || !groups.some((y) => y.key === x.in));
    const drawn = subs.map((s) => groupBox(s, depth + 1)).filter(Boolean);
    if (inside.length === 0 && drawn.length === 0) return null;
    if (!g) return <div key="top">{drawn}{inside.length > 0 && <>{groups.length > 0 && <div className="sub field-group">No type</div>}{featureRows(inside)}</>}</div>;
    return (
      <details key={g.key} className="fold" open style={{ marginLeft: depth > 1 ? 12 : 0 }}>
        <summary className={depth === 1 ? "sub field-group" : ""}>{g.name}</summary>
        {drawn}
        {featureRows(inside)}
      </details>
    );
  };

  return (
    // A side panel (owner, 6 Dec: "let's try side panel"): the card stays in view beside it, so what's
    // added shows as it's added. On a phone it covers the screen from the side.
    <aside className="side-panel feature-picker" aria-label={`Add to ${holderName(data.items, holder)}`}>
      <div>
        <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
        <h3>Add to {holderName(data.items, holder)}</h3>
        {clash ? (
          <div className="clash">
            <p>
              <b>{nameOf(clash.key)}</b> brings {clash.clashes.map((c) => nameOf(c.feature)).join(", ")}, already on from {[...new Set(clash.clashes.map((c) => nameOf(c.there)))].join(", ")}. Which to keep?
            </p>
            <div className="buttons">
              <button onClick={() => add(clash.key, "there", clash.as)}>Keep the one there</button>
              <button onClick={() => add(clash.key, "new", clash.as)}>Take the new one</button>
              <button className="link" onClick={() => setClash(null)}>Cancel</button>
            </div>
            <p className="sub">The one not kept is switched off here, as a difference. Or keep both: name the new one.</p>
            {clash.clashes.map((c) => (
              <div className="field" key={c.feature}>
                <span className="label">New {nameOf(c.feature)}</span>
                <input className="field-box" placeholder="its name (North gate)" value={names[c.feature] ?? ""} onChange={(e) => setNames({ ...names, [c.feature]: e.target.value })} />
              </div>
            ))}
            <div className="buttons"><button disabled={clash.clashes.some((c) => !names[c.feature]?.trim())} onClick={() => add(clash.key, "both", clash.as)}>Keep both</button></div>
          </div>
        ) : (
          <>
            <ViewSwitch view={view === "connectors" ? "type" : view} setView={setView} />
            <input className="filter" placeholder="Find a feature or package" value={find} onChange={(e) => setFind(e.target.value)} />
            {holder.kind === "thing" && find.trim() && (
              <button className="link" onClick={() => {
                const done = addStubFeature(data.items, holder.key, find.trim());
                if (done.problem) return alert(done.problem);
                save(done.items);
                onClose();
              }}>+ “{find.trim()}” as a stub (a name only)</button>
            )}
            {all.length === 0 && <p className="sub">No features in this world yet: make them in Kinds → Items → Features.</p>}
            {view === "package" && packageList}
            {groupBox(undefined, 0)}
            {view !== "package" && packageList}
          </>
        )}
      </div>
    </aside>
  );
}
