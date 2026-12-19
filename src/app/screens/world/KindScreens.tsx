// World → Kinds → one kind of thing, or one kind of link: edited in the app (owner: "all
// configuration in the app"). Design: design/world-structure.md §2 (kinds are world content; their
// fields are offered, not exclusive; several kinds per thing), §3 (each link kind declared once:
// direction, hierarchy, what it expects at each end; the app warns, never blocks).
import { ModelsFold } from "./named-models";
import { travellerModels } from "../../../world/traveller-models";
import { groupsOfKind, kindGroupsOf } from "../../../world/kind-groups";
import { setGroupsOf } from "../../../world/board-groups";
import { MultiPick } from "./multi-pick";
import { ChildCards } from "./child-cards";
import { useEffect, useRef, useState } from "react";
import type { Feature, Item, LinkKind, ThingKind } from "../../../items/items";
import { featuresIn, linkKindsIn, linksIn, newKey, removeThingKind, thingKindsIn, thingsIn } from "../../../world/world";
import { changeLinkField, linkFieldOwner, cloneLinkKind, directionOf, fieldsOffered, flavoursOf, hasKind, kindLine, kindTree, flagsIn, linkKindLine, linkKindAsRead, linkKindIs, linkKindTree, makeMatchingKind, removeLinkKind, setEndsDiffer, setFlavourOf, setLinkFlavourOf, setsTakes, takesSetBy, withoutOwnTakes } from "../../../world/kinds";
import { MisfitList } from "./misfit-list";
import type { AppData } from "../../app-data";
import { differencesOf, firstTree, revertDifference } from "../../../world/places";
import { outOfScope } from "../../../world/views";
import { appliesTo, usualJoin } from "../../../world/features";
import { containerKindsFor, fieldSummary, linkKindStyle, linkTitle, withColoursKept } from "../../../world/links";
import { linkContainersIn } from "./link-lines";
import type { Nav } from "../../App";
import { FieldPopup, FieldRows } from "./field-popup";
import { TemplateValuesFold } from "./template-values-fold";
import { inheritedOnTemplate, renameKindField, setTemplateValue } from "../../../world/template-values";
import { fieldPackagesIn, knownFields, newFieldPackage } from "../../../world/field-lists";
import { shownValue } from "../../../world/kinds";
import { ValueBox } from "./text-box";
import { TextBox, asList } from "./text-box";
import { SELECTED_COLOUR } from "./selected-look";
import { settle, whenMade } from "./pending";
import { useFoldAll } from "./fold-all";
import { CardFold, useCardFolds } from "./card-fold";
import { FeaturesSection } from "./features-viewer";
import { Locked, NavLink, OpenParent, rememberBeforeMade, useCardEdit } from "./card-edit";
import { GroupLookFields } from "./group-look";
import { isGeneric } from "../../../world/generic-items";
import { IconField, joinLook, splitLook } from "./icon-look";
import { thingKindOf, itemName } from "../../../world/lookups";

// A kind being made is its own card from the start, held here and saved only once it has a name
// (owner, 28 Nov: "just have the button go straight to the card … don't create/save unless the name
// box is filled"). Saved, the card carries on as the kind's own.
// `onNamed`: what else happens as a new kind is first saved (a matching kind of item made with it).
function useKindCard<T extends ThingKind | LinkKind>(data: AppData, nav: Nav, kindKey: string | undefined, draft: T | undefined, token?: string, onNamed?: (items: Item[], made: T) => Item[]) {
  const [, setChanged] = useState(0);
  const [local, setLocal] = useState<T | undefined>(draft);
  const saved = kindKey ? (data.items.find((i) => i.key === kindKey) as T | undefined) : undefined;
  const kind = saved ?? local;
  const save = async (items: Item[]) => (await data.setItems(items), setChanged((n) => n + 1));
  // Replaces the kind with `next`: kept here until it has a name, then saved and opened as itself.
  const replace = async (next: T) => {
    if (saved) return save(data.items.map((i) => (i.key === saved.key ? next : i)));
    if (!next.name.trim()) return setLocal(next);
    const key = newKey(data.items, next.world, next.kind, next.name);
    // What was waiting on it (connect two items with this new network type …) runs as it's saved.
    const made = { ...next, key, name: next.name.trim() } as T;
    const withIt = made.kind === "link-kind" ? withColoursKept(data.items, made.world, made as LinkKind) : [...data.items, made];
    rememberBeforeMade(key, data.items);
    await data.setItems(settle(token, onNamed ? onNamed(withIt, made) : withIt, key));
    nav.back();
    nav.open({ name: next.kind === "thing-kind" ? "thing-kind" : "link-kind", key, edit: true });
  };
  const change = async (patch: Partial<T>): Promise<void> => {
    if (kind) await replace({ ...kind, ...patch } as T);
  };
  return { kind, isDraft: !saved, save, change, replace };
}

export function ThingKindScreen({ data, nav, kindKey, draft, token, startEditing }: { data: AppData; nav: Nav; kindKey?: string; draft?: ThingKind; token?: string; startEditing?: boolean }) {
  const folds = useFoldAll(); // the items list's own folds
  const cardFolds = useCardFolds("thing-kind"); // Fold all / Open all: every section, folded to start
  const { kind, isDraft, save, change } = useKindCard(data, nav, kindKey, draft, token);
  const { editing, bar } = useCardEdit(data, isDraft, startEditing, kindKey, () => nav.back());
  if (!kind) return <p className="hint">This item template isn't in the world any more.</p>;
  const used = thingsIn(data.items, kind.world).filter((t) => hasKind(data.items, kind.world, t.kinds, kind.key));
  const inherited = fieldsOffered(data.items, kind.world, kind.key).filter((f) => f.inherited);
  // A template's own value for a field, in line with the field (owner, 11 Dec): its own, else the value
  // it reads from a template above, as the placeholder; ◆ where its own differs from that.
  const valueOf = (of: string, name: string) => {
    const mine = kind.values?.find((v) => v.of === of && v.field === name && !v.copy)?.value ?? "";
    const above = inheritedOnTemplate(data.items, kind, of, name);
    const aboveWords = above ? shownValue({ field: name, value: above.value, word: above.word }) : "";
    return { value: mine, hint: above ? `${aboveWords} (from ${above.by})` : "", diff: above && mine ? `Differs: ${above.by} has "${aboveWords}"` : undefined };
  };
  const putValue = (of: string, name: string, v: string) => save(setTemplateValue(data.items, kind.key, of, name, v));
  const allFlavours = flavoursOf(data.items, kind.world, kind.key);
  const flavours = allFlavours.filter((f) => f.flavourOf === kind.key);
  const below = new Set(flavoursOf(data.items, kind.world, kind.key).map((k) => k.key));
  const parentChoices = kindTree(data.items, kind.world).filter(({ kind: k }) => k.key !== kind.key && !below.has(k.key));
  const nameOf = (key: string) => thingKindsIn(data.items, kind.world).find((k) => k.key === key)?.name ?? key;
  const newItemOf = (key: string, name: string) => nav.open({ name: "new-item", world: kind.world, kind: key, title: `A new ${name}` });
  const setParentKind = async (to: string) => {
    if (isDraft) return change({ flavourOf: to || undefined });
    const result = setFlavourOf(data.items, kind.world, kind.key, to || null);
    if (result.problem) return alert(result.problem);
    await save(result.items);
  };

  return (
    <article className="card" key={cardFolds.epoch}>
      {isDraft && <p className="sub">A new item template: nothing is saved until it has a name.</p>}
      {bar}
      <Locked editing={editing}>
      <div className="place-head">
        <IconField title={`${kind.name || "The template"}'s icon`} look={joinLook(kind.icon, kind.look)} set={(l) => change(splitLook(l))} editing={editing} className="icon-box" />
        <div className="place-title"><TextBox className="name-box" value={kind.name} placeholder="Its name (e.g. City)" onSave={(v) => v && change({ name: v })} /></div>
      </div>
      <TextBox className="filter" value={kind.about ?? ""} placeholder="What it is (one line)" onSave={(v) => change({ about: v || undefined })} />
      {/* Other names (owner, 6 Dec: "known variously as Country, Barony"): Quick add takes any. */}
      <TextBox className="filter" value={(kind.otherNames ?? []).join(", ")} placeholder="Also called (Country, Barony …)" onSave={(v) => change({ otherNames: asList(v) })} />
      <label className="stack">
        <span className="sub">Flavour of</span>
        <select value={kind.flavourOf ?? ""} onChange={(e) => setParentKind(e.target.value)}>
          <option value="">(nothing: a template of its own)</option>
          {parentChoices.map(({ kind: k, depth }) => <option key={k.key} value={k.key}>{"  ".repeat(depth)}{k.name}</option>)}
        </select>
        <OpenParent name={thingKindOf(data.items, kind.flavourOf)?.name} open={() => nav.open({ name: "thing-kind", key: kind.flavourOf! })} />
      </label>
      {/* Generic (owner, 12 Dec: "item templates need the option to become generic stubs"). */}
      <label className="choice"><input type="checkbox" checked={isGeneric(data.items, kind)} onChange={() => change({ generic: isGeneric(data.items, kind) ? (kind.flavourOf && isGenericAbove(data.items, kind) ? false : undefined) : true })} /> <span>Generic: can stand in for an item (what moves, transport: a horse, not Bessie), read through this template's values; never placed or tracked, so any number of journeys can use it at once{kind.generic === undefined && isGeneric(data.items, kind) ? " (from the template it's a flavour of)" : ""}</span></label>
      <label className="choice"><input type="checkbox" checked={!!kind.tucked} onChange={() => change({ tucked: kind.tucked ? undefined : true })} /> <span>Tuck away in Kinds: a generic parent, left out of the lists unless asked (its flavours still show)</span></label>
      </Locked>
      {/* Its groups, several at once (owner, 12 Dec: "allow it to select multiple, add the same to items builds"). */}
      {!isDraft && (editing ? (
        <div className="field">
          <MultiPick label="In groups" options={kindGroupsOf(data.items, kind.world).map((g) => ({ key: g.key, name: g.name }))} none="(none: Kinds → Board makes groups)" chosen={groupsOfKind(data.items, kind.world, kind.key).map((g) => g.key)}
            set={(groups) => save(setGroupsOf(data.items, kind.world, "templates", kind.key, groups))} />
        </div>
      ) : groupsOfKind(data.items, kind.world, kind.key).length > 0 && <p className="sub">In the groups {groupsOfKind(data.items, kind.world, kind.key).map((g) => g.name).join(", ")}.</p>)}
      {flavours.length > 0 && (
        <p className="sub">Its flavours: {flavours.map((f, n) => <span key={f.key}>{n > 0 && ", "}<button className="link" onClick={() => nav.open({ name: "thing-kind", key: f.key })}>{f.name}</button></span>)}</p>
      )}
      {/* Making an item from the template (owner, 11 Dec: "a build a version option … an easy way to build
          an item instance"): it, or one of its flavours. */}
      {!isDraft && (
        <div className="buttons new-from-template">
          <button className="primary" onClick={() => newItemOf(kind.key, kind.name)}>+ New {kind.name}</button>
          {allFlavours.length > 0 && (
            <select value="" aria-label="A new item of one of its flavours" onChange={(e) => e.target.value && newItemOf(e.target.value, nameOf(e.target.value))}>
              <option value="">+ New of a flavour…</option>
              {allFlavours.map((f) => <option key={f.key} value={f.key}>{f.name}</option>)}
            </select>
          )}
        </div>
      )}
      {cardFolds.controls}
      <CardFold card="thing-kind" id="formatting" title="Formatting" locked={!editing}>
        <div className="sub field-group">Item</div>
        <div className="field">
          <span className="label">Icon</span>
          <IconField title={`${kind.name || "The template"}'s icon`} look={joinLook(kind.icon, kind.look)} set={(l) => change(splitLook(l))} editing={editing} />
        </div>
        <p className="sub">Every item from this template shows it, unless the item has its own.</p>
      </CardFold>
      <CardFold card="thing-kind" id="fields" title="Fields offered" startOpen={isDraft} locked={!editing}>
      {inherited.map((f) => {
        // Hidden here or by a template between (owner, 6 Dec: "drop or hide fields that don't apply").
        const id = `${f.of}|${f.field.name}`;
        const mine = !!kind.fieldsHidden?.includes(id);
        const hiddenHere = (kind.fieldsHidden ?? []).filter((h) => h !== id);
        return (
          <div className={"field kind-field inherited" + (f.hidden ? " hidden-field" : "")} key={id}>
            <span className="label">{f.field.name}</span>
            <span className="sub">from {nameOf(f.of)}{f.hidden ? (mine ? " · ◆ hidden here" : " · hidden above") : ""}</span>
            {(mine || !f.hidden) && <button className="link" onClick={() => change({ fieldsHidden: mine ? (hiddenHere.length ? hiddenHere : undefined) : [...hiddenHere, id] })}>{mine ? "Show here" : "Hide here"}</button>}
            {!isDraft && !f.hidden && <InheritedValue field={f.field} got={valueOf(f.of, f.field.name)} editing={editing} put={(v) => putValue(f.of, f.field.name, v)} />}
          </div>
        );
      })}
      <p className="sub">Every {kind.name.toLowerCase()} is offered these; any item can still have fields of its own.</p>
      <FieldRows fields={kind.fields} set={(fields) => change({ fields })} asks={{}} what={kind.name || "this template"} locked={!editing}
        renamed={(fields, from, to) => (isDraft ? change({ fields }) : save(renameKindField(data.items.map((i) => (i.key === kind.key ? { ...kind, fields } : i)), kind.key, from, to)))}
        known={knownFields(data.items, kind.world)} packages={fieldPackagesIn(data.items, kind.world)}
        values={isDraft ? undefined : { get: (name) => valueOf(kind.key, name), put: (name, v) => putValue(kind.key, name, v), label: "Value on the template" }}
        saveWithValue={(fields, from, name, v) => {
          const withFields = data.items.map((i) => (i.key === kind.key ? { ...kind, fields } : i));
          const renamedItems = from ? renameKindField(withFields, kind.key, from, name) : withFields;
          return save(setTemplateValue(renamedItems, kind.key, kind.key, name, v));
        }} />
      {!isDraft && editing && kind.fields.length > 0 && (
        <div className="buttons">
          <button className="link" onClick={async () => {
            const name = prompt("The new field package's name", `${kind.name} fields`);
            if (!name?.trim()) return;
            const made = newFieldPackage(data.items, kind.world, name.trim(), kind.fields);
            await save([...data.items, made]);
            nav.open({ name: "field-package", key: made.key });
          }}>Make a field package from these</button>
        </div>
      )}
      </CardFold>
      {!isDraft && <TemplateValuesFold data={data} kind={kind} editing={editing} save={save} />}
      {/* A kind is a template (owner, 5 Dec): the same features viewer as an item's, its features
          reaching its items and flavours. The kind card is always open for editing. */}
      {!isDraft && <FeaturesSection data={data} nav={nav} holder={kind} editing={editing} save={save} card="thing-kind" />}
      {!isDraft && <TakesFold data={data} kind={kind} change={change} editing={editing} />}
      {!isDraft && <TemplateNetworksFold data={data} kind={kind} change={change} editing={editing} />}
      {/* The models its items bring when they move (owner, 15 Dec: race is a kind). */}
      {!isDraft && <ModelsFold data={data} world={kind.world} card="thing-kind" holder={kind} editing={editing} change={(next) => change({ models: next.models })} roles={["during", "afterwards"]}
        about="The models its items bring when they move (a race's weariness, say): on any event one of them moves in, each is used for its variable over the event's package and template (the event's own choice still wins: World → Settings sets the order). An item's own win; then this template's, then those it's a flavour of."
        inherited={kind.flavourOf ? travellerModels(data.items, kind.flavourOf) : []} />}
      <CardFold card="thing-kind" id="items" title={`Items from this template (${used.length})`}>
      <p className="sub">{folds.controls}</p>
      {/* Split: this kind itself, then each flavour (any depth), each folding (owner, 26 Nov). */}
      {[{ key: kind.key, name: `${kind.name} itself`, list: used.filter((t) => t.kinds.includes(kind.key)) }, ...allFlavours.map((f) => ({ key: f.key, name: f.name, list: used.filter((t) => t.kinds.includes(f.key) && !t.kinds.includes(kind.key)) }))]
        .filter((g) => g.list.length > 0 || g.key === kind.key)
        .map((g) => (
          <details key={`${g.key}|${folds.epoch}`} className="fold" open={folds.openFor(g.key === kind.key)}>
            <summary>{g.name} ({g.list.length})</summary>
            <ul className="plain">
              {g.list.map((t) => <li key={t.key}><button className="link" onClick={() => nav.open({ name: "place", key: t.key })}>{t.name}</button></li>)}
            </ul>
            {!isDraft && <button className="link" onClick={() => newItemOf(g.key, g.key === kind.key ? kind.name : g.name)}>+ New {g.key === kind.key ? kind.name : g.name}</button>}
          </details>
        ))}
      </CardFold>
      {!isDraft && <ChildCards data={data} nav={nav} holder={kind.key} card="thing-kind" />}
      {editing && <div className="buttons">
        <button className="danger" onClick={async () => {
          const only = used.filter((t) => t.kinds.length === 1 && t.kinds[0] === kind.key).length;
          if (only) return alert(`${only} item${only === 1 ? " has" : "s have"} no other item template than ${kind.name}: every item needs one, so give ${only === 1 ? "it" : "them"} another first.`);
          if (!confirm(`Remove the item template ${kind.name}?${used.length ? ` ${used.length} item${used.length > 1 ? "s" : ""} lose it; their fields stay as their own.` : ""}`)) return;
          await data.setItems(removeThingKind(data.items, kind.key));
          nav.back();
        }}>Remove this item template</button>
      </div>}
    </article>
  );
}

export function LinkKindScreen({ data, nav, kindKey, draft, token, startEditing }: { data: AppData; nav: Nav; kindKey?: string; draft?: LinkKind; token?: string; startEditing?: boolean }) {
  // A new network type or link container kind makes a matching kind of item (ticked to start with), once
  // its card is left (owner, 1 Dec: "wait until the card is left … the fields should be exported as
  // well"), so the fields set on the card come across. Until then the tick can be taken off.
  const [matching, setMatching] = useState(true);
  const withMatching = (items: Item[], made: LinkKind): Item[] => {
    if (matching && (made.hierarchy === "none" || made.hierarchy === "links")) matchOnLeaving.add(made.key);
    return items;
  };
  const { kind, isDraft, save, change, replace } = useKindCard(data, nav, kindKey, draft, token, withMatching);
  const { editing, bar } = useCardEdit(data, isDraft, startEditing, kindKey, () => nav.back());
  useMatchOnLeaving(data, kindKey);
  const [, setTicked] = useState(0);
  const cardFolds = useCardFolds("link-kind"); // Fold all / Open all: every section, folded to start
  if (!kind) return <p className="hint">This item template isn't in the world any more.</p>;
  const thingKinds = kindTree(data.items, kind.world); // flavours after their kind
  const count = linksIn(data.items, kind.world).filter((l) => l.linkKind === kind.key).length;
  const isTree = firstTree(data.items, kind.world) === kind.key; // first in the order: shown first
  // A flavour takes what its nearest parent that sets it takes, until it sets its own (owner, 6 Dec):
  // shown here as that parent's, and the first change copies them in before changing.
  const takesFrom = kind.flavourOf && !setsTakes(kind) ? takesSetBy(data.items, kind.flavourOf) : undefined;
  const takes = takesFrom ?? kind;
  const inherited = takesFrom ? { scope: takesFrom.scope, endsDiffer: takesFrom.endsDiffer, expectsFrom: takesFrom.expectsFrom, expectsTo: takesFrom.expectsTo, exclude: takesFrom.exclude } : {};
  const parentTakes = kind.flavourOf && setsTakes(kind) ? takesSetBy(data.items, kind.flavourOf) : undefined;
  const strict = (kind.strictness ?? (kind.flavourOf ? linkKindAsRead(data.items, kind.flavourOf)?.strictness : undefined) ?? "strict") === "strict";
  const isConnection = kind.hierarchy === "none";
  const isLinkContainer = kind.hierarchy === "links";
  const connectionKinds = linkKindsIn(data.items, kind.world).filter((k) => k.hierarchy === "none");
  // Ticking a network type to hold: its matching kind of item is ticked to hold it too, while nothing
  // holds it yet (owner, 1 Dec: "should then default to the matching items"); untick either freely.
  const holdsToggled = (container: LinkKind, network: LinkKind): Partial<LinkKind> => {
    const on = !(container.expectsFrom ?? []).includes(network.key);
    const expectsFrom = toggle(container.expectsFrom, network.key);
    const match = network.itemKind && thingKinds.some((t) => t.kind.key === network.itemKind) ? network.itemKind : undefined;
    // Only while nothing holds it yet (owner, 1 Dec: TradeRoute, held by TradeRoute, doesn't also get River and Road).
    const expectsTo = on && match && (container.expectsTo ?? []).length === 0 ? [match] : container.expectsTo;
    return { endsDiffer: true, expectsFrom, expectsTo };
  };
  const toggle = (list: string[] | undefined, key: string) => {
    const now = list ?? [];
    const next = now.includes(key) ? now.filter((k) => k !== key) : [...now, key];
    return next.length ? next : undefined;
  };

  return (
    <article className="card" key={cardFolds.epoch}>
      {/* Before the name: naming saves it. */}
      {(kind.hierarchy === "none" || kind.hierarchy === "links") && (isDraft || matchOnLeaving.has(kind.key)) && (
        <label className="choice">
          <input type="checkbox" checked={isDraft ? matching : matchOnLeaving.has(kind.key)} onChange={() => (isDraft ? setMatching(!matching) : (matchOnLeaving.delete(kind.key), setTicked((n) => n + 1)))} />{" "}
          Also make a matching item template{kind.hierarchy === "links" ? ", to hold it" : ", with its fields"}, when you leave this card (named the same; an existing item template of that name is used instead)
        </label>
      )}
      {bar}
      <Locked editing={editing}>
      <TextBox className="name-box" value={kind.name} placeholder={`Its name (${kindExample(kind)})`} onSave={(v) => v && change({ name: v })} />
      {isDraft && <p className="sub">Nothing is saved until it has a name.</p>}
      <TextBox className="filter" value={kind.about ?? ""} placeholder="What it means (one line)" onSave={(v) => change({ about: v || undefined })} />
      <div className="field">
        <span className="label">Read backwards</span>
        <TextBox className="field-box" value={kind.reverseName ?? ""} placeholder={`e.g. "holds" for "in"`} onSave={(v) => change({ reverseName: v || undefined })} />
      </div>
      {/* A network type can be a flavour of another (owner, 1 Dec): its parent's fields, look and rules
          unless set here; whatever holds or shows its parent holds or shows it. */}
      {isConnection && (
        <div className="field">
          <span className="label">Flavour of</span>
          <select value={kind.flavourOf ?? ""} onChange={async (e) => {
            const parent = data.items.find((i): i is LinkKind => i.kind === "link-kind" && i.key === e.target.value);
            if (isDraft) return change(parent ? { flavourOf: parent.key, direction: undefined, colour: undefined } : { flavourOf: undefined, direction: directionOf(data.items, kind.flavourOf ?? "") });
            const result = setLinkFlavourOf(data.items, kind.key, e.target.value || null);
            if (result.problem) return alert(result.problem);
            await save(result.items);
          }}>
            <option value="">(none: a type of its own)</option>
            {linkKindTree(data.items, kind.world, "none").filter((t) => t.kind.key !== kind.key && !linkKindIs(data.items, t.kind.key, kind.key)).map((t) => (
              <option key={t.kind.key} value={t.kind.key}>{"\u00a0\u00a0".repeat(t.depth)}{t.kind.name}</option>
            ))}
          </select>
          <OpenParent name={kind.flavourOf ? data.items.find((i) => i.key === kind.flavourOf)?.name : undefined} open={() => nav.open({ name: "link-kind", key: kind.flavourOf! })} />
        </div>
      )}
      {kind.flavourOf && isConnection && (() => {
        const inherited = (linkKindAsRead(data.items, kind.flavourOf)?.fields ?? []).map((f) => f.name);
        return <p className="sub">It has {itemName(data.items, kind.flavourOf, "its parent")}'s fields{inherited.length ? ` (${inherited.join(", ")})` : ""} as well as its own, and draws and takes as it does unless set here.</p>;
      })()}
      {/* Only a connection runs one way or both; containers are always one way (owner, 27 Nov). A flavour
          follows its parent's: it's under Derived settings instead (owner, 6 Dec). */}
      {isConnection && !(kind.flavourOf && !isDraft) && (
        <div className="field">
          <span className="label">Direction</span>
          <select value={kind.direction ?? "one-way"} onChange={(e) => change({ direction: e.target.value as LinkKind["direction"] })}>
            <option value="one-way">one way (serves, rules)</option>
            <option value="both ways">both ways (allied, feud)</option>
          </select>
        </div>
      )}
      {/* What it is, set when it was made (owner, 28 Nov: the switch was redundant). */}
      <p className="sub">{isConnection ? "A network type: its connectors join two items." : kind.hierarchy === "one parent" ? "A tree: one container at a time." : kind.hierarchy === "several parents" ? "A group: many at once, no loops." : "A link container: an item that holds connectors (a road made of its stretches, a border, a trade route)."}</p>
      {cardFolds.controls}
      {/* What its links carry, and how they're drawn (owner, 27 Nov): connections only. */}
      {isConnection && kind.flavourOf && !isDraft && <DerivedSettings data={data} kind={kind} change={change} save={save} />}
      {isConnection && <LinkFields data={data} nav={nav} kind={kind} change={change} save={save} isDraft={isDraft || matchOnLeaving.has(kind.key)} />}
      {isConnection && !isDraft && <MatchingItemKind data={data} nav={nav} kind={kind} change={change} save={save} />}
      {isConnection && !isDraft && <ConnectorFeaturesFold data={data} kind={kind} change={change} />}
      {isConnection ? (
        <DrawnAs data={data} kind={kind} change={change} />
      ) : (
        <CardFold card="link-kind" id="diagram" title="Formatting">
          <div className="sub field-group">Diagram</div>
          <p className="sub">
            {kind.hierarchy === "one parent" ? "Drawn as a tree: branches on the Diagram." : kind.hierarchy === "several parents" ? "Drawn as groups: a frame round each group's members on the Diagram (Show: Group), outlines elsewhere. These are the defaults for every group of this kind; the Diagram's Look ▾ changes them for its view." : "Drawn as a band under its connectors, with its name, on the Diagram (Layers ▾ → Made of links)."}
          </p>
          {kind.hierarchy === "one parent" && <SelectedLook kind={kind} change={change} />}
          {kind.hierarchy === "several parents" && <GroupLookSettings kind={kind} change={change} />}
        </CardFold>
      )}
      <CardFold card="link-kind" id="does" title="What this does here">
        <ul className="plain does">{whatItDoes(kind, wayOf(data.items, kind), isTree).map((line) => <li key={line}>{line}</li>)}</ul>
      </CardFold>
      <CardFold card="link-kind" id="takes" title="What it takes">
      <nav className="segments small">
        <button className={strict ? "on" : ""} onClick={() => change({ strictness: undefined })}>Strict</button>
        <button className={!strict ? "on" : ""} onClick={() => change({ strictness: "warn" })}>Warn only</button>
      </nav>
      <p className="sub">
        {strict ? "Strict: an item that doesn't fit isn't offered and can't be put in." : "Warn only: anything can be put in; what doesn't fit is flagged (the Diagram's ⚠ button)."} An item template's flavours count too, even ones added later; the nearest template decides, so a flavour can be put back after its template is left out.
      </p>
      {kind.hierarchy !== "links" && (
        <>
          <div className="sub field-group">New items made in its view on the Diagram</div>
          <nav className="segments small">
            <button className={kind.newItems !== "any" ? "on" : ""} onClick={() => change({ newItems: undefined })}>Only templates it takes</button>
            <button className={kind.newItems === "any" ? "on" : ""} onClick={() => change({ newItems: "any" })}>Any template</button>
          </nav>
        </>
      )}
      {/* A link container: the connections it holds, and the items that hold them (owner, 27 Nov: "uses
          the ends space to talk to the link types it can hold"). */}
      {isLinkContainer ? (
        <>
          <div className="kind-chips">
            <div className="sub">Holds these network types · Nothing ticked: any.</div>
            <div className="chips">
              {connectionKinds.map((k) => <button key={k.key} className={kind.expectsFrom?.includes(k.key) ? "on" : ""} onClick={() => change(holdsToggled(kind, k))}>{k.name}</button>)}
            </div>
            {/* New ones straight from here (owner, 1 Dec), ticked once named. */}
            {!isDraft && <button className="link" onClick={() => nav.open({ name: "new-kind", world: kind.world, what: "none", token: whenMade((items, key) => items.map((i) => (i.key === kind.key && i.kind === "link-kind" ? { ...i, endsDiffer: true, expectsFrom: [...(i.expectsFrom ?? []), key] } : i))) })}>+ New network type</button>}
          </div>
          <KindChips label="Held by these item templates" hint="Nothing ticked: any item not left out. While nothing is ticked here, ticking a network type that has a matching item template ticks that template here." kinds={thingKinds} on={kind.expectsTo} onToggle={(k) => change({ endsDiffer: true, expectsTo: toggle(kind.expectsTo, k) })} />
          {!isDraft && <button className="link" onClick={() => nav.open({ name: "new-kind", world: kind.world, what: "item", token: whenMade((items, key) => items.map((i) => (i.key === kind.key && i.kind === "link-kind" ? { ...i, endsDiffer: true, expectsTo: [...(i.expectsTo ?? []), key] } : i))) })}>+ New item type</button>}
          <KindChips label="Leaves out" hint="Their flavours too, unless ticked to take." kinds={thingKinds} on={kind.exclude} onToggle={(k) => change({ exclude: toggle(kind.exclude, k) })} />
        </>
      ) : (
        <>
      {/* One list for both ends, or one per end: never both (owner, 26 Nov). */}
      {kind.flavourOf && (!setsTakes(kind) ? (
        takesFrom ? 
        <p className="sub">As {takesFrom.name}{takesFrom.key === kind.flavourOf ? "" : ` (through ${itemName(data.items, kind.flavourOf, "its parent")})`}: a change here gives {kind.name || "it"} its own.</p>
        : <p className="sub">As its parents: nothing set, so anything. A change here gives {kind.name || "it"} its own.</p>
      ) : (
        <p className="sub">
          Its own.{" "}
          <button className="link" onClick={() => (isDraft ? replace({ ...kind, scope: undefined, endsDiffer: undefined, expectsFrom: undefined, expectsTo: undefined, exclude: undefined }) : save(withoutOwnTakes(data.items, kind.key)))}>
            Take {parentTakes?.name ?? itemName(data.items, kind.flavourOf, "its parent")}'s instead
          </button>
        </p>
      ))}
      <nav className="segments small">
        <button className={!takes.endsDiffer ? "on" : ""} onClick={() => replace(setEndsDiffer({ ...kind, ...inherited }, false))}>Same at both ends</button>
        <button className={takes.endsDiffer ? "on" : ""} onClick={() => replace(setEndsDiffer({ ...kind, ...inherited }, true))}>Ends differ</button>
      </nav>
      {takes.endsDiffer ? (
        <>
          <KindChips label={kind.hierarchy === "none" ? "From takes" : "Inside takes"} hint="Nothing ticked: every item template not left out." kinds={thingKinds} on={takes.expectsFrom} onToggle={(k) => change({ ...inherited, expectsFrom: toggle(takes.expectsFrom, k) })} />
          <KindChips label={kind.hierarchy === "none" ? "To takes" : "Container takes"} hint="Nothing ticked: every item template not left out." kinds={thingKinds} on={takes.expectsTo} onToggle={(k) => change({ ...inherited, expectsTo: toggle(takes.expectsTo, k) })} />
        </>
      ) : (
        <KindChips label="Takes" hint="Nothing ticked: every item template not left out." kinds={thingKinds} on={takes.scope} onToggle={(k) => change({ ...inherited, scope: toggle(takes.scope, k) })} />
      )}
      <KindChips label="Leaves out (both ends)" hint="Their flavours too, unless ticked to take." kinds={thingKinds} on={takes.exclude} onToggle={(k) => change({ ...inherited, exclude: toggle(takes.exclude, k) })} />
        </>
      )}
      </CardFold>
      </Locked>
      {isLinkContainer && <LinkContainersOf data={data} nav={nav} kind={kind} />}
      {(kind.hierarchy === "one parent" || kind.hierarchy === "none") && !isDraft && (
        <CardFold card="link-kind" id="scope" title="Scope">
          {/* Scope (owner, 28 Nov: "loose" is now "out of scope"). */}
          <p className="sub">
            {kind.hierarchy === "none"
              ? `In scope: the items with a connector of this type. ${outOfScope(data.items, kind.world, "network", [kind.key]).length} more it would join are out of scope: on the Diagram (Show → Network, then this), the Out of scope panel brings them into the workspace to be connected.`
              : `In scope: the items in this tree, and ${(kind.inScope ?? []).length} brought in at the top. ${outOfScope(data.items, kind.world, "tree", [kind.key]).length} more it would take are out of scope: the Diagram's Out of scope panel brings them in (dragged onto a box, inside it; elsewhere, at the top).`}
          </p>
        </CardFold>
      )}
      {kind.basedOn && !isDraft && <FollowsSection data={data} nav={nav} kind={kind} save={save} editing={editing} />}
      <CardFold card="link-kind" id="links" title={`Its links (${count})`} show={!isLinkContainer || count > 0}>
      {count > 0 && (
        <ul className="list">
          {linksIn(data.items, kind.world).filter((l) => l.linkKind === kind.key).map((l) => (
            <li key={l.key}>
              <button onClick={() => nav.open({ name: "link", key: l.key })}>
                <span className="title">{linkTitle(data.items, l)}</span>
                {(l.fields?.length || l.start || l.end) && <span className="sub">{[fieldSummary(data.items, l), [l.start, l.end].filter(Boolean).join("–")].filter(Boolean).join(" · ")}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {/* Links that no longer fit, after a change to what it takes: flagged, strict or warn. */}
      <MisfitList data={data} nav={nav} misfits={flagsIn(data.items, kind.world).filter((m) => m.link?.linkKind === kind.key)} save={save} />
      </CardFold>
      {!isDraft && <ChildCards data={data} nav={nav} holder={kind.key} card="link-kind" />}
      <div className="buttons">
        <button onClick={async () => {
          const name = prompt("Name for the copy:", `${kind.name} (copy)`);
          if (!name) return;
          // Its links too, between the same items, if wanted (owner, 2 Dec: copy a tree into a new one).
          // A tree can be derived instead: it follows this one, storing only where it differs (owner, 2 Dec).
          const derive = kind.hierarchy === "one parent" && confirm(`Derive it: it follows ${kind.name}, and changes made in it stay in it? (Cancel: an independent copy.)`);
          const withLinks = !derive && count > 0 && confirm(`Copy its ${count} link${count === 1 ? "" : "s"} too, between the same items? (Cancel: its settings only.)`);
          const result = cloneLinkKind(data.items, kind.world, kind.key, name, withLinks ? "all" : "none", derive);
          if (result.problem) return alert(result.problem);
          await data.setItems(result.items);
          nav.open({ name: "link-kind", key: result.key! });
        }}>Copy this link kind…</button>
        {editing && <button className="danger" onClick={async () => {
          if (!confirm(`Remove the link kind ${kind.name}?${count ? ` Its ${count} link${count === 1 ? "" : "s"} go too.` : ""}${isTree ? " It's the first tree in the order: the next one takes its place." : ""}`)) return;
          await data.setItems(removeLinkKind(data.items, kind.world, kind.key));
          nav.back();
        }}>Remove this link kind</button>}
      </div>
    </article>
  );
}

// How this kind's groups' frames are drawn on the Diagram (owner, 30 Nov: one template per kind; was
// on each group's card). The Diagram's Look menu can change it for its view.
function GroupLookSettings({ kind, change }: { kind: LinkKind; change: (patch: Partial<LinkKind>) => Promise<void> }) {
  return <GroupLookFields value={kind.groupLook} onChange={(groupLook) => change({ groupLook })} />;
}

// How a selected box is marked on the Diagram when this tree or network is shown (owner, 28 Nov):
// border colour and style, and whether it's filled with a tint of the colour. A network type's is its
// own colour unless changed here (owner, 30 Nov), with a way back to it.
function SelectedLook({ kind, change, own }: { kind: LinkKind; change: (patch: Partial<LinkKind>) => Promise<void>; own?: string }) {
  const changed = !!kind.selectedColour || !!kind.selectedLine || kind.selectedFill === false;
  return (
    <>
      <div className="sub field-group">Selected items on its diagram</div>
      <p className="sub">A selected box is bordered{own ? " in the network's colour" : ""} and filled with a tint of it, unless changed here.</p>
      <label className="colour-row">
        <span className="sub">Border colour</span>
        <input type="color" value={kind.selectedColour ?? own ?? SELECTED_COLOUR} onChange={(e) => change({ selectedColour: e.target.value })} />
      </label>
      <div className="field">
        <span className="label">Border</span>
        <select value={kind.selectedLine ?? "solid"} onChange={(e) => change({ selectedLine: e.target.value === "solid" ? undefined : (e.target.value as LinkKind["selectedLine"]) })}>
          <option value="solid">Solid</option>
          <option value="dashed">Dashed</option>
          <option value="dotted">Dotted</option>
        </select>
      </div>
      <label className="choice"><input type="checkbox" checked={kind.selectedFill !== false} onChange={() => change({ selectedFill: kind.selectedFill === false ? undefined : false })} /> Highlighted (filled with a tint)</label>
      {changed && <div className="buttons"><button onClick={() => change({ selectedColour: undefined, selectedLine: undefined, selectedFill: undefined })}>{own ? "Back to the network's own look" : "Back to the default look"}</button></div>}
    </>
  );
}

// The fields its links carry (owner, 27 Nov: "links may carry multiple values … asymmetrical"): each
// the same both ways (distance) or kept each way (speed: uphill and down). Swipe one left to remove
// it from the kind; values already on links stay, as fields of their own.
function LinkFields({ data, nav, kind, change, save, isDraft }: { data: AppData; nav: Nav; kind: LinkKind; change: (patch: Partial<LinkKind>) => Promise<void>; save: (items: Item[]) => Promise<void>; isDraft?: boolean }) {
  const fields = kind.fields ?? [];
  // A flavour's fields from above: rows, each changed where it's defined (owner, 12 Dec: they came up
  // "as hard coded").
  const [aboveOpen, setAboveOpen] = useState<string | null>(null);
  const above = kind.flavourOf ? (linkKindAsRead(data.items, kind.flavourOf)?.fields ?? []) : [];
  const ownerOf = (name: string) => (kind.flavourOf ? linkFieldOwner(data.items, kind.flavourOf, name) : undefined);
  const set = (next: LinkKind["fields"]) => change({ fields: next && next.length ? next : undefined });
  // Laid out as a kind of item's fields (owner, 1 Dec: "up front … so those values can also transfer"),
  // each opening the one field pop-up (owner, 8 Dec), with each way and measures position.
  return (
    <CardFold card="link-kind" id="carries" title="What its connectors carry" startOpen={isDraft}>
      {fields.length === 0 && <p className="sub">Nothing yet. Add a field (distance, loyalty, toll); tick "each way" for one that differs by direction (speed uphill and down), and "measures position" for those a place along it is measured by (length, elevation: any number; none ticked: any field kept the same both ways). A matching item template gets these, with their hints and allowed values.</p>}
      {above.map((f) => (
        <div className="field kind-field inherited" key={f.name}>
          <span className="label">{f.name}</span>
          <span className="sub">from {ownerOf(f.name)?.name ?? "above"}{f.byDirection ? " · each way" : ""}{f.measures ? " · measures position" : ""}</span>
          <button className="link" onClick={() => setAboveOpen(f.name)}>Change…</button>
          {ownerOf(f.name) && <NavLink onClick={() => nav.open({ name: "link-kind", key: ownerOf(f.name)!.key })}>Open {ownerOf(f.name)!.name}</NavLink>}
        </div>
      ))}
      <FieldRows fields={fields} set={(next) => set(next)} asks={{ names: false, eachWay: true, measures: true }} what={kind.name || "this network type"}
        known={knownFields(data.items, kind.world)} packages={fieldPackagesIn(data.items, kind.world)} />
      {aboveOpen && (() => {
        const owner = ownerOf(aboveOpen);
        const def = owner?.fields?.find((x) => x.name === aboveOpen);
        if (!owner || !def) return null;
        return (
          <FieldPopup title={`${aboveOpen}, on ${owner.name}: it and its flavours`} start={def} asks={{ names: false, eachWay: true, measures: true }} onClose={() => setAboveOpen(null)}
            taken={(owner.fields ?? []).map((x) => x.name).filter((n) => n !== aboveOpen)}
            onSave={async (next) => { await save(changeLinkField(data.items, owner.key, aboveOpen, { ...def, ...next })); setAboveOpen(null); }} />
        );
      })()}
    </CardFold>
  );
}

// New kinds waiting for their matching kind of item until their card is left (owner, 1 Dec).
const matchOnLeaving = new Set<string>();
const openCards = new Map<string, number>();

// When this kind's card is left (not just redrawn), its matching kind of item is made, if still ticked.
function useMatchOnLeaving(data: AppData, kindKey: string | undefined) {
  const latest = useRef(data);
  latest.current = data;
  useEffect(() => {
    if (!kindKey) return;
    openCards.set(kindKey, (openCards.get(kindKey) ?? 0) + 1);
    return () => {
      openCards.set(kindKey, (openCards.get(kindKey) ?? 1) - 1);
      setTimeout(() => {
        if ((openCards.get(kindKey) ?? 0) > 0 || !matchOnLeaving.has(kindKey)) return;
        matchOnLeaving.delete(kindKey);
        const d = latest.current;
        const world = d.items.find((i) => i.key === kindKey && i.kind === "link-kind") as LinkKind | undefined;
        if (world) void d.setItems(makeMatchingKind(d.items, world.world, kindKey).items);
      }, 0);
    };
  }, [kindKey]);
}

// A network type's matching kind of item (owner, 1 Dec): Road for road, made from here; link
// containers holding this network type then default to being held by it.
function MatchingItemKind({ data, nav, kind, change, save }: { data: AppData; nav: Nav; kind: LinkKind; change: (patch: Partial<LinkKind>) => Promise<void>; save: (items: Item[]) => Promise<void> }) {
  const kinds = thingKindsIn(data.items, kind.world);
  const match = kinds.find((k) => k.key === kind.itemKind);
  return (
    <CardFold card="link-kind" id="item-kind" title="Matching item template">
      <p className="sub">The item template that holds these connectors as a whole (a Road item made of road stretches). A link container kind that holds {kind.name} is held by it unless you change that.</p>
      <div className="field">
        <span className="label">Kind</span>
        <select value={kind.itemKind ?? ""} onChange={(e) => change({ itemKind: e.target.value || undefined })}>
          <option value="">(none)</option>
          {kinds.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
        </select>
      </div>
      {match ? (
        <NavLink onClick={() => nav.open({ name: "thing-kind", key: match.key })}>Open {match.name}</NavLink>
      ) : (
        <button className="link" onClick={async () => {
          await save(makeMatchingKind(data.items, kind.world, kind.key).items);
        }}>+ Make a matching item template ("{kind.name.charAt(0).toUpperCase() + kind.name.slice(1)}")</button>
      )}
    </CardFold>
  );
}

// How links of this kind are drawn on the Diagram: colour, line, arrows (one way). A link can
// override the colour and line on its own card.
function DrawnAs({ data, kind, change }: { data: AppData; kind: LinkKind; change: (patch: Partial<LinkKind>) => Promise<void> }) {
  const style = linkKindStyle(data.items, kind.world, kind);
  return (
    <CardFold card="link-kind" id="diagram" title="Formatting">
      {/* All formatting together (owner, 1 Dec): the connectors themselves, then on the Diagram. */}
      <div className="sub field-group">Connectors</div>
      <label className="colour-row">
        <span className="sub">Colour</span>
        <input type="color" value={style.colour} onChange={(e) => change({ colour: e.target.value })} />
        {kind.colour && <button className="link" onClick={() => change({ colour: undefined })}>Use the default</button>}
      </label>
      <div className="field">
        <span className="label">Line</span>
        <select value={kind.line ?? "solid"} onChange={(e) => change({ line: e.target.value === "solid" ? undefined : (e.target.value as LinkKind["line"]) })}>
          <option value="solid">Solid</option>
          <option value="dashed">Dashed</option>
          <option value="dotted">Dotted</option>
        </select>
      </div>
      <div className="field">
        <span className="label">Ends</span>
        <select value={kind.ends ?? "edge"} onChange={(e) => change({ ends: e.target.value === "edge" ? undefined : "side" })}>
          <option value="edge">Anywhere on a box's edge</option>
          <option value="side">The middle of a side</option>
        </select>
      </div>
      <div className="field">
        <span className="label">Shape</span>
        <select value={kind.curve ?? "curved"} onChange={(e) => change({ curve: e.target.value === "curved" ? undefined : "straight" })}>
          <option value="curved">Curved</option>
          <option value="straight">Straight</option>
        </select>
      </div>
      {wayOf(data.items, kind) === "one-way" && (
        <label className="choice"><input type="checkbox" checked={kind.arrows !== false} onChange={() => change({ arrows: kind.arrows === false ? undefined : false })} /> An arrow on each connector, pointing from → to</label>
      )}
      <div className="sub field-group">Diagram</div>
      <SelectedLook kind={kind} change={change} own={style.colour} />
    </CardFold>
  );
}

// The items holding links under a link container kind, each with how many.
function LinkContainersOf({ data, nav, kind }: { data: AppData; nav: Nav; kind: LinkKind }) {
  const holding = linkContainersIn(data.items, kind.world)
    .map((t) => ({ t, links: linksIn(data.items, kind.world).filter((l) => l.partOf?.includes(t.key) && containerKindsFor(data.items, kind.world, l.linkKind, t.key).some((k) => k.key === kind.key)) }))
    .filter((r) => r.links.length > 0);
  return (
    <CardFold card="link-kind" id="holding" title={`Items of this kind (${holding.length})`}>
      {holding.length === 0 && <p className="sub">None yet: on a link's card, Part of puts it in one, or makes a new one.</p>}
      <ul className="list">
        {holding.map(({ t, links }) => (
          <li key={t.key}>
            <button onClick={() => nav.open({ name: "place", key: t.key })}>
              <span className="title">{t.name}</span>
              <span className="sub">{links.length} link{links.length === 1 ? "" : "s"}</span>
            </button>
          </li>
        ))}
      </ul>
    </CardFold>
  );
}

// A row of kinds to tick, flavours indented after their kind.
function KindChips({ label, hint, kinds, on, onToggle }: { label: string; hint?: string; kinds: { kind: ThingKind; depth: number }[]; on: string[] | undefined; onToggle: (key: string) => void }) {
  return (
    <div className="kind-chips">
      <div className="sub">{label}{hint ? ` · ${hint}` : ""}</div>
      <div className="chips">
        {kinds.map(({ kind: k, depth }) => (
          <button key={k.key} className={on?.includes(k.key) ? "on" : ""} onClick={() => onToggle(k.key)}>{depth > 0 ? "↳ " : ""}{k.icon} {k.name}</button>
        ))}
      </div>
    </div>
  );
}

// What a link kind's settings do in the app today, in plain words (owner, 25 Nov: "where do I see
// the functions available"). Kept beside the settings so it changes with them.
function whatItDoes(kind: LinkKind, way: LinkKind["direction"], isMain: boolean): string[] {
  const lines: string[] = [];
  if (kind.hierarchy === "one parent") {
    lines.push("A tree: an item is in at most one at a time, so containers of this kind don't overlap.");
    lines.push("Shown on the Diagram (Show: Tree, then this one), as a line on each item's page (Where it sits), and as outlines on other views (Layers ▾ → the tree).");
    if (isMain) lines.push("First in the order (Kinds tab, drag ⠿): shown first, and used wherever no tree is chosen.");
  } else if (kind.hierarchy === "several parents") {
    lines.push("Groups: an item can be in many at once, and groups can overlap.");
    lines.push("Shown on the Diagram (Show: Group) as frames, set below; as Groups and members on each item's page; and as dashed outlines on other views (Layers ▾ → Groups).");
  } else if (kind.hierarchy === "links") {
    lines.push("A link container: an item of the kinds it's held by holds connectors of the network types it holds, many at once; a connector can be in several.");
    lines.push("On a link's card, Part of puts it in one (or makes a new one); on the container's card, Made of links lists them in order, with Along it; on the Diagram, Layers ▾ → Made of links.");
    lines.push(kind.strictness === "warn" ? "What it holds (below) is a warning: misfits are allowed and flagged." : "What it holds (below) is enforced: misfits are refused.");
    return lines;
  } else {
    lines.push("A network type: each connector joins two items and contains nothing (a road, an alliance).");
    lines.push("Connect two items with it on the Diagram (select two, Connect…, or the Connect mode) or from an item's card (Connect to…). Its links are drawn on the Diagram, switched under Layers ▾ → Links, and listed under Connectors on each item's page.");
  }
  if (kind.fields?.length) lines.push(`Each link carries ${kind.fields.map((f) => (f.byDirection ? `${f.name} (each way)` : f.name)).join(", ")}, filled in on the link's card.`);
  lines.push(way === "both ways" ? "Both ways: it reads the same from either end." : `One way: from the other end it reads "${kind.reverseName ?? `${kind.name} (from)`}".`);
  lines.push(kind.strictness === "warn" ? "What it takes (below) is a warning: misfits are allowed and flagged." : "What it takes (below) is enforced: misfits are refused.");
  return lines;
}

function kindExample(kind: LinkKind): string {
  return kind.hierarchy === "none" ? "e.g. road, feud with" : kind.hierarchy === "one parent" ? "e.g. in, part of" : kind.hierarchy === "several parents" ? "e.g. in area, member of" : "e.g. route, border";
}

// A derived tree (owner, 2 Dec): what it follows, and where it differs, each with Revert (back to
// following the base for that item).
function FollowsSection({ data, nav, kind, save, editing }: { data: AppData; nav: Nav; kind: LinkKind; save: (items: Item[]) => Promise<void>; editing: boolean }) {
  const name = (key: string | null | undefined) => (key ? itemName(data.items, key) : "the top");
  const base = data.items.find((i) => i.key === kind.basedOn) as LinkKind | undefined;
  const differs = differencesOf(data.items, kind.world, kind.key);
  const said = (d: (typeof differs)[number]) => (d.what === "moved" ? `moved: under ${name(d.to)}` : d.what === "top" ? "moved to the top" : "taken out of this tree");
  return (
    <CardFold card="link-kind" id="follows" title={`Follows ${base?.name ?? "(gone)"} · differs: ${differs.length}`}>
      <p className="sub">
        Follows <button className="link" onClick={() => base && nav.open({ name: "link-kind", key: base.key })}>{base?.name ?? "a tree that's gone"}</button>
        {kind.basedOnBranch ? `, from ${name(kind.basedOnBranch)} down` : ""}: anything added there shows here. Moves and take-outs made here stay here.
      </p>
      {differs.length === 0 && <p className="sub">No differences yet.</p>}
      {differs.map((d) => (
        <div key={d.thing} className="row-fields">
          <button className="link" onClick={() => nav.open({ name: "place", key: d.thing })}>{name(d.thing)}</button>
          <span className="sub">{said(d)} ({base?.name ?? "base"}: {name(d.base)})</span>
          {editing && <button onClick={() => save(revertDifference(data.items, kind.world, kind.key, d.thing))}>Revert</button>}
        </div>
      ))}
    </CardFold>
  );
}

// A flavour of a network type (owner, 6 Dec: "derived connectors shouldn't need the direction set, or have
// the direction drop-down so prominent … base settings that get changed move under a 'derived settings'
// section"): what it follows from its parent, and what it sets itself (◆), each with Revert.
const LOOK = ["colour", "line", "ends", "curve"] as const;
// What its items may take (F2; owner, 5 Dec: "a kind allows groups, each strict or warn"): ticks for
// the feature groups (a sub-group comes with its group), and whether one outside is refused or flagged.
// A flavour with none of its own reads its parent's.
function TakesFold({ data, kind, change, editing }: { data: AppData; kind: ThingKind; change: (patch: Partial<ThingKind>) => void; editing: boolean }) {
  const groups = featuresIn(data.items, kind.world, "group").filter((g) => appliesTo(data.items, g, "items"));
  const fromAbove = kind.featuresAllowed ? undefined : kindLine(data.items, kind.world, kind.key).find((k) => k.featuresAllowed);
  const rule = kind.featuresAllowed;
  const depthOf = (g: Feature, seen: string[] = []): number => (g.in && !seen.includes(g.in) && groups.some((x) => x.key === g.in) ? 1 + depthOf(groups.find((x) => x.key === g.in)!, [...seen, g.key]) : 0);
  const ordered = (parent?: string, seen: string[] = []): Feature[] =>
    groups.filter((g) => (parent ? g.in === parent : !g.in || !groups.some((x) => x.key === g.in)) && !seen.includes(g.key)).flatMap((g) => [g, ...ordered(g.key, [...seen, g.key])]);
  const nameOf = (key: string) => groups.find((g) => g.key === key)?.name ?? "?";
  const tick = (key: string, on: boolean) => {
    const now = rule?.groups ?? fromAbove?.featuresAllowed?.groups ?? [];
    const next = on ? [...now, key] : now.filter((k) => k !== key);
    change({ featuresAllowed: next.length ? { groups: next, ...(rule?.warn ?? fromAbove?.featuresAllowed?.warn ? { warn: true } : {}) } : undefined });
  };
  return (
    <CardFold card="thing-kind" id="takes" title="What it takes" locked={!editing}>
      <p className="sub">
        {rule ? `Its items take features of the types ticked; one outside is ${rule.warn ? "flagged" : "refused"}.` : fromAbove ? `From ${fromAbove.name}: ${fromAbove.featuresAllowed!.groups.map(nameOf).join(", ") || "nothing"}. Tick here to set its own.` : "Anything: tick types to limit it."}
      </p>
      {groups.length === 0 && <p className="sub">No feature types yet: make them in Kinds → Features.</p>}
      {ordered().map((g) => (
        <label key={g.key} className="choice" style={{ marginLeft: depthOf(g) * 16 }}>
          <input type="checkbox" checked={(rule ?? fromAbove?.featuresAllowed)?.groups.includes(g.key) ?? false} onChange={(e) => tick(g.key, e.target.checked)} /> {g.name}
        </label>
      ))}
      {rule && (
        <div className="field">
          <span className="label">One outside</span>
          <select value={rule.warn ? "warn" : "strict"} onChange={(e) => change({ featuresAllowed: { groups: rule.groups, ...(e.target.value === "warn" ? { warn: true } : {}) } })}>
            <option value="strict">is refused</option>
            <option value="warn">is flagged</option>
          </select>
          <button className="link" onClick={() => change({ featuresAllowed: undefined })}>{kind.flavourOf && kindLine(data.items, kind.world, kind.flavourOf).some((k) => k.featuresAllowed) ? "As its parent" : "Take anything"}</button>
        </div>
      )}
    </CardFold>
  );
}

// Connectors' features (F4; owner, 6 Dec: "the available options can be shown on the connector
// template, the specific ones are chosen on the connection itself"): what its connectors may take
// (ticked: none ticked is anything), and the item features they join an item at, with the usual one.
// A flavour with none of its own reads its parent's.
function ConnectorFeaturesFold({ data, kind, change }: { data: AppData; kind: LinkKind; change: (patch: Partial<LinkKind>) => Promise<void> }) {
  const features = featuresIn(data.items, kind.world);
  const forConnectors = features.filter((f) => appliesTo(data.items, f, "connectors"));
  const forItems = features.filter((f) => appliesTo(data.items, f, "items") && (f.form === "feature" || f.form === "preset"));
  const above = linkKindLine(data.items, kind.key).slice(1);
  const offers = kind.connectorFeatures ?? above.find((k) => k.connectorFeatures)?.connectorFeatures ?? [];
  const joins = kind.joinsAt ?? above.find((k) => k.joinsAt)?.joinsAt;
  const word = (f: Feature) => (f.form === "group" ? `${f.name} (group)` : f.form === "feature" ? f.name : `${f.name} (${f.form})`);
  const toggle = (list: string[], key: string) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);
  const setJoins = (next: { features: string[]; default?: string }) => change({ joinsAt: next.features.length ? { features: next.features, ...(next.default === "" || (next.default && next.features.includes(next.default)) ? { default: next.default } : {}) } : undefined });
  return (
    <CardFold card="link-kind" id="connector-features" title="Connectors' features">
      <div className="sub field-group">What its connectors may take</div>
      <p className="sub">Each connector chooses its own from these (paved, navigable){offers.length ? "" : "; none ticked: any"}.{!kind.connectorFeatures && above.some((k) => k.connectorFeatures) ? " From its parent: tick to set its own." : ""}</p>
      {forConnectors.length === 0 && <p className="sub">No connector features yet: make them in Kinds → Connectors → Features.</p>}
      {forConnectors.map((f) => (
        <label key={f.key} className="choice"><input type="checkbox" checked={offers.includes(f.key)} onChange={() => { const next = toggle(offers, f.key); change({ connectorFeatures: next.length ? next : undefined }); }} /> {word(f)}</label>
      ))}
      <div className="sub field-group">Joins items at</div>
      <p className="sub">The item features a connector can join an item at (a jetty, a wharf): chosen on each connector, the usual one unless it says. That feature is then on the item.</p>
      {forItems.map((f) => (
        <label key={f.key} className="choice"><input type="checkbox" checked={!!joins?.features.includes(f.key)} onChange={() => setJoins({ features: toggle(joins?.features ?? [], f.key), default: joins?.default })} /> {word(f)}</label>
      ))}
      {joins && joins.features.length > 0 && (
        <div className="field">
          <span className="label">Usually</span>
          {/* One ticked is the usual unless "nothing" is chosen (owner, 6 Dec). */}
          <select value={usualJoin(joins) ?? ""} onChange={(e) => setJoins({ features: joins.features, default: joins.features.length === 1 && e.target.value ? undefined : e.target.value })}>
            <option value="">nothing</option>
            {joins.features.map((k) => <option key={k} value={k}>{features.find((f) => f.key === k)?.name ?? "?"}</option>)}
          </select>
        </div>
      )}
    </CardFold>
  );
}

// Its items on networks (owner, 13 Dec: "the template should have the option in the network settings of
// 'treat nodes with size like this network type' … with a drop down of possible ones, with the override at the
// node level"): a journey passing through one with a size crosses it as this network type, unless the item
// or the journey says otherwise. A flavour reads its parent's.
function TemplateNetworksFold({ data, kind, change, editing }: { data: AppData; kind: ThingKind; change: (patch: Partial<ThingKind>) => void; editing: boolean }) {
  const networks = linkKindsIn(data.items, kind.world).filter((k) => k.hierarchy === "none");
  const parent = kind.flavourOf ? kindLine(data.items, kind.world, kind.flavourOf).find((k) => k.crossedAs && networks.some((n) => n.key === k.crossedAs)) : undefined;
  const name = (k: string | undefined) => networks.find((n) => n.key === k)?.name ?? "?";
  return (
    <CardFold card="thing-kind" id="networks" title="Networks" locked={!editing}>
      <div className="sub field-group">Places with a size</div>
      <p className="sub">An item with a size (its length, distance or miles, or the field the chosen network type measures by) is crossed, edge to edge, by a journey passing through it: as a connector of this network type, with its own features driving it. Nothing chosen: with the journey's own settings. An item, or the journey, can say otherwise; how it's reached never carries in.</p>
      <div className="field">
        <span className="label">Crossed as</span>
        <select value={kind.crossedAs ?? ""} onChange={(e) => change({ crossedAs: e.target.value || undefined })}>
          <option value="">{parent ? `(as ${parent.name} says: ${name(parent.crossedAs)})` : "(the journey's own settings)"}</option>
          {networks.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
        </select>
      </div>
    </CardFold>
  );
}

// Which way a network type runs, a draft not yet saved included: its own, else its parent's (owner, 6 Dec).
function wayOf(items: Item[], kind: LinkKind): "one-way" | "both ways" {
  return kind.direction ?? (kind.flavourOf ? directionOf(items, kind.flavourOf) : "one-way");
}

function DerivedSettings({ data, kind, change, save }: { data: AppData; kind: LinkKind; change: (patch: Partial<LinkKind>) => void; save: (items: Item[]) => Promise<void> }) {
  const [changing, setChanging] = useState(false);
  const parent = data.items.find((i): i is LinkKind => i.kind === "link-kind" && i.key === kind.flavourOf);
  if (!parent) return null;
  const parentAsRead = linkKindAsRead(data.items, parent.key) ?? parent;
  const ownLook = LOOK.filter((f) => kind[f] !== undefined);
  const ownTakes = setsTakes(kind);
  const ownWay = kind.direction !== undefined;
  const changed = [ownWay, ownLook.length > 0, ownTakes].filter(Boolean).length;
  return (
    <CardFold card="link-kind" id="derived" title={`Derived settings · from ${parent.name}${changed ? ` · ◆ ${changed} its own` : ""}`}>
      <div className="derived-row">
        <span className="label">Direction</span>
        {ownWay ? (
          <>
            <span>◆ {kind.direction} <span className="sub">({parent.name}: {parentAsRead.direction})</span></span>
            <button onClick={() => change({ direction: undefined })}>Revert</button>
          </>
        ) : changing ? (
          <select value={parentAsRead.direction} onChange={(e) => (change({ direction: e.target.value as LinkKind["direction"] }), setChanging(false))}>
            <option value="one-way">one way</option>
            <option value="both ways">both ways</option>
          </select>
        ) : (
          <>
            <span className="sub">as {parent.name}: {parentAsRead.direction}</span>
            <button className="link" onClick={() => setChanging(true)}>Change</button>
          </>
        )}
      </div>
      <div className="derived-row">
        <span className="label">Look</span>
        {ownLook.length ? (
          <>
            <span>◆ its own {ownLook.join(", ")}</span>
            <button onClick={() => change(Object.fromEntries(ownLook.map((f) => [f, undefined])) as Partial<LinkKind>)}>Revert</button>
          </>
        ) : <span className="sub">as {parent.name} (set under Formatting)</span>}
      </div>
      <div className="derived-row">
        <span className="label">What it takes</span>
        {ownTakes ? (
          <>
            <span>◆ its own</span>
            <button onClick={() => save(withoutOwnTakes(data.items, kind.key))}>Revert</button>
          </>
        ) : <span className="sub">as {takesSetBy(data.items, kind.key)?.name ?? parent.name}</span>}
      </div>
      <p className="sub">Fields: {parent.name}'s{kind.fields?.length ? `, and its own (${kind.fields.map((f) => f.name).join(", ")})` : ""}.</p>
    </CardFold>
  );
}

// An inherited field's value on this template, in line with it (owner, 11 Dec).
function InheritedValue({ field, got, editing, put }: { field: { name: string; choices?: string[] }; got: { value: string; hint?: string; diff?: string }; editing: boolean; put: (v: string) => void }) {
  return (
    <span className="row-value">
      {got.diff && got.value ? <span className="diff-mark" title={got.diff}>◆ </span> : null}
      {editing ? <ValueBox field={field.name} value={got.value} choices={field.choices} placeholder={got.hint || "value"} onSave={put} /> : got.value || <span className="sub">{got.hint || "—"}</span>}
    </span>
  );
}

// Whether a template above this one is generic (so unticking here has to say "not generic").
function isGenericAbove(items: Item[], kind: ThingKind): boolean {
  const parent = thingKindOf(items, kind.flavourOf);
  return !!parent && isGeneric(items, parent);
}
