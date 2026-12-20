// World → Kinds → Features: the list in the Features tabs, and one feature's card (a group, a
// feature, a preset or a package), made and edited in the app (owner, 5 Dec: "where they're made:
// Kinds"). Design: build log "5 Dec 2026: World — features design"; stored shape and core:
// src/world/features.ts ("6 Dec 2026: World — F1a, the stored shape").
// A feature's card: its group and fields, its presets; a preset's card: its values; a package's
// card: what it has. Each lists where it's on, and the items that differ from it, to relink.
import { ModelsFold } from "./named-models";
import { featureDuringModels } from "../../../world/feature-models";
import { variableOf } from "../../../world/journey-models";
import { namedModels } from "../../../world/traveller-models";
import { fieldPackagesIn, knownFields } from "../../../world/field-lists";
import { ChildCards } from "./child-cards";
import { useState } from "react";
import type { Feature, Item, Model } from "../../../items/items";
import { MultiPick } from "./multi-pick";
import { featuresIn } from "../../../world/world";
import { appliesTo, differencesFrom, featureTypes, featuresOf, relinkTo, setFeatureTypes, removeFeature, withAppliesTo } from "../../../world/features";
import { featureAsRead, featureFieldsOffered, featureFlavours, featureLine, makeFeatureItsOwn, setFeatureFlavourOf } from "../../../world/feature-flavours";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { FieldRows } from "./field-popup";
import { TextBox, ValueBox, asList } from "./text-box";
import { CardFold } from "./card-fold";
import { SwipeRow } from "../../swipe";
import { Locked, NavLink, OpenParent, useCardEdit, useDraftCard } from "./card-edit";
import { itemName, modelOf } from "../../../world/lookups";
import { carriedNamesIn } from "../../../world/carried";
import { counted } from "../../words";
import { FormulaBox } from "./formula-box";
import { conditionNamesToHand } from "../../../world/model-lines";
import { formulaWords } from "../../../world/formula";
import { openWhenOf } from "../../../world/blocks";

const FORM_WORDS: Record<Feature["form"], string> = { group: "type of feature", feature: "feature", preset: "preset", package: "package" };

// --- The list (Kinds → Features): one list for items and connectors (owner, 7 Dec) ---------------------

// Two tabs (owner, 6 Dec: "I didn't see packages anywhere"): features with their types, and packages.
export function FeatureList({ data, nav, world, show = "features" }: { data: AppData; nav: Nav; world: string; show?: "features" | "packages" }) {
  const all = featuresIn(data.items, world);
  const groups = all.filter((f) => f.form === "group");
  const add = (form: Feature["form"]) => nav.open({ name: "new-feature", world, form });
  const remove = useRemoveFeature(data);
  // A flavour sits under its parent (owner, 10 Dec), not on its own.
  const isFlavour = (f: Feature) => !!f.flavourOf && all.some((p) => p.key === f.flavourOf);
  const top = (form: Feature["form"]) => all.filter((f) => f.form === form && !isFlavour(f) && !featureTypes(f).some((t) => groups.some((g) => g.key === t)));
  if (show === "packages")
    return (
      <>
        <p className="sub">A package is what comes together (a fortified town: stone walls, a gatehouse): put it on a template or an item and its features arrive, linked. A feature can be in several packages, and twice in one (two gatehouses: the second is named on the item).</p>
        <ul className="list kind-rows">
          {all.filter((f) => f.form === "package").map((p) => (
            <li key={p.key}>
              <SwipeRow action="Remove" onAction={() => remove(p)}>
                <button onClick={() => nav.open({ name: "feature", key: p.key })}>
                  <span className="title">{p.name}</span>
                  <span className="sub">{[(p.has ?? []).map((k) => all.find((f) => f.key === k)?.name ?? "?").join(", ") || "nothing in it yet", whereItGoes(data.items, p)].join(" · ")}</span>
                </button>
              </SwipeRow>
            </li>
          ))}
        </ul>
        <div className="buttons"><button onClick={() => add("package")}>+ New package</button></div>
        {all.filter((f) => f.form === "package").length === 0 && <p className="sub">None yet.</p>}
      </>
    );
  return (
    <>
      <p className="sub">What an item or a connector has (walls, a jetty; paved, navigable), with fields to fill in, sorted by type (defences, faith). Each says where it can go: on items, on connectors, or both, and whether it can sit along a connector. A preset is a feature with values filled in; packages (their own tab) put several on at once. They're activated, not copied: a change here reaches everything they're on.</p>
      {groups.filter((g) => !g.in || !groups.some((x) => x.key === g.in)).map((g) => <GroupRows key={g.key} data={data} nav={nav} all={all} group={g} depth={0} />)}
      {top("feature").length > 0 && groups.length > 0 && <div className="sub field-group">No type</div>}
      <ul className="list kind-rows">{top("feature").map((f) => <FeatureRow key={f.key} data={data} nav={nav} all={all} feature={f} depth={0} />)}</ul>
      {all.length === 0 && <p className="sub">None yet.</p>}
      <div className="buttons">
        <button onClick={() => add("feature")}>+ New feature</button>
        <button onClick={() => add("group")}>+ New type</button>
      </div>
    </>
  );
}

// Where a feature can go, for its row: "on items", "on items and connectors", "sits along".
function whereItGoes(items: Item[], f: Feature): string {
  const on = (["items", "connectors"] as const).filter((w) => appliesTo(items, f, w));
  const words = [on.length ? `on ${on.join(" and ")}` : "", f.sitsOn ? (f.sitsAs === "range" ? "sits along, a range" : "sits along") : ""].filter(Boolean);
  return words.join(", ") || "nowhere yet";
}

function GroupRows({ data, nav, all, group, depth }: { data: AppData; nav: Nav; all: Feature[]; group: Feature; depth: number }) {
  const inside = all.filter((f) => featureTypes(f).includes(group.key) && !(f.flavourOf && all.some((p) => p.key === f.flavourOf)));
  return (
    <details className="fold feature-group" open style={{ marginLeft: depth * 16 }}>
      <summary>
        {group.name} <button className="link" onClick={(e) => (e.preventDefault(), nav.open({ name: "feature", key: group.key }))}>⚙</button>
      </summary>
      {inside.filter((f) => f.form === "group").map((g) => <GroupRows key={g.key} data={data} nav={nav} all={all} group={g} depth={depth + 1} />)}
      <ul className="list kind-rows">{inside.filter((f) => f.form === "feature").map((f) => <FeatureRow key={f.key} data={data} nav={nav} all={all} feature={f} depth={0} />)}</ul>
    </details>
  );
}

// Swipe left to remove (owner, 6 Dec: as kinds are), or Remove on its card: asks first, saying what goes
// with it. True when it's gone.
function useRemoveFeature(data: AppData) {
  return async (f: Feature): Promise<boolean> => {
    const presets = featuresIn(data.items, f.world).filter((p) => p.of === f.key).length;
    if (!confirm(`Remove ${f.name}?${presets ? ` Its ${counted(presets, "preset")} go too.` : ""} Items keep their own values, as fields of their own.`)) return false;
    await data.setItems(removeFeature(data.items, f.key));
    return true;
  };
}

// A feature, its presets folding under it (owner, 5 Dec: "presets sit under their feature, folded").
function FeatureRow({ data, nav, all, feature, depth }: { data: AppData; nav: Nav; all: Feature[]; feature: Feature; depth: number }) {
  const [open, setOpen] = useState(false);
  const remove = useRemoveFeature(data);
  const presets = all.filter((p) => p.form === "preset" && p.of === feature.key);
  const read = featureAsRead(data.items, feature);
  const flavours = all.filter((f) => f.flavourOf === feature.key && featureLine(data.items, f.key).length > 1);
  return (
    <li>
      <div className="ordered-row" style={{ paddingLeft: depth * 18 }}>
        {presets.length > 0 ? <button className="twisty" aria-label={open ? "Fold" : "Unfold"} onClick={() => setOpen(!open)}>{open ? "▾" : "▸"}</button> : <span className="twisty-space" />}
        <SwipeRow action="Remove" onAction={() => remove(feature)}>
          <button onClick={() => nav.open({ name: "feature", key: feature.key })}>
            <span className="title">{depth > 0 && feature.flavourOf ? "↳ " : ""}{feature.name}</span>
            <span className="sub">{[presets.length ? counted(presets.length, "preset") : "", (read.fields ?? []).map((f) => f.name).join(", ") || "no fields yet", whereItGoes(data.items, read)].filter(Boolean).join(" · ")}</span>
          </button>
        </SwipeRow>
      </div>
      {flavours.length > 0 && <ul className="list kind-rows">{flavours.map((f) => <FeatureRow key={f.key} data={data} nav={nav} all={all} feature={f} depth={depth + 1} />)}</ul>}
      {open && (
        <ul className="list kind-rows">
          {presets.map((p) => (
            <li key={p.key} className="ordered-row" style={{ paddingLeft: (depth + 1) * 18 }}>
              <span className="twisty-space" />
              <SwipeRow action="Remove" onAction={() => remove(p)}>
                <button onClick={() => nav.open({ name: "feature", key: p.key })}>
                  <span className="title">↳ {p.name}</span>
                  <span className="sub">{(p.values ?? []).map((v) => `${v.field} ${v.value}`).join(", ") || "no values yet"}</span>
                </button>
              </SwipeRow>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

// --- One feature's card --------------------------------------------------------------------------

// A new one is its own card from the start, saved once it has a name (as kinds are: owner, 28 Nov).
export function FeatureScreen({ data, nav, featureKey, draft, token, startEditing }: { data: AppData; nav: Nav; featureKey?: string; draft?: Feature; token?: string; startEditing?: boolean }) {
  const { item: feature, isDraft, change, save } = useDraftCard<Feature>(data, nav, featureKey, draft, { token });
  const { editing, bar } = useCardEdit(data, isDraft, startEditing, featureKey, () => nav.back());
  const removeIt = useRemoveFeature(data);
  if (!feature) return <p className="hint">This feature isn't in the world any more.</p>;
  // One sort of feature (owner, 7 Dec): types, rules and presets from all of them, whatever they're on.
  const all = featuresIn(data.items, feature.world);
  const nameOf = (key: string) => itemName(data.items, key, "?");
  const below = (g: string): string[] => all.filter((f) => f.form === "group" && f.in === g).flatMap((f) => [f.key, ...below(f.key)]);
  const groupChoices = all.filter((f) => f.form === "group" && f.key !== feature.key && !below(feature.key).includes(f.key));
  const ofStored = feature.form === "preset" ? all.find((f) => f.key === feature.of) : undefined;
  const of = ofStored && featureAsRead(data.items, ofStored); // a preset of a flavour fills in its parent's fields too
  const fields = feature.fields ?? [];
  // Flavours (owner, 10 Dec: "Gate house a subclass of wall"): as the item templates' (KindScreens).
  const parent = feature.flavourOf ? all.find((f) => f.key === feature.flavourOf) : undefined;
  const parentRead = parent && featureAsRead(data.items, parent);
  const flavourChoices = all.filter((f) => f.form === "feature" && f.key !== feature.key && !featureLine(data.items, f.key).some((x) => x.key === feature.key));
  const flavours = feature.form === "feature" && !isDraft ? featureFlavours(data.items, feature.key) : [];
  const inherited = !isDraft && parent ? featureFieldsOffered(data.items, feature.key).filter((o) => o.inherited) : [];
  const setParent = async (to: string) => {
    if (isDraft) return change({ flavourOf: to || undefined });
    const done = setFeatureFlavourOf(data.items, feature.key, to || null);
    if (done.problem) return alert(done.problem);
    await save(done.items);
  };
  const sitsOn = featureAsRead(data.items, feature).sitsOn;
  const setFields = (next: Feature["fields"]) => change({ fields: next?.length ? next : undefined });
  const remove = async () => (await removeIt(feature)) && nav.back();

  return (
    <article className="card">
      <p className="sub">{isDraft ? `A new ${FORM_WORDS[feature.form]}${of ? ` of ${of.name}` : ""}: nothing is saved until it has a name.` : `A ${FORM_WORDS[feature.form]}${of ? ` of ${of.name}` : ""}.`}</p>
      {bar}
      <Locked editing={editing}>
      <TextBox className="name-box" autoFocus={isDraft} value={feature.name} placeholder={`Its name (${feature.form === "preset" ? "stone walls" : feature.form === "package" ? "fortified town" : feature.form === "group" ? "defences" : "walls"})`} onSave={(v) => v && change({ name: v })} />
      <TextBox className="filter" value={feature.about ?? ""} placeholder="What it means (one line)" onSave={(v) => change({ about: v || undefined })} />
      {feature.form !== "group" && <TextBox className="filter" value={(feature.otherNames ?? []).join(", ")} placeholder="Also called (ramparts …)" onSave={(v) => change({ otherNames: asList(v) })} />}

      {feature.form === "feature" && (
        <div className="field">
          <span className="label">Flavour of</span>
          <select value={feature.flavourOf ?? ""} onChange={(e) => setParent(e.target.value)}>
            <option value="">(none: a feature of its own)</option>
            {flavourChoices.map((f) => <option key={f.key} value={f.key}>{f.name}</option>)}
          </select>
          <OpenParent name={parent?.name} open={() => nav.open({ name: "feature", key: parent!.key })} />
        </div>
      )}
      {feature.form === "group" && (
        <div className="field">
          <span className="label">A sort of</span>
          <select value={feature.in ?? ""} onChange={(e) => change({ in: e.target.value || undefined })}>
            <option value="">(none)</option>
            {groupChoices.map((g) => <option key={g.key} value={g.key}>{g.name}</option>)}
          </select>
        </div>
      )}
      {/* Several types at once (owner, 12 Dec: types "the same sort of thing" as template groups). */}
      {feature.form === "feature" && (
        <div className="field">
          <MultiPick label="Types" options={groupChoices.map((g) => ({ key: g.key, name: g.name }))} chosen={featureTypes(feature)} disabled={!editing}
            none={parentRead?.in ? `(as ${parentRead.name}: ${featureTypes(parentRead).map(nameOf).join(", ")})` : "(none)"}
            set={(types) => change({ in: types[0], alsoIn: types.length > 1 ? types.slice(1) : undefined })} />
        </div>
      )}

      {/* Where it can go (owner, 7 Dec: "tick boxes … item applicable / connector applicable"): either
          or both. A preset follows its feature. */}
      {feature.form !== "preset" && (["items", "connectors"] as const).map((w) => (
        <label key={w} className="choice"><input type="checkbox" checked={appliesTo(data.items, feature, w)} onChange={() => change(withAppliesTo(data.items, feature, w, !appliesTo(data.items, feature, w)))} /> {w === "items" ? "On items" : "On connectors: the whole connector has it (paved, navigable)"}</label>
      ))}
      {/* Sits along (owner, 7 Dec): placed along a connector at a distance, before it's an item. */}
      {feature.form === "feature" && (
        <label className="choice"><input type="checkbox" checked={!!sitsOn} onChange={() => change({ sitsOn: sitsOn ? (parentRead?.sitsOn ? false : undefined) : true })} /> Sits along connectors: placed along a connection or road (a toll house, a ford, a marsh), before it's an item</label>
      )}
      {/* At a point or over a range (owner, 13 Dec: "let the differentiator be set up on the feature itself"). */}
      {feature.form === "feature" && sitsOn && (
        <div className="field">
          <span className="label">Sits along as</span>
          <select value={featureAsRead(data.items, feature).sitsAs ?? "point"} onChange={(e) => change({ sitsAs: e.target.value === "range" ? "range" : parentRead?.sitsAs === "range" ? "point" : undefined })}>
            <option value="point">a point (a toll house, a bridge)</option>
            <option value="range">a range, from one point to another (a marsh, a paved part)</option>
          </select>
        </div>
      )}
      </Locked>
      {parent && <p className="sub">A flavour of <button className="link" onClick={() => nav.open({ name: "feature", key: parent.key })}>{parent.name}</button>: it has the fields of {parent.name} as well as its own, and goes wherever {parent.name} is named (a rule against it, switched off on a journey) unless set here.</p>}
      {flavours.length > 0 && <p className="sub">Its flavours: {flavours.map((f, n) => <span key={f.key}>{n > 0 && ", "}<button className="link" onClick={() => nav.open({ name: "feature", key: f.key })}>{f.name}</button></span>)}</p>}

      {feature.form === "feature" && (
        <CardFold card="feature" id="fields" title="Fields" startOpen locked={!editing}>
          <p className="sub">Filled in on each item it's on, or by a preset.</p>
          {inherited.map((o) => {
            // Hidden here, or by a flavour between (as an item template's: "Hide here").
            const id = `${o.of}|${o.field.name}`;
            const mine = !!feature.fieldsHidden?.includes(id);
            const rest = (feature.fieldsHidden ?? []).filter((h) => h !== id);
            return (
              <div className={"field kind-field inherited" + (o.hidden ? " hidden-field" : "")} key={id}>
                <span className="label">{o.field.name}</span>
                <span className="sub">from {nameOf(o.of)}{o.hidden ? (mine ? " · ◆ hidden here" : " · hidden above") : ""}</span>
                {(mine || !o.hidden) && <button className="link" onClick={() => change({ fieldsHidden: mine ? (rest.length ? rest : undefined) : [...rest, id] })}>{mine ? "Show here" : "Hide here"}</button>}
              </div>
            );
          })}
          <FieldRows fields={fields} set={(next) => setFields(next)} asks={{ changes: true, totals: carriedNamesIn(data.items, feature.world) }} what={feature.name || "this feature"} locked={!editing}
            known={knownFields(data.items, feature.world)} packages={fieldPackagesIn(data.items, feature.world)} />
        </CardFold>
      )}

      {feature.form !== "group" && !isDraft && <RulesOut feature={feature} all={all} change={change} editing={editing} />}
      {/* Models used whilst a traveller is inside it (owner, 15 Dec: "putting models on features"). */}
      {(feature.form === "feature" || feature.form === "preset") && !isDraft && (
        <ModelsFold data={data} world={feature.world} card="feature" holder={feature} editing={editing} change={(next) => change({ models: next.models })} roles={["during"]}
          about="Used whilst a traveller is inside it, for its variable, over the traveller's own and the leg's: a travel model (pace = speed * 0.5 reads the speed he'd have here), a wait at a place it's on, a running total (weariness growing faster). On leaving, his own again, the total carrying on from where it is. Inside: on a connector it's on, the part a range covers, across a place with a size, at a place it's on. Switch it off on an event not to use it."
          inherited={featureInherited(data.items, feature)} />
      )}

      {/* A block (owner, 20 Dec): while closed a traveller coming to it waits; never open, the journey stops. */}
      {feature.form === "feature" && !isDraft && <OpenWhenFold data={data} feature={feature} editing={editing} change={(openWhen) => change({ openWhen })} />}

      {feature.form === "feature" && !isDraft && (
        <CardFold card="feature" id="presets" title={`Presets (${all.filter((p) => p.of === feature.key).length})`}>
          <ul className="list">
            {all.filter((p) => p.form === "preset" && p.of === feature.key).map((p) => (
              <li key={p.key}><button onClick={() => nav.open({ name: "feature", key: p.key })}><span className="title">{p.name}</span><span className="sub">{(p.values ?? []).map((v) => `${v.field} ${v.value}`).join(", ") || "no values yet"}</span></button></li>
            ))}
          </ul>
          <div className="buttons"><button onClick={() => nav.open({ name: "new-feature", world: feature.world, form: "preset", of: feature.key })}>+ New preset</button></div>
        </CardFold>
      )}

      {feature.form === "preset" && of && (
        <CardFold card="feature" id="values" title="Values" startOpen locked={!editing}>
          <p className="sub">Filled in wherever it's on; an item can still set its own (a difference).</p>
          {(of.fields ?? []).map((f) => {
            const value = feature.values?.find((v) => v.field === f.name)?.value ?? "";
            const rest = (feature.values ?? []).filter((v) => v.field !== f.name);
            return (
              <div className="field" key={f.name}>
                <span className="label">{f.name}</span>
                <ValueBox field={f.name} value={value} choices={f.choices} placeholder={f.about ?? ""} onSave={(v) => change({ values: v.trim() ? [...rest, { field: f.name, value: v }] : rest.length ? rest : undefined })} />
              </div>
            );
          })}
          {(of.fields ?? []).length === 0 && <p className="sub">{of.name} has no fields yet.</p>}
          <NavLink onClick={() => nav.open({ name: "feature", key: of.key })}>Open {of.name}</NavLink>
        </CardFold>
      )}

      {feature.form === "package" && (
        <CardFold card="feature" id="has" title={`What it has (${(feature.has ?? []).length})`} startOpen>
          <ul className="list">
            {(feature.has ?? []).map((k, n) => (
              <li key={`${k}-${n}`} className="ordered-row">
                <button onClick={() => nav.open({ name: "feature", key: k })}><span className="title">{nameOf(k)}</span><span className="sub">{FORM_WORDS[all.find((f) => f.key === k)?.form ?? "feature"]}</span></button>
                {editing && <button className="link remove-x" aria-label="Take out" onClick={() => change({ has: (feature.has ?? []).filter((_, j) => j !== n) })}>✕</button>}
              </li>
            ))}
          </ul>
          {editing && <div className="inline-add">
            <select value="" onChange={(e) => e.target.value && change({ has: [...(feature.has ?? []), e.target.value] })}>
              <option value="">Add a feature or preset…</option>
              {all.filter((f) => f.form === "feature" || f.form === "preset").map((f) => <option key={f.key} value={f.key}>{f.form === "preset" ? `${f.name} (${nameOf(f.of ?? "")})` : f.name}{(feature.has ?? []).includes(f.key) ? " (another)" : ""}</option>)}
            </select>
          </div>}
        </CardFold>
      )}

      {feature.form === "group" && !isDraft && (
        <CardFold card="feature" id="inside" title="Of this type" startOpen>
          <ul className="list">
            {all.filter((f) => featureTypes(f).includes(feature.key)).map((f) => <li key={f.key}><button onClick={() => nav.open({ name: "feature", key: f.key })}><span className="title">{f.name}</span><span className="sub">{FORM_WORDS[f.form]}</span></button></li>)}
          </ul>
          {/* An existing one given this type from here (owner, 6 Dec: "added … from within"). */}
          {editing && (
            <div className="inline-add">
              {/* Added to its types (it keeps the others: a feature can be of several). */}
              <select value="" onChange={(e) => { const f = all.find((x) => x.key === e.target.value); if (f) save(setFeatureTypes(data.items, f.key, [...featureTypes(f), feature.key])); }}>
                <option value="">Give a feature this type too…</option>
                {all.filter((f) => f.form === "feature" && !featureTypes(f).includes(feature.key)).map((f) => <option key={f.key} value={f.key}>{f.name}{featureTypes(f).length ? ` (also ${featureTypes(f).map(nameOf).join(", ")})` : ""}</option>)}
              </select>
            </div>
          )}
          <div className="buttons"><button onClick={() => nav.open({ name: "new-feature", world: feature.world, form: "feature", in: feature.key })}>+ New feature of this type</button></div>
        </CardFold>
      )}

      {!isDraft && feature.form !== "group" && <ChildCards data={data} nav={nav} holder={feature.key} card="feature" />}
      {feature.form !== "group" && !isDraft && <WhereItsOn data={data} nav={nav} feature={feature} save={save} />}

      {!isDraft && editing && (
        <div className="buttons">
          {/* Promotion (owner, 10 Dec): it stops following its parent, with what it had from it copied in. */}
          {parent && <button onClick={() => confirm(`Make ${feature.name} its own? It stops following ${parent.name}: ${parent.name}'s fields, type and where it goes are copied in.`) && save(makeFeatureItsOwn(data.items, feature.key))}>Make it its own</button>}
          {feature.form === "feature" && <button onClick={() => nav.open({ name: "new-feature", world: feature.world, form: "feature", flavourOf: feature.key })}>+ New flavour of {feature.name}</button>}
          <button className="danger" onClick={remove}>Remove {feature.name}</button>
        </div>
      )}
    </article>
  );
}

// Where it's on, and who differs (owner, 5 Dec: editing "lists the items that differ and asks whether
// to relink them").
function WhereItsOn({ data, nav, feature, save }: { data: AppData; nav: Nav; feature: Feature; save: (items: Item[]) => Promise<void> }) {
  const holders = data.items.filter((i) => (i.kind === "thing" || i.kind === "thing-kind") && i.world === feature.world && featuresOf(data.items, i.key).some((f) => f.route.includes(feature.key)));
  const differ = differencesFrom(data.items, feature.key);
  const nameOf = (key: string) => itemName(data.items, key, "?");
  return (
    <CardFold card="feature" id="on" title={`Where it's on (${holders.length})`}>
      {holders.length === 0 && <p className="sub">Not on any template or item yet.</p>}
      <ul className="list">
        {holders.map((h) => {
          const d = differ.find((x) => x.holder === h.key);
          return (
            <li key={h.key}>
              <button onClick={() => nav.open(h.kind === "thing" ? { name: "place", key: h.key } : { name: "thing-kind", key: h.key })}>
                <span className="title">{h.name}{d ? " ◆" : ""}</span>
                <span className="sub">{h.kind === "thing-kind" ? "item template" : "item"}{d ? ` · differs: ${d.features.map(nameOf).join(", ")}` : ""}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {differ.length > 0 && (
        <div className="buttons">
          <button onClick={() => confirm(`Relink ${differ.length}: their own values and switches for ${feature.name} go, and they follow it again?`) && save(relinkTo(data.items, differ.map((d) => d.holder), feature.key))}>Relink the {differ.length} that differ</button>
        </div>
      )}
    </CardFold>
  );
}

// What it rules out (F2; owner, 5 Dec: "precludes … each rule set to strict or warn"): features,
// presets, packages or whole groups that can't be on with it, either way round. Strict: refused when
// activated; warn: both go on, flagged. Value conditions wait for F3's condition language.
function RulesOut({ feature, all, change, editing }: { feature: Feature; all: Feature[]; change: (patch: Partial<Feature>) => void; editing: boolean }) {
  const rules = feature.precludes ?? [];
  const nameOf = (key: string) => all.find((f) => f.key === key)?.name ?? "?";
  const choices = all.filter((f) => f.key !== feature.key && !rules.some((r) => r.feature === f.key));
  const set = (next: NonNullable<Feature["precludes"]>) => change({ precludes: next.length ? next : undefined });
  const label = (f: Feature) => (f.form === "group" ? `${f.name} (any of this type)` : f.form === "feature" ? f.name : `${f.name} (${f.form})`);
  return (
    <CardFold card="feature" id="rules-out" title={`Rules out (${rules.length})`} locked={!editing}>
      <p className="sub">Can't be on the same item. Refused: it can't be added; flagged: it can, with a warning.</p>
      {rules.map((r, n) => (
        <div className="field" key={r.feature}>
          <span className="label">{nameOf(r.feature)}</span>
          <select value={r.warn ? "warn" : "strict"} onChange={(e) => set(rules.map((x, j) => (j === n ? { feature: x.feature, ...(e.target.value === "warn" ? { warn: true } : {}) } : x)))}>
            <option value="strict">refused</option>
            <option value="warn">flagged</option>
          </select>
          <button className="link remove-x" aria-label="Remove" onClick={() => set(rules.filter((_, j) => j !== n))}>✕</button>
        </div>
      ))}
      <select value="" onChange={(e) => e.target.value && set([...rules, { feature: e.target.value }])}>
        <option value="">+ Rule out …</option>
        {choices.map((f) => <option key={f.key} value={f.key}>{label(f)}</option>)}
      </select>
    </CardFold>
  );
}

// What a preset or flavour takes from its feature (its own win), for the Models fold.
// Open when: a condition; blank, always open (or as the feature it's a flavour of).
function OpenWhenFold({ data, feature, editing, change }: { data: AppData; feature: Feature; editing: boolean; change: (openWhen: string | undefined) => void }) {
  const above = feature.flavourOf ? openWhenOf(data.items, feature.flavourOf) : undefined;
  const shown = feature.openWhen?.trim() || above;
  return (
    <CardFold card="feature" id="open-when" title={<>Open when{shown ? <span className="sub"> · {formulaWords(shown, {}, { proper: (n) => data.items.some((i) => i.kind === "thing" && i.name.toLowerCase() === n.toLowerCase()) })}</span> : <span className="sub"> · always</span>}</>}>
      <p className="sub">A traveller coming to it (a place it's on, a connector it's on, where a range of it starts) waits until this holds. If it never can (it reads only what the traveller or the transport is), the journey stops there. Written as in a model: <code>not (transport is Cart)</code>, <code>mod(t, 1) &gt;= 0.25</code> (open from a quarter into each unit), <code>weariness &lt; 5</code>.</p>
      <Locked editing={editing}>
        <div className="field">
          <span className="label">{feature.openWhen ? "◆ " : ""}Open when</span>
          <FormulaBox className="field-box" value={feature.openWhen ?? ""} placeholder={above ? `${above} (as the feature above)` : "always open"} names={conditionNamesToHand(data.items, feature.world)} onSave={(v) => change(v.trim() || undefined)} />
        </div>
      </Locked>
    </CardFold>
  );
}

function featureInherited(items: Item[], feature: Feature) {
  const own = namedModels(feature, "during");
  const from = feature.form === "preset" ? feature.of : feature.flavourOf;
  if (!from) return [];
  const name = itemName(items, from, "?");
  const taken = new Set(own.map((k) => modelOf(items, k)).filter((m): m is Model => !!m).map(variableOf));
  return featureDuringModels(items, from).filter((m) => !taken.has(variableOf(m))).map((m) => ({ variable: variableOf(m)!, model: m, from: name }));
}
