// World → a world item: its entry, read like a wiki page, edited in place.
// Design: design/world-structure.md §1 (a thing with attributes; contents), §2 (several kinds; a
// kind's fields offered, not exclusive; fields named per kind), §3 (links, read from both ends),
// §4 (containment), §10 (a list of names). Its Container, Where it sits and Networks sections are in
// card-sections.tsx (owner, 30 Nov).
// The form is worked out from the place's kinds (one definition drives every surface,
// authoring-v2 §5.2); it will join the shared form when Lists' editor brings one.
import { ModelsFold } from "./named-models";
import { travellerModels } from "../../../world/traveller-models";
import { keepSpansAt } from "../../../world/spans";
import { knownFields } from "../../../world/field-lists";
import { ChildCards } from "./child-cards";
import { QuickAddPopup } from "./QuickAddPopup";
import { useState } from "react";
import type { Item, Thing, ThingField, ThingName } from "../../../items/items";
import { copyOfThing, linkKindsIn, newThing, removeThing, thingKindsIn } from "../../../world/world";
import { childrenOf, firstTree, pathOf } from "../../../world/places";
import { fieldsOffered, iconOf, lookOf, kindLine, kindNameFor, kindTree, shownValue } from "../../../world/kinds";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { settle } from "./pending";
import { TextBox, ValueBox } from "./text-box";
import { FieldPopup, type FieldShape } from "./field-popup";
import { removeOwnField, setOwnField } from "../../../world/own-fields";
import { detachPreset, fieldValue, pickPreset, presetFields, presetPicked, revertToPreset, type TemplateValue } from "../../../world/template-values";
import { remember } from "./remembered";
import type { ThingKind } from "../../../items/items";
import { drawnView, useChosenTree, useDiagramView } from "./tree-picker";
import { stepsAround, viewOrder, type ViewSpec } from "../../../world/views";
import { Breadcrumb, ContainerSection, DraftContainer, firstGroupKind, FormattingSection, NetworksSection, WhereItSits } from "./card-sections";
import { CardFold, useCardFolds } from "./card-fold";
import { FeaturesSection } from "./features-viewer";
import { rememberBeforeMade, useCardEdit } from "./card-edit";
import { IconField, joinLook, splitLook } from "./icon-look";
import { thingOf, itemName } from "../../../world/lookups";

// A new item (owner, 30 Nov: "one step, not two"): this same card, open for editing, held here and saved
// only once it has a name. What was waiting on it (put inside a box, connected, added to a group) runs
// as it's saved. `only`: the kinds the place it's made from takes; `kind`: the one it starts as.
// `copyOf`: a copy of that item (owner, 2 Dec), its content carried over, named here.
type NewItem = { world: string; kind?: string; only?: string[]; title?: string; token?: string; container?: "group"; copyOf?: string };

export function PlaceScreen({ data, nav, thingKey, startEditing, made }: { data: AppData; nav: Nav; thingKey?: string; startEditing?: boolean; made?: NewItem }) {
  // Edit, then Save or Cancel (owner, 6 Dec): just made, or opened with Edit, it starts open.
  const edit = useCardEdit(data, false, !!startEditing || !!made, thingKey, () => nav.back());
  const folds = useCardFolds("item"); // Fold all / Open all: every section, folded to start
  const [, setChanged] = useState(0);
  const [quick, setQuick] = useState(false);
  const allowed = made ? thingKindsIn(data.items, made.world).filter((k) => !made.only || made.only.includes(k.key)).map((k) => k.key) : [];
  const [draft, setDraft] = useState<Thing | undefined>(() => (made?.copyOf ? copyOfThing(data.items, made.copyOf) : made ? newThing(data.items, made.world, "", [made.kind && allowed.includes(made.kind) ? made.kind : allowed[0]].filter(Boolean), made.container ? { container: { type: made.container, kinds: firstGroupKind(data.items, made.world) } } : {}) : undefined));
  const saved = thingKey ? thingOf(data.items, thingKey) : undefined;
  const thing = saved ?? draft;
  const [viewed] = useChosenTree(data, thing?.world ?? "");
  const [dview] = useDiagramView(data, thing?.world ?? "");
  if (!thing) return <p className="hint">This item isn't in the world any more.</p>;
  const world = thing.world;
  const isDraft = !saved;
  const editing = isDraft || edit.editing;
  const save = async (items: Item[]) => (await data.setItems(items), setChanged((n) => n + 1));
  const change = async (patch: Partial<Thing>) => {
    const next = { ...thing, ...patch } as Thing;
    if (!isDraft) return save(data.items.map((i) => (i.key === thing.key ? next : i)));
    if (!next.name.trim()) return setDraft(next);
    const created = { ...next, key: newThing(data.items, world, next.name, next.kinds).key, name: next.name.trim() };
    rememberBeforeMade(created.key, data.items);
    await data.setItems(settle(made?.token, [...data.items, created], created.key));
    nav.back();
    nav.open({ name: "place", key: created.key, edit: true });
  };
  // The trail under the name follows the tree being viewed (owner, 26 Nov), else the main tree.
  const main = firstTree(data.items, world);
  const viewedPath = viewed ? pathOf(data.items, world, thing.key, viewed).slice(0, -1) : [];
  const trailTree = viewedPath.length > 0 ? viewed : main;
  const path = trailTree ? pathOf(data.items, world, thing.key, trailTree).slice(0, -1) : [];
  const trailLabel = trailTree && trailTree !== main ? linkKindsIn(data.items, world).find((k) => k.key === trailTree)?.name : undefined;

  return (
    <article className="card place" key={folds.epoch}>
      <div className="place-head">
        {/* The one icon look (owner, 12 Dec); its template's until changed here. */}
        <IconField title={`${thing.name}'s icon`} look={joinLook(thing.icon, thing.look)} set={(l) => change(splitLook(l))} editing={editing} className="place-icon"
          inherited={joinLook(iconOf(data.items, { ...thing, icon: undefined }), lookOf(data.items, { ...thing, look: undefined }))} />
        <div className="place-title">
          {editing ? <TextBox className="name-box" autoFocus={isDraft} placeholder="Its name" value={thing.name} onSave={(v) => v && change({ name: v })} /> : <h1>{thing.name}</h1>}
          {/* Editing: where it is, as a dropdown per tree (the read-only trail would say it twice). */}
          {!editing && <Breadcrumb nav={nav} path={path} label={trailLabel} />}
        </div>
        {isDraft ? (
          <button className="link edit-toggle" onClick={() => nav.back()}>Cancel</button>
        ) : editing ? (
          <span className="edit-toggle save-cancel">
            <button className="link" onClick={edit.cancel}>Cancel</button>
            <button className="primary" onClick={edit.done}>Save</button>
          </span>
        ) : (
          <button className="link edit-toggle" onClick={edit.start}>Edit</button>
        )}
      </div>
      {isDraft && <p className="sub">{made?.title ?? "A new item"} · nothing is saved until it has a name.</p>}
      {!editing && <Steps data={data} nav={nav} thing={thing} view={drawnView(dview)} />}
      {/* Editing: where it is, a labelled row per tree, full width (owner, 26 Nov). */}
      {folds.controls}

      <Kinds data={data} thing={thing} editing={editing} change={change} only={isDraft ? made?.only : undefined} />
      {!isDraft && <FeaturesSection data={data} nav={nav} holder={thing} editing={editing} save={save} card="item" />}
      {/* Its own section, out of the wiki (owner, 12 Dec: "these are mainly world interaction fields rather
          than static"). */}
      <Fields data={data} nav={nav} thing={thing} editing={editing} change={change} />
      {/* The models it brings when it moves (owner, 15 Dec), over its templates'. */}
      {!isDraft && <ModelsFold data={data} world={world} card="item" holder={thing} editing={editing} change={(next) => change({ models: next.models })} roles={["during", "afterwards"]}
        about="The models it brings when it moves: on any event it's what moves in, each is used for its variable over the event's package and template (the event's own choice still wins: World → Settings sets the order). Its own win over its templates'."
        inherited={travellerModels(data.items.map((i) => (i.key === thing.key && i.kind === "thing" ? { ...i, models: undefined } : i)), thing.key)} />}

      {/* The owner's layout (26 Nov mock-up): two folding groups, each section folding inside. */}
      <CardFold card="item" id="wiki" title="Wiki entry" big>
        <CardFold card="item" id="entry" title="Entry" show={editing || Boolean(thing.summary || thing.description)}>
          {editing ? (
            <>
              <TextBox className="filter" value={thing.summary ?? ""} placeholder="One line: what it is" onSave={(v) => change({ summary: v || undefined })} />
              <TextBox multiline className="description-box" value={thing.description ?? ""} placeholder="Its entry: history, look, people, rumours…" onSave={(v) => change({ description: v || undefined })} />
            </>
          ) : (
            <>
              {thing.summary && <p className="summary">{thing.summary}</p>}
              {thing.description && <div className="description">{thing.description}</div>}
            </>
          )}
        </CardFold>
        {!editing && !thing.summary && !thing.description && <p className="sub">No entry yet: Edit to write one.</p>}
        <OtherNames data={data} thing={thing} editing={editing} change={change} />
      </CardFold>


      {(editing || (thing.tags ?? []).length > 0) && (
        <CardFold card="item" id="tags" title="Tags">
          {editing ? (
            <TextBox className="filter" value={(thing.tags ?? []).join(", ")} placeholder="Comma between tags" onSave={(v) => change({ tags: splitList(v) })} />
          ) : (
            <div className="chips static">{(thing.tags ?? []).map((t) => <span key={t} className="chip">{t}</span>)}</div>
          )}
        </CardFold>
      )}

      {isDraft && <DraftContainer data={data} thing={thing} change={change} />}
      {!isDraft && (
        <>
          <ContainerSection data={data} nav={nav} thing={thing} editing={editing} save={save} />
          <WhereItSits data={data} nav={nav} thing={thing} editing={editing} save={save} />
          <NetworksSection data={data} nav={nav} thing={thing} editing={editing} save={save} />
          <FormattingSection data={data} nav={nav} thing={thing} editing={editing} save={save} change={change} />
          <div className="buttons"><button onClick={() => setQuick(true)}>Quick add from {thing.name}…</button></div>
          {quick && <QuickAddPopup data={data} world={world} start={thing.key} apply={save} onClose={() => setQuick(false)} />}
        </>
      )}

      {(editing || thing.reference) && (
        <CardFold card="item" id="source" title="Source">
          {editing ? (
            <div className="row-fields">
              <TextBox className="filter" value={thing.reference?.source ?? ""} placeholder="Book or source" onSave={(v) => change({ reference: v ? { source: v, page: thing.reference?.page } : undefined })} />
              <TextBox className="filter page-box" value={thing.reference?.page ?? ""} placeholder="Page" onSave={(v) => thing.reference && change({ reference: { source: thing.reference.source, page: v || undefined } })} />
            </div>
          ) : (
            <p>{thing.reference!.source}{thing.reference!.page ? `, p. ${thing.reference!.page}` : ""}</p>
          )}
        </CardFold>
      )}
      <CardFold card="item" id="notes" title="Notes" show={editing || Boolean(thing.notes)}>
        {editing ? (
          <TextBox multiline className="description-box" value={thing.notes ?? ""} placeholder="Your own notes" onSave={(v) => change({ notes: v || undefined })} />
        ) : (
          <div className="description">{thing.notes}</div>
        )}
      </CardFold>

      {!isDraft && <ChildCards data={data} nav={nav} holder={thing.key} card="item" />}
      {editing && !isDraft && (
        <div className="buttons">
          <button onClick={() => nav.open({ name: "new-item", world, copyOf: thing.key, title: `A copy of ${thing.name}` })}>Copy this item</button>
          <button className="danger" onClick={async () => {
            const held = childrenOf(data.items, world, thing.key).length;
            if (!confirm(`Remove ${thing.name}?${held ? ` The ${held} item${held > 1 ? "s" : ""} inside it move up to sit straight in the world.` : ""}`)) return;
            await data.setItems(removeThing(keepSpansAt(data.items, thing.key), thing.key)); // a span to it stays where it was (13 Dec)
            nav.back();
          }}>Remove {thing.name}</button>
        </div>
      )}
    </article>
  );
}

// Kinds as chips; editing, every kind of the world to switch on or off, flavours after their kind.
function Kinds({ data, thing, editing, change, only }: { data: AppData; thing: Thing; editing: boolean; change: (p: Partial<Thing>) => void; only?: string[] }) {
  const kinds = kindTree(data.items, thing.world).map((k) => k.kind).filter((k) => !only || only.includes(k.key)); // a new item: the kinds where it's made takes
  // Every item has a kind (owner, 28 Nov): one without is flagged, and its last kind can't be taken off.
  const none = thing.kinds.length === 0;
  if (kinds.length <= 1 && !none) return null; // one generic kind, and it has it: nothing to show or choose
  const shown = editing || none ? kinds : kinds.filter((k) => thing.kinds.includes(k.key));
  if (shown.length === 0) return <p className="sub warn">⚠ No item template: add one (Kinds → Items), then give it one.</p>;
  const toggle = (key: string) => {
    if (thing.kinds.length === 1 && thing.kinds[0] === key) return alert("Every item has an item template: choose another before taking this one off.");
    change({ kinds: thing.kinds.includes(key) ? thing.kinds.filter((k) => k !== key) : [...thing.kinds, key] });
  };
  return (
    <div className={editing || none ? "chips" : "chips static"}>
      {none && <span className="sub warn">⚠ No item template: choose one</span>}
      {shown.map((k) =>
        editing || none ? (
          <button key={k.key} className={thing.kinds.includes(k.key) ? "on" : ""} onClick={() => toggle(k.key)}>{k.icon} {k.name}</button>
        ) : (
          <span key={k.key} className="chip" title={kindNameFor(data.items, thing, k.key) !== k.name ? `${k.name}, by another name` : undefined}>{k.icon} {kindNameFor(data.items, thing, k.key)}</span>
        ),
      )}
      {/* A template with other names (owner, 6 Dec): which this item goes by. */}
      {editing && shown.filter((k) => thing.kinds.includes(k.key) && k.otherNames?.length).map((k) => (
        <label key={`as-${k.key}`} className="sub kind-as">
          {k.name} shown as{" "}
          <select value={kindNameFor(data.items, thing, k.key)} onChange={(e) => {
            const rest = (thing.kindNames ?? []).filter((x) => x.kind !== k.key);
            const next = e.target.value === k.name ? rest : [...rest, { kind: k.key, name: e.target.value }];
            change({ kindNames: next.length ? next : undefined });
          }}>
            {[k.name, ...(k.otherNames ?? [])].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      ))}
    </div>
  );
}

// Where it is, in each of the world's trees (owner, 25 Nov: by province, by terrain …): any item but
// itself and what it holds there.
// Fields, under each of its kinds (fields are named per kind), then its one-offs.
function Fields({ data, nav, thing, editing, change }: { data: AppData; nav: Nav; thing: Thing; editing: boolean; change: (p: Partial<Thing>) => void }) {
  // A field of its own, made or changed in the one field pop-up (owner, 8 Dec): "new", or its name.
  const [open, setOpen] = useState<string | null>(null);
  // Its kinds and the kinds they're flavours of, each once, parents first: their fields, by kind.
  const kinds = [...new Map(thing.kinds.flatMap((k) => kindLine(data.items, thing.world, k).reverse()).map((k) => [k.key, k])).values()];
  const stored = (of: string | undefined, field: string) => thing.fields.find((f) => f.of === of && f.field === field);
  const valueOf = (of: string | undefined, field: string) => stored(of, field)?.value ?? "";
  const wordOf = (of: string | undefined, field: string) => stored(of, field)?.word;
  // The exact value and the word (owner, 6 Dec), each set on its own; the field goes when both are blank.
  const setParts = (of: string | undefined, field: string, value: string, word: string | undefined) => {
    const rest = thing.fields.filter((f) => !(f.of === of && f.field === field));
    const next: ThingField = { ...(of ? { of } : {}), field, value, ...(word ? { word } : {}) };
    change({ fields: value || word ? [...rest, next] : rest });
  };
  const setValue = (of: string | undefined, field: string, value: string) => setParts(of, field, value, wordOf(of, field));
  const offered = new Set(kinds.flatMap((k) => k.fields.map((f) => `${k.key}|${f.name}`)));
  // Filled in under a kind the thing no longer has, or not offered by its kind: shown as they are.
  const isFeature = (of: string) => data.items.some((i) => i.kind === "feature" && i.key === of); // a feature's values: its own section (F1b)
  const others = thing.fields.filter((f) => f.of && !offered.has(`${f.of}|${f.field}`) && !isFeature(f.of));
  // Its own fields: defined here (with hint, allowed values …), or only a value with no template's name.
  const defs = (thing.fieldDefs ?? []).filter((d) => !d.of);
  const own = [...defs.map((d) => ({ def: d as FieldShape, name: d.name })), ...thing.fields.filter((f) => !f.of && !defs.some((d) => d.name === f.field)).map((f) => ({ def: { name: f.field } as FieldShape, name: f.field }))];
  const taken = [...kinds.flatMap((k) => k.fields.map((f) => f.name)), ...own.map((o) => o.name)];
  const saveOwn = (f: FieldShape, value: string | undefined, was?: string): string | void => {
    const done = setOwnField([thing], thing.key, { ...f }, was, taken);
    if (done.problem) return done.problem;
    const next = done.items[0] as Thing;
    const rest = next.fields.filter((x) => !(!x.of && x.field === f.name));
    change({ fieldDefs: next.fieldDefs, fields: value ? [...rest, { field: f.name, value }] : rest });
  };
  const removeOwn = (name: string) => {
    const next = removeOwnField([thing], thing.key, name)[0] as Thing;
    change({ fieldDefs: next.fieldDefs, fields: next.fields });
  };
  // Hidden fields (owner, 6 Dec: "drop or hide fields that don't apply"): by one of its templates (not
  // shown), or by the item itself (shown while editing, greyed, with Show here).
  const byTemplate = new Set(thing.kinds.flatMap((k) => fieldsOffered(data.items, thing.world, k).filter((r) => r.hidden).map((r) => `${r.of}|${r.field.name}`)));
  const byItem = new Set(thing.fieldsHidden ?? []);
  const toggleHidden = (id: string) => {
    const rest = (thing.fieldsHidden ?? []).filter((h) => h !== id);
    change({ fieldsHidden: byItem.has(id) ? (rest.length ? rest : undefined) : [...rest, id] });
  };
  // The presets it can pick, on each template that has some (owner, 10 Dec: Peasant, Soldier); a picked
  // one shows as a feature preset does (owner, 10 Dec: "look and feel like the feature one"): its name,
  // its values under it, and its buttons. The fields it sets show there, not in their template's list.
  const withPresets = kinds.filter((k) => (k.presets ?? []).length > 0);
  const picked = withPresets.filter((k) => presetPicked(data.items, thing, k.key));
  const unpicked = withPresets.filter((k) => !presetPicked(data.items, thing, k.key));
  const byPreset = new Set(picked.flatMap((k) => presetFields(data.items, k.key, presetPicked(data.items, thing, k.key)!).map((f) => `${f.of}|${f.field}`)));
  const groups = kinds.map((k) => ({ title: kinds.length > 1 ? k.name : "", of: k.key as string | undefined, fields: k.fields.filter((f) => !byTemplate.has(`${k.key}|${f.name}`) && !byPreset.has(`${k.key}|${f.name}`)).map((f) => ({ name: f.name, about: f.about, choices: f.choices, words: f.words })) }));
  // As it reads: its own value, else its preset's or template's (owner, 10 Dec: template-values.ts).
  const read = (of: string | undefined, field: string) => fieldValue(data.items, thing, of ?? "", field);
  const rows = groups.map((g) => ({ ...g, fields: editing ? g.fields : g.fields.filter((f) => (read(g.of, f.name).value || read(g.of, f.name).word) && !byItem.has(`${g.of}|${f.name}`)) })).filter((g) => g.fields.length > 0);
  if (!editing && rows.length === 0 && others.length === 0 && picked.length === 0 && !own.some((o) => valueOf(undefined, o.name))) return null;
  const opened = open && open !== "new" ? own.find((o) => o.name === open) : undefined;

  return (
    <CardFold card="item" id="details" title="Details">
      {picked.length > 0 && (
        <details className="fold feature-box" open>
          <summary><span className="title">Preset{picked.length > 1 ? "s" : ""}</span><span className="sub"> · linked</span></summary>
          {picked.map((k) => <PresetRow key={`preset|${k.key}`} data={data} nav={nav} thing={thing} kind={k} editing={editing} change={change} setValue={(of, field, v) => setParts(of, field, v, wordOf(of, field))} />)}
        </details>
      )}
      {editing && unpicked.map((k) => (
        <div className="buttons" key={`pick|${k.key}`}>
          <select className="preset-pick" aria-label={`Preset of ${k.name}`} value="" onChange={(e) => e.target.value && change({ presets: pickPreset(thing, k.key, e.target.value).presets })}>
            <option value="">+ Use a {k.name} preset…</option>
            {(k.presets ?? []).map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
          </select>
        </div>
      ))}
      {/* Each template's fields in a box as a preset's are (owner, 12 Dec: "be consistent"). */}
      {rows.map((g) => (
        <details className="fold feature-box" open key={g.of}>
          <summary><span className="title">{itemName(data.items, g.of, "Its template")}</span><span className="sub"> · template</span></summary>
          {g.fields.map((f) => {
            const r = read(g.of, f.name);
            return (
            <div className={"field" + (byItem.has(`${g.of}|${f.name}`) ? " hidden-field" : "")} key={f.name}>
              <span className="label">{r.own && r.inherited && <span className="diff-mark" title={`Differs: it follows "${r.inherited.value}" (${fromWords(r.inherited)})`}>◆ </span>}{f.name}</span>
              {editing
                ? <ValueBox field={f.name} value={valueOf(g.of, f.name)} choices={f.choices} placeholder={r.inherited ? `${r.inherited.value} (${fromWords(r.inherited)})` : f.about ?? ""} onSave={(v) => setValue(g.of, f.name, v)} />
                : <span>{shownValue({ field: f.name, value: r.value, word: r.word })}{!r.own && r.inherited && <span className="sub"> · {fromWords(r.inherited)}</span>}</span>}
              {editing && (
                <span className="field-extras">
                  {r.own && r.inherited && <button className="link" onClick={() => setParts(g.of, f.name, "", undefined)}>Revert</button>}
                  {f.words?.length ? (
                    <select className="word-box" aria-label={`${f.name} in a word`} value={wordOf(g.of, f.name) ?? ""} onChange={(e) => setParts(g.of, f.name, valueOf(g.of, f.name), e.target.value || undefined)}>
                      <option value="">(a word)</option>
                      {f.words.map((w) => <option key={w} value={w}>{w}</option>)}
                    </select>
                  ) : null}
                  <button className="link hide-toggle" onClick={() => toggleHidden(`${g.of}|${f.name}`)}>{byItem.has(`${g.of}|${f.name}`) ? "Show here" : "Hide here"}</button>
                </span>
              )}
            </div>
            );
          })}
        </details>
      ))}
      {others.map((f) => (
        <div className="field" key={`${f.of}|${f.field}`}>
          <span className="label">{f.field}</span>
          {editing ? <TextBox className="field-box" value={f.value} placeholder="(blank removes it)" onSave={(v) => setValue(f.of, f.field, v)} /> : <span>{f.value}</span>}
        </div>
      ))}
      {(editing ? own : own.filter((o) => valueOf(undefined, o.name))).map((o) => (
        <div className="field" key={`own|${o.name}`}>
          <span className="label">{o.name}</span>
          {editing ? <ValueBox field={o.name} value={valueOf(undefined, o.name)} choices={o.def.choices} placeholder={o.def.about ?? ""} onSave={(v) => setValue(undefined, o.name, v)} /> : <span>{valueOf(undefined, o.name)}</span>}
          {editing && <button className="link" onClick={() => setOpen(o.name)}>Change…</button>}
        </div>
      ))}
      {editing && <div className="buttons"><button onClick={() => setOpen("new")}>+ A field just for this item…</button></div>}
      {open === "new" && <FieldPopup title={`A field just for ${thing.name || "this item"}`} known={knownFields(data.items, thing.world)} asks={{ value: true }} onClose={() => setOpen(null)} onSave={(f, value) => saveOwn(f, value)} />}
      {opened && (
        <FieldPopup title={`${opened.name}, on ${thing.name} only`} start={opened.def} value={valueOf(undefined, opened.name)} asks={{ value: true }} onClose={() => setOpen(null)}
          onSave={(f, value) => saveOwn(f, value, opened.name)} onRemove={() => removeOwn(opened.name)} />
      )}
    </CardFold>
  );
}

// Its other names (§10): language, era, kind of name. Search finds a place by any of them.
// A functional other name (owner, 2 Dec): shown in one tree instead of its name, optionally counting
// there as another kind (County of Averland, a Polity, in "holding").
function OtherNames({ data, thing, editing, change }: { data: AppData; thing: Thing; editing: boolean; change: (p: Partial<Thing>) => void }) {
  const names = thing.otherNames ?? [];
  const [draft, setDraft] = useState<ThingName>({ name: "" });
  if (!editing && names.length === 0) return null;
  const trees = linkKindsIn(data.items, thing.world).filter((k) => k.hierarchy === "one parent");
  const kinds = thingKindsIn(data.items, thing.world);
  const nameOf = (key: string | undefined, list: { key: string; name: string }[]) => list.find((x) => x.key === key)?.name ?? key;
  const describe = (n: ThingName) => [n.shownIn && `shown in ${nameOf(n.shownIn, trees)}${n.asKind ? ` as ${nameOf(n.asKind, kinds)}` : ""}`, n.nameKind, n.language, n.era, n.source].filter(Boolean).join(", ");
  const add = () => {
    if (!draft.name.trim()) return;
    const clean: ThingName = { name: draft.name.trim() };
    for (const k of ["language", "era", "nameKind", "source"] as const) if (draft[k]?.trim()) clean[k] = draft[k]!.trim();
    if (draft.shownIn) (clean.shownIn = draft.shownIn, draft.asKind && (clean.asKind = draft.asKind));
    change({ otherNames: [...names, clean] });
    setDraft({ name: "" });
  };
  return (
    <CardFold card="item" id="names" title="Other names">
      <ul className="plain">
        {names.map((n, i) => (
          <li key={i}>
            <b>{n.name}</b>{describe(n) && <span className="sub"> · {describe(n)}</span>}
            {editing && <button className="link remove-x" aria-label="Remove" onClick={() => change({ otherNames: names.filter((_, j) => j !== i) })}>✕</button>}
          </li>
        ))}
      </ul>
      {editing && (
        <div className="name-add">
          <div className="inline-add">
            <input className="filter" placeholder="Name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} />
            <button disabled={!draft.name.trim()} onClick={add}>Add</button>
          </div>
          <div className="row-fields">
            <input className="filter" placeholder="Kind (common, old…)" value={draft.nameKind ?? ""} onChange={(e) => setDraft({ ...draft, nameKind: e.target.value })} />
            <input className="filter" placeholder="Language" value={draft.language ?? ""} onChange={(e) => setDraft({ ...draft, language: e.target.value })} />
            <input className="filter" placeholder="Era" value={draft.era ?? ""} onChange={(e) => setDraft({ ...draft, era: e.target.value })} />
          </div>
          <div className="row-fields">
            <select value={draft.shownIn ?? ""} onChange={(e) => setDraft({ ...draft, shownIn: e.target.value || undefined })}>
              <option value="">Shown in: nowhere (found by Find)</option>
              {trees.filter((t) => !names.some((n) => n.shownIn === t.key)).map((t) => <option key={t.key} value={t.key}>Shown in: {t.name}</option>)}
            </select>
            {draft.shownIn && (
              <select value={draft.asKind ?? ""} onChange={(e) => setDraft({ ...draft, asKind: e.target.value || undefined })}>
                <option value="">Counts as: its own templates</option>
                {kinds.map((k) => <option key={k.key} value={k.key}>Counts as: {k.name}</option>)}
              </select>
            )}
          </div>
        </div>
      )}
    </CardFold>
  );
}

function splitList(text: string): string[] | undefined {
  const parts = text.split(",").map((t) => t.trim()).filter(Boolean);
  return parts.length ? parts : undefined;
}

// Previous and Next (owner, 8 Dec: "a 'next item' to each item which cycles through the view"): the
// items of the Diagram's view in order (a tree top down), round the ends. Each step takes this card's
// place, so Back goes to where you came from. Not shown for an item that isn't in the view.
function Steps({ data, nav, thing, view }: { data: AppData; nav: Nav; thing: Thing; view: ViewSpec }) {
  const order = viewOrder(data.items, thing.world, view);
  const { before, after, at } = stepsAround(order, thing.key);
  if (!before || !after) return null;
  const nameOf = (key: string) => itemName(data.items, key, "");
  return (
    <nav className="card-steps">
      <button className="link" onClick={() => nav.replace({ name: "place", key: before })}>‹ {nameOf(before)}</button>
      <span className="sub">{at + 1} of {order.length}</span>
      <button className="link" onClick={() => nav.replace({ name: "place", key: after })}>{nameOf(after)} ›</button>
    </nav>
  );
}

// Where an inherited value comes from: "from Person", or "preset Peasant".
function fromWords(v: TemplateValue): string {
  return v.from === "preset" ? `preset ${v.preset}` : `from ${v.by}`;
}

// A preset picked on one of its templates, laid out as a feature preset is (features-viewer.tsx): its
// name and "(Person preset)", its values under it (◆ where it has its own, with Revert), and Detach,
// Remove, Revert all and Edit preset.
function PresetRow({ data, nav, thing, kind, editing, change, setValue }: { data: AppData; nav: Nav; thing: Thing; kind: ThingKind; editing: boolean; change: (p: Partial<Thing>) => void; setValue: (of: string, field: string, v: string) => void }) {
  const name = presetPicked(data.items, thing, kind.key)!;
  const fields = presetFields(data.items, kind.key, name);
  const reads = fields.map((f) => ({ ...f, r: fieldValue(data.items, thing, f.of, f.field) }));
  const own = reads.some((x) => x.r.own);
  const defOf = (of: string, field: string) => (data.items.find((i) => i.key === of) as ThingKind | undefined)?.fields.find((f) => f.name === field);
  const editPreset = () => {
    remember("card-fold|thing-kind|values", true);
    nav.open({ name: "thing-kind", key: kind.key, edit: true });
  };
  return (
    <div className="feature-row">
      <div className="feature-name">
        <b>{name}</b>
        <span className="sub"> ({kind.name} preset)</span>
        {editing && (
          <span className="feature-actions">
            <button className="link" onClick={() => change(pick(detachPreset(data.items, thing, kind.key)))}>Detach</button>
            <button className="link" onClick={() => change({ presets: pickPreset(thing, kind.key, undefined).presets })}>Remove</button>
            {own && <button className="link" onClick={() => change({ fields: revertToPreset(data.items, thing, kind.key).fields })}>Revert all</button>}
            <button className="link" onClick={editPreset}>Edit preset</button>
          </span>
        )}
      </div>
      {reads.map(({ of, field, r }) => (
        <div className="field" key={`${of}|${field}`}>
          <span className="label">{r.own && <span className="diff-mark" title={`Differs: it follows "${r.inherited?.value ?? "blank"}"`}>◆ </span>}{field}</span>
          {editing ? <ValueBox field={field} value={r.value} choices={defOf(of, field)?.choices} placeholder={defOf(of, field)?.about ?? "—"} onSave={(v) => setValue(of, field, v)} /> : <span>{shownValue({ field, value: r.value, word: r.word }) || "—"}</span>}
          {editing && r.own && <button className="link" onClick={() => setValue(of, field, "")}>Revert</button>}
        </div>
      ))}
    </div>
  );
}

// The parts of a changed item that Detach touches.
function pick(t: Thing): Partial<Thing> {
  return { fields: t.fields, presets: t.presets };
}
