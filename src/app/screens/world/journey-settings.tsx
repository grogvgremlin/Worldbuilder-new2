// A journey's settings, on the event card (owner, 9–10 Dec): each stretch's and each node's own, and
// those for every stretch of a network type or every node of an item type. Each folds (owner, 10 Dec:
// "collapsing at suitable points (eg at each network, at each connection etc)").
// Features can be switched off at each level, one at a time or all (owner, 10 Dec: "allow a disable for
// features, including for all"); a connector can be split at what sits on it, each becoming a node with
// the same settings as the route's places ("each node should have the same treatment as each
// connection"). Core: src/world/journeys.ts.

import { crossedAs, crossingKey, withCrossings } from "../../../world/crossings";
import { routeColour } from "./events-on-diagram";
import type { ReactNode } from "react";
import type { Item, Journey, JourneyValue, Link, Model, ModelSlot } from "../../../items/items";
import { carriedNamesIn, type CarriedPlan } from "../../../world/carried";
import { UnwindField } from "./unwind-field";
import { amountName, boundModel, HOW_FAST, JOURNEY, WAIT } from "../../../world/journey-models";
import { splitPoints, splitsAt, SOURCE_WORDS, type CarriedResult, type InputValue, type Leg, type NodeWait } from "../../../world/journeys";
import { featuresAtNode, featuresOnStretch, characteristicsOf, kindSettingsFor, nodeCharacteristics, offAtNode, offOnStretch, partsWords, type Characteristic, type StretchFeature } from "../../../world/journey-inputs";
import { connectorsBetween, routeName } from "../../../world/routes";
import { linkKindsIn, thingKindsIn } from "../../../world/world";
import { linkKindOf } from "../../../world/links";
import { kindLine, linkKindIs } from "../../../world/kinds";
import { alongParts } from "../../../world/along";
import { plain } from "../../../world/formula";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { TextBox } from "./text-box";
import { Locked } from "./card-edit";
import { LevelModel, ON_THE_WAY, ON_THE_WAY_WORDS, SplitChoice, stopWords } from "./level-settings";
import { ItemPickField } from "./item-pick-popup";
import { linkOf, modelOf, itemOf, thingOf } from "../../../world/lookups";
import { spansAlong } from "../../../world/span-sections";
import { ShowSpansTick, SpansBox } from "./spans-box";
import { UntilField } from "./until-field";

// --- Small pieces ----------------------------------------------------------------------------------

// Where a value came from, in words: "the transport (Bessie: speed)", "the connector (10 (the connector) + 2 (Rest house))".
export function sourceWords(v: InputValue, nameOf: (key: string) => string): string {
  const detail = [v.holder ? nameOf(v.holder) : "", v.field && v.field !== v.input ? v.field : "", rangeOf(v), madeOf(v), v.fixed ? "fixed" : ""].filter(Boolean).join(": ");
  return `${SOURCE_WORDS[v.from]}${detail ? ` (${detail})` : ""}`;
}

// A value read within a range ("range 5–10").
function rangeOf(v: InputValue): string {
  return v.range ? `range ${plain(v.range[0])}–${plain(v.range[1])}` : "";
}

// How a value was made, when more than one thing made it ("4 (the journey) × 0.5 (Mud)").
function madeOf(v: InputValue): string {
  return v.parts && /[+×^]|- |fix\(|min\(|max\(/.test(v.parts) ? v.parts : "";
}

// Where an input's value came from, with the transport or the one moving as a link to its card.
export function SourceWords({ nav, v, nameOf }: { nav: Nav; v: InputValue; nameOf: (key: string) => string }) {
  if (!v.holder) return <>{sourceWords(v, nameOf)}</>;
  const rest = [v.field && v.field !== v.input ? v.field : "", rangeOf(v), madeOf(v), v.fixed ? "fixed" : ""].filter(Boolean).join(": ");
  return <>{SOURCE_WORDS[v.from]} (<OpenName nav={nav} screen="place" item={{ key: v.holder, name: nameOf(v.holder) }} />{rest ? `: ${rest}` : ""})</>;
}

// A model's or item's name as a link to its card.
export function OpenName({ nav, screen, item }: { nav: Nav; screen: "model" | "place"; item: { key: string; name: string } }) {
  return <button className="link" onClick={() => nav.open({ name: screen, key: item.key })}>{item.name}</button>;
}

// One entry in a picker: its key, its name, and the group it's listed under.
export type Choice = { key: string; name: string; group?: string };

// A choice of a model, transport or what moves, with Open beside it (owner, 10 Dec: "accessible from
// wherever it's selected … go to the transport and transported cards wherever they pop up"). Open
// works without Edit; left on "as the journey", it opens what the journey uses (`inherited`).
export function PickField({ nav, label, editing, value, none, options, screen, set, inherited, onNew, newLabel, build }: {
  nav: Nav; label: string; editing: boolean; value: string | undefined; none: string; options: Choice[];
  screen: "model" | "place" | "event-template"; set: (key: string | undefined) => void; inherited?: string;
  onNew?: () => void; newLabel?: string; // "+ New…" at the foot of the list (owner, 10 Dec: "build objects if needed")
  build?: string; // and a button beside it to build one (owner, 11 Dec: "needs to have a build item next to it")
}) {
  const target = value || inherited;
  const name = options.find((o) => o.key === target)?.name;
  // Options under headings where they have them ("Can move", then "Other items").
  const headings = [...new Set(options.map((o) => o.group))];
  const row = (o: Choice) => <option key={o.key} value={o.key}>{o.name}</option>;
  return (
    <div className="field pick-field">
      <span className="label">{label}</span>
      <Locked editing={editing}>
        <select value={value ?? ""} onChange={(e) => (e.target.value === NEW ? onNew?.() : set(e.target.value || undefined))}>
          <option value="">{none}</option>
          {headings.map((h) => (h ? <optgroup key={h} label={h}>{options.filter((o) => o.group === h).map(row)}</optgroup> : options.filter((o) => !o.group).map(row)))}
          {onNew && <option value={NEW}>{newLabel ?? "+ New…"}</option>}
        </select>
      </Locked>
      {/* Only for one chosen here (owner, 12 Dec: "if it's 'as journey' … just leave it out"). */}
      {value && name && <button className="link pick-open" onClick={() => nav.open({ name: screen, key: value })}>Open</button>}
      {build && onNew && editing && <button className="link pick-open" onClick={onNew}>{build}</button>}
    </div>
  );
}
const NEW = "__new__";

// The value boxes for a model's inputs at one level: blank is "not set here" (the next level down is
// used, shown as the placeholder).
export function ValueBoxes({ model, values, set, hint, withLength }: { model: Model; values: JourneyValue[] | undefined; set: (values: JourneyValue[] | undefined) => void; hint?: (input: string) => string; withLength?: boolean }) {
  const names = [...(withLength ? ["length"] : []), ...model.inputs.map((i) => i.name)];
  const entryOf = (name: string) => (values ?? []).find((v) => v.input === name);
  const valueOf = (name: string) => entryOf(name)?.value ?? "";
  const put = (name: string, value: string, fixed = !!entryOf(name)?.fixed) => {
    const rest = (values ?? []).filter((v) => v.input !== name);
    const next = value.trim() ? [...rest, { input: name, value: value.trim(), ...(fixed ? { fixed: true } : {}) }] : rest;
    set(next.length ? next : undefined);
  };
  return (
    <>
      {names.map((name) => (
        <div className="field" key={name}>
          <span className="label">{valueOf(name) ? "◆ " : ""}{name}</span>
          <span>
            <TextBox className="field-box" value={valueOf(name)} placeholder={hint?.(name) || model.inputs.find((i) => i.name === name)?.about || ""} onSave={(v) => put(name, v)} />
            {/* Fixed (owner, 13 Dec): no feature's modifier changes it. */}
            {valueOf(name) && <label className="tick sub"><input type="checkbox" checked={!!entryOf(name)?.fixed} onChange={(e) => put(name, valueOf(name), e.target.checked)} /> fixed</label>}
          </span>
        </div>
      ))}
    </>
  );
}

// A part inside a settings fold, folding on its own (owner, 10 Dec: "features, models sections, etc.
// fold? internally?"), with what it holds in a line while folded.
export function Sub({ title, says, changed, children }: { title: string; says?: string; changed?: boolean; children: ReactNode }) {
  return (
    <details className="fold sub-fold">
      <summary>{title}{changed ? " ◆" : ""}{says ? <span className="sub"> · {says}</span> : null}</summary>
      {children}
    </details>
  );
}

// Features with a tick each (unticked: left out on this journey) and All off. `byKey`: ticked by the
// feature (a network or item type, its features across the route), else one by one.
function FeatureSwitches({ features, off, allOff, setOff, setAll, byKey, what, editing }: {
  features: StretchFeature[]; off: string[]; allOff: boolean; setOff: (off: string[] | undefined) => void; setAll: (all: boolean) => void; byKey?: boolean; what: string; editing: boolean;
}) {
  if (features.length === 0) return null;
  const shown = byKey ? [...new Map(features.map((f) => [f.key, f])).values()] : features;
  const idOf = (f: StretchFeature) => (byKey ? f.key : f.id);
  const toggle = (f: StretchFeature) => {
    const id = idOf(f);
    const next = off.includes(id) ? off.filter((x) => x !== id) : [...off, id];
    setOff(next.length ? next : undefined);
  };
  const offCount = allOff ? shown.length : shown.filter((f) => off.includes(idOf(f)) || (!!f.offBy && f.offBy !== "here" && f.offBy !== "all here")).length;
  const says = allOff ? "all off" : `${shown.length - offCount} on${offCount ? ` · ${offCount} off` : ""}`;
  return (
    <Sub title={`Features ${what}`} says={says} changed={allOff || off.length > 0}>
      <Locked editing={editing}>
      <p className="sub">Untick to leave out on this journey.</p>
      <label className="choice"><input type="checkbox" checked={allOff} onChange={() => setAll(!allOff)} /><span>All off</span></label>
      {shown.map((f) => {
        const mine = off.includes(idOf(f));
        const fromAbove = !allOff && !mine && !!f.offBy && f.offBy !== "here" && f.offBy !== "all here";
        return (
          <label key={idOf(f)} className={"choice" + (allOff ? " dimmed" : "")}>
            <input type="checkbox" disabled={allOff || fromAbove} checked={!allOff && !mine && !fromAbove} onChange={() => toggle(f)} />
            <span>{f.name} <span className="sub">{byKey ? "" : `· ${f.where}`}{!byKey && f.values.length ? ` · ${f.values.map((v) => `${v.field} ${v.value}`).join(", ")}` : ""}{fromAbove ? ` · off on its ${f.offBy?.includes("item") ? "item type" : "network type"}` : ""}</span></span>
          </label>
        );
      })}
      </Locked>
    </Sub>
  );
}

function charsLine(what: string, chars: Characteristic[]) {
  if (chars.length === 0) return null;
  return <p className="sub">{what}, as this journey reads it: {chars.map((c) => `${c.name} ${c.parts.length > 1 ? `${c.value} = ${partsWords(c)}` : c.value}`).join(" · ")}</p>;
}

// Puts one entry's settings (a stretch's, node's, network type's or item type's): kept while it has any.
function putEntry<T extends Record<string, unknown>>(list: T[] | undefined, isIt: (x: T) => boolean, base: T, patch: Partial<T>): T[] | undefined {
  const own = (list ?? []).find(isIt);
  const rest = (list ?? []).filter((x) => !isIt(x));
  const next = Object.fromEntries(Object.entries({ ...base, ...own, ...patch }).filter(([, v]) => v !== undefined && v !== false && !(Array.isArray(v) && v.length === 0) && v !== "")) as T;
  const keep = Object.keys(next).some((k) => !(k in base));
  const out = keep ? [...rest, next] : rest;
  return out.length ? out : undefined;
}

type Stretch = NonNullable<Journey["stretches"]>[number];
type Stop = NonNullable<Journey["stops"]>[number];
const stopOf = (j: Journey, place: string): Stop | undefined => (j.stops ?? []).find((s) => s.place === place);
type NetworkEntry = NonNullable<Journey["networks"]>[number];
type KindEntry = NonNullable<Journey["kinds"]>[number];

// --- One stretch ------------------------------------------------------------------------------------

// One stretch: the connector taken (a choice where several join the two places), what it comes to, and
// its own settings folding under it; split at what sits on it, each of those a node with its own.
export function StretchRow({ data, nav, world, journey: j, n, legs, nodes, set, setLink, editing, models, waitModels, carried, topSetup, crossing }: {
  topSetup: ModelSlot | undefined; // the journey's set-up, used here unless changed
  // Crossing a place with a size (owner, 13 Dec: "treat an item with size as a network in terms of a journey
  // - the same options, etc. features drive things"): the place; its leg's own settings, as a connector's.
  crossing?: string;
  data: AppData; nav: Nav; world: string; journey: Journey; n: number; legs: Leg[]; nodes: NodeWait[]; set: (patch: Partial<Journey>) => void;
  setLink: (n: number, key: string) => void; editing: boolean; models: Model[]; waitModels: Model[]; carried?: CarriedResult;
}) {
  const items = crossing ? withCrossings(data.items, j) : data.items;
  const between = crossing ? [] : connectorsBetween(items, world, j.places[n], j.places[n + 1]);
  const linkKey = crossing ? crossingKey(crossing) : (j.links[n] ?? "");
  const own = (j.stretches ?? []).find((s) => s.link === linkKey);
  const leg = legs[0];
  // The amount a leg covers, by the field its model is a rate of (owner, 13 Dec); blank: length.
  const amount = amountName(leg?.model) ?? "length";
  const setOwn = (patch: Partial<Stretch>) => set({ stretches: putEntry<Stretch>(j.stretches, (s) => s.link === linkKey, { link: linkKey }, patch) });
  // A place on it: stop or go past, set on the place (the stretch's older "left out" list is cleared for it).
  const setInteract = (place: string, interact: "yes" | "no") => set({
    stops: putEntry<Stop>(j.stops, (s) => s.place === place, { place }, { interact }),
    ...(own?.noSplitAt?.includes(place) ? { stretches: putEntry<Stretch>(j.stretches, (s) => s.link === linkKey, { link: linkKey }, { noSplitAt: own.noSplitAt.filter((x) => x !== place) }) } : {}),
  });
  const kindName = (key: string) => linkKindOf(items, key)?.name ?? "connector";
  const nameOf = (key: string) => routeName(items, key);
  const stretchLink = linkOf(items, linkKey);
  const networkTransport = stretchLink ? (j.networks ?? []).find((x) => linkKindIs(items, stretchLink.linkKind, x.networkType))?.transport : undefined;
  const points = stretchLink && !crossing ? splitPoints(items, stretchLink, j.places[n]) : [];
  const splitHere = stretchLink ? points.map((p) => p.place).filter((p) => splitsAt(items, j, stretchLink, p)) : [];
  const split = splitHere.length > 0;
  // What the levels above say, for "as above": the stretch's own yes / no and points left aside.
  const splitAbove = stretchLink && points[0] ? splitsAt(items, { ...j, stretches: (j.stretches ?? []).filter((x) => x.link !== linkKey) }, stretchLink, points[0].place) : false;
  const networkOwn = stretchLink ? (j.networks ?? []).find((x) => linkKindIs(items, stretchLink.linkKind, x.networkType)) : undefined;
  const off = stretchLink ? offOnStretch(items, j, stretchLink, splitHere) : {};
  const features = stretchLink ? featuresOnStretch(items, stretchLink, off) : [];
  const chars = stretchLink ? characteristicsOf(items, stretchLink, leg?.direction ?? "from to", off) : [];
  const transportUsed = own?.transport || networkTransport || j.transport;
  const done = legs.every((l) => l.start !== undefined && l.end !== undefined);
  const time = done && legs.length ? legs[legs.length - 1].end! - legs[0].start! : undefined;
  return (
    <div className={"route-stretch" + (linkKey ? "" : " gap")} style={{ borderLeftColor: routeColour(j) }}>
      {crossing ? <span className="route-crossing">Across {nameOf(crossing)} <span className="sub">· {(stretchLink?.fields ?? []).map((f) => `${f.field} ${f.value}`).join(", ")}, edge to edge</span></span> : (
        <>
          <Locked editing={editing}>
            <select value={linkKey} onChange={(e) => setLink(n, e.target.value)}>
              <option value="">(no connector: a gap)</option>
              {between.map((l) => <option key={l.key} value={l.key}>{kindName(l.linkKind)}</option>)}
            </select>
          </Locked>
          {linkKey && <span className="sub"><button className="link" onClick={() => nav.open({ name: "link", key: linkKey })}>Open the connector</button></span>}
        </>
      )}
      {stretchLink && !crossing && spansAlong(items, stretchLink, j.places[n]).length > 0 && <ShowSpansTick journey={j} link={linkKey} set={set} editing={editing} />}
      {leg?.model && <span className="sub"><OpenName nav={nav} screen="model" item={leg.model} />: {leg.rateText}{time !== undefined ? ` · takes ${plain(time)}` : ""}{own ? " · ◆" : ""}</span>}
      {linkKey && (
        <details className="fold stretch-own">
          <summary>{crossing ? "This crossing's own settings" : "This leg's own settings"}{own ? " ◆" : ""}</summary>
          <Sub title="Model" says={leg?.model?.name} changed={!!(own?.setup || own?.model)}>
            <LevelModel items={items} nav={nav} world={world} own={own?.setup} above={networkOwn?.setup ?? (own?.model ? { id: "m1", model: own.model } : topSetup)} aboveWord={networkOwn?.setup ? `its ${kindName(stretchLink?.linkKind ?? "")}` : "the journey"}
              set={(setup) => setOwn({ setup, model: undefined })} editing={editing} hint={(input) => {
                const v = leg?.inputs.find((x) => x.input === input);
                return v ? `${plain(v.value)} from ${sourceWords(v, nameOf)}` : undefined;
              }} />
            <Locked editing={editing}>
              {/* The amount it covers by the field's name, and (a rate of another field) its length too: owner, 14 Dec. */}
              {[amount, ...(amount === "length" ? [] : ["length"])].map((name) => {
                const known = legs.length > 0 && legs.every((l) => Number.isFinite(name === amount ? l.length : l.measures?.length));
                const sum = legs.reduce((s, l) => s + ((name === amount ? l.length : l.measures?.length) ?? 0), 0);
                return (
                  <div className="field" key={name}>
                    <span className="label">{own?.values?.some((v) => v.input === name) ? "◆ " : ""}{name}</span>
                    <TextBox className="field-box" value={own?.values?.find((v) => v.input === name)?.value ?? ""} placeholder={known ? `${plain(sum)} from the ${crossing ? "place" : "connector"}` : `from the ${crossing ? "place" : "connector"}`}
                      onSave={(v) => setOwn({ values: [...(own?.values ?? []).filter((x) => x.input !== name), ...(v.trim() ? [{ input: name, value: v.trim() }] : [])] })} />
                  </div>
                );
              })}
            </Locked>
          </Sub>
          {crossing && stretchLink && (
            // Owner, 13 Dec: "for a journey, the network first, overridden by item card, overridden by journey item setting".
            <Sub title="Crossed as" says={stretchLink.linkKind ? kindName(stretchLink.linkKind) : "the journey's own settings"} changed={!!own?.crossedAs}>
              <Locked editing={editing}>
                <div className="field">
                  <span className="label">{own?.crossedAs ? "◆ " : ""}Crossed as</span>
                  <select value={own?.crossedAs ?? ""} onChange={(e) => setOwn({ crossedAs: e.target.value || undefined })}>
                    <option value="">{`(as above: ${((x) => (x ? kindName(x) : "the journey's own settings"))(crossedAs(data.items, { ...j, stretches: (j.stretches ?? []).filter((s) => s.link !== linkKey) }, crossing).networkType)})`}</option>
                    {linkKindsIn(data.items, world).filter((k) => k.hierarchy === "none").map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
                  </select>
                </div>
              </Locked>
              <p className="sub">Above: the place's own, else its item template's; none: the journey's own settings. How it's reached never carries in. A network type's journey settings then apply inside it.</p>
            </Sub>
          )}
          <Sub title="Transport" says={transportUsed ? nameOf(transportUsed) : "none"} changed={!!own?.transport}>
            <ItemPickField items={items} nav={nav} world={world} label="Transport" use="transport" editing={editing} value={own?.transport} none={`(as ${networkTransport ? `its ${kindName(stretchLink?.linkKind ?? "")}` : "the journey"}${networkTransport || j.transport ? `: ${nameOf(networkTransport ?? j.transport!)}` : ": none"})`} set={(x) => setOwn({ transport: x })} />
          </Sub>
          {points.length > 0 && (
            <Sub title={ON_THE_WAY} says={splitHere.length ? `stops at ${splitHere.map(nameOf).join(", ")}` : "goes straight past"} changed={!!(own?.split || own?.noSplitAt?.length || points.some((p) => stopOf(j, p.place)?.interact))}>
              <p className="sub">{ON_THE_WAY_WORDS}</p>
              <SplitChoice label="This connector" value={own?.split} above={splitAbove} set={(v) => setOwn({ split: v })} editing={editing} />
              <Locked editing={editing}>
                <p className="sub">Each place on it (tick to stop there; untick to go straight past). Set on the place, so it holds whatever the levels above say:</p>
                {points.map((p) => (
                  <label key={p.place} className="choice">
                    <input type="checkbox" checked={splitHere.includes(p.place)} onChange={() => setInteract(p.place, splitHere.includes(p.place) ? "no" : "yes")} />
                    <span>{stopOf(j, p.place)?.interact || own?.noSplitAt?.includes(p.place) ? "◆ " : ""}{nameOf(p.place)}</span>
                  </label>
                ))}
              </Locked>
            </Sub>
          )}
          {carriedNamesIn(items, world).length > 0 && <Locked editing={editing}><UnwindField value={own?.unwind} set={(unwind) => setOwn({ unwind })} above="(as its network type or the journey)" changed={!!own?.unwind} /></Locked>}
          <FeatureSwitches editing={editing} what="on this leg" features={features} off={own?.featuresOff ?? []} allOff={!!own?.allOff} setOff={(featuresOff) => setOwn({ featuresOff })} setAll={(allOff) => setOwn({ allOff })} />
          {charsLine(crossing ? "The place" : "The connector", chars)}
        </details>
      )}
      {stretchLink && !crossing && <SpansBox items={items} nav={nav} world={world} journey={j} link={stretchLink} from={j.places[n]} legs={legs} models={models} set={set} editing={editing} />}
      {split && points.filter((p) => splitHere.includes(p.place)).map((p) => {
        const node = nodes.find((x) => x.place === p.place);
        const reached = legs.find((l) => l.to === p.place);
        return (
          <div key={p.place} className="route-split-node">
            <span className="route-split-name">↳ <b>{nameOf(p.place)}</b> <span className="sub">{reached?.end !== undefined ? `· reached ${plain(reached.end)}` : ""}{node?.wait ? ` · waits ${plain(node.wait)}` : ""}</span></span>
            <NodeFold data={data} nav={nav} journey={j} place={p.place} node={node} set={set} editing={editing} waitModels={waitModels} carried={carried} />
          </div>
        );
      })}
    </div>
  );
}

// --- One node ---------------------------------------------------------------------------------------

// A node's own settings: a wait (overriding), a wait model and its values, its features (each, or all,
// switched off), and the place as the journey reads it. `end`: the last place (nothing sets off from it).
// The model the journey itself takes a variable from (how fast; the wait): what a level below inherits.
function topModel(items: Item[], j: Journey, variable: string): string | undefined {
  return boundModel(items, j, JOURNEY, variable)?.key;
}

export function NodeFold({ data, nav, journey: j, place, node, set, editing, waitModels, end, carried }: {
  data: AppData; nav: Nav; journey: Journey; place: string; node?: NodeWait; set: (patch: Partial<Journey>) => void; editing: boolean; waitModels: Model[]; end?: boolean;
  carried?: CarriedResult; // the values carried on the journey, to show and set here
}) {
  const own = (j.stops ?? []).find((s) => s.place === place);
  const kind = kindSettingsFor(data.items, j, place);
  const setOwn = (patch: Partial<Stop>) => set({ stops: putEntry<Stop>(j.stops, (s) => s.place === place, { place }, patch) });
  const off = offAtNode(data.items, j, place);
  const features = featuresAtNode(data.items, place, off);
  const chars = nodeCharacteristics(data.items, place, off);
  const model = node?.model ?? waitModels.find((m) => m.key === (own?.model ?? kind?.model ?? topModel(data.items, j, WAIT)));
  const nameOf = (key: string) => routeName(data.items, key);
  const holder = alongParts(place)?.holder; // an entry along a road or connector: what it sits along
  const passing = own?.interact === "no";
  const first = j.places[0] === place && !node?.index;
  const sits = !j.places.includes(place);
  const howWords = node ? (node.how === "worked out" ? `${plain(node.wait)}, worked out` : node.how === "given on its item type" ? `${plain(node.wait)}, from its item type` : "") : "";
  return (
    <details className="fold node-own">
      <summary>Settings at {nameOf(place)}{own ? " ◆" : ""}{passing ? <span className="sub"> · goes straight past</span> : null}</summary>
      {/* Each node (owner, 12 Dec: "same at each node (represents a traveller bypassing the town)"). */}
      {!end && !first && (
        <Sub title="Stop here" says={passing ? "no: goes straight past" : own?.interact === "yes" ? "yes" : "yes, as above"} changed={!!own?.interact}>
          <Locked editing={editing}>
            <div className="field">
              <span className="label">{own?.interact ? "◆ " : ""}At {nameOf(place)}</span>
              <select value={own?.interact ?? ""} aria-label={`Stop at ${nameOf(place)}`} onChange={(e) => setOwn({ interact: (e.target.value || undefined) as Stop["interact"] })}>
                <option value="">{sits ? "(as above)" : "(as above: stop here)"}</option>
                <option value="yes">Stop here</option>
                <option value="no">Go straight past (bypass it)</option>
              </select>
            </div>
          </Locked>
          <p className="sub">Going straight past: no wait here, its features aren't read and no running total is set on arriving, as if the traveller bypassed it.{sits ? " It sits on a connector: going past, it's no longer a stop at all (tick it again under the connector's places on the way)." : ""}</p>
        </Sub>
      )}
      {holder && <p className="sub">Sits along {nameOf(holder)}. <button className="link" onClick={() => nav.open({ name: itemOf(data.items, holder)?.kind === "link" ? "link" : "place", key: holder })}>Open {nameOf(holder)}</button></p>}
      {end ? <p className="sub">The end of the journey: no wait here.</p> : passing ? null : (
        <Sub title="Wait" says={node ? (node.wait ? `${plain(node.wait)}${node.how === "given here" ? "" : node.how === "worked out" ? `, by ${node.model?.name}` : node.how === "none" ? "" : ", from its item type"}${node.until ? ` (until ${node.until.words})` : ""}` : "none") : undefined} changed={!!(own?.wait || own?.until || own?.model || own?.values?.length)}>
          <Locked editing={editing}>
            <div className="field">
              <span className="label">{own?.wait ? "◆ " : ""}Wait</span>
              <TextBox className="field-box" value={own?.wait ?? ""} placeholder={howWords || "none (overrides any worked out)"} onSave={(v) => setOwn({ wait: v || undefined })} />
            </div>
          </Locked>
          <UntilField items={data.items} world={thingOf(data.items, j.places[0])?.world ?? ""} value={own?.until} inherited={kind?.until} editing={editing} onSave={(until) => setOwn({ until })} until={node?.until} />
          <PickField nav={nav} label="Wait model" editing={editing} value={own?.model} none="(as its item type or the journey)" options={waitModels} screen="model" set={(m) => setOwn({ model: m })} inherited={kind?.model ?? topModel(data.items, j, WAIT)} />
          {model && (
            <Locked editing={editing}>
              <ValueBoxes model={model} values={own?.values} set={(values) => setOwn({ values })} hint={(input) => {
                const v = node?.inputs.find((x) => x.input === input);
                return v ? `${plain(v.value)} from ${sourceWords(v, nameOf)}` : "";
              }} />
            </Locked>
          )}
        </Sub>
      )}
      {carried && carried.plan.length > 0 && !passing && <CarriedHere carried={carried} place={place} index={end ? undefined : node?.index} own={own?.carried} editing={editing} set={(v) => setOwn({ carried: v })} />}
      {!passing && <FeatureSwitches editing={editing} what="here" features={features} off={own?.featuresOff ?? []} allOff={!!own?.allOff} setOff={(featuresOff) => setOwn({ featuresOff })} setAll={(allOff) => setOwn({ allOff })} />}
      {!passing && charsLine("The place", chars)}
    </details>
  );
}

// The values carried, at one place (owner, 11 Dec): as reached and as left after the wait, and a value
// set here on arriving (weariness 0 after a night at an inn), overriding what's worked out.
function CarriedHere({ carried, place, index, own, editing, set }: { carried: CarriedResult; place: string; index?: number; own?: JourneyValue[]; editing: boolean; set: (v: JourneyValue[] | undefined) => void }) {
  const at = carried.at.find((a) => (index !== undefined ? a.index === index : a.place === place && !a.left));
  const num = (v: number | undefined) => (v === undefined ? "?" : plain(Math.round(v * 100) / 100));
  // Each value by its model; named by what it carries, and by its model too where two carry the same.
  const twice = (p: CarriedPlan) => carried.plan.filter((x) => x.name === p.name).length > 1;
  const label = (p: CarriedPlan) => (twice(p) ? `${p.name} (${p.model.name})` : p.name);
  const id = (p: CarriedPlan) => (twice(p) ? p.key : p.name); // set by its name where that's enough
  const says = carried.plan.map((p) => `${label(p)} ${num(at?.arrived?.[p.key])}${at?.left && at.arrived && at.left[p.key] !== at.arrived[p.key] ? ` → ${num(at.left[p.key])}` : ""}`).join(" · ");
  const valueOf = (name: string) => own?.find((v) => v.input === name)?.value ?? "";
  const put = (name: string, value: string) => {
    const rest = (own ?? []).filter((v) => v.input !== name);
    const next = value.trim() ? [...rest, { input: name, value: value.trim() }] : rest;
    set(next.length ? next : undefined);
  };
  return (
    <Sub title="Running totals" says={says} changed={!!own?.length}>
      <p className="sub">As reached{at?.left ? ", then as left after the wait" : ""}: {says}. Set one here to override it on arriving.</p>
      <Locked editing={editing}>
        {carried.plan.map((p) => (
          <div className="field" key={p.key}>
            <span className="label">{valueOf(id(p)) ? "◆ " : ""}{label(p)}</span>
            <TextBox className="field-box" value={valueOf(id(p))} placeholder={`as worked out (${num(at?.arrived?.[p.key])})`} onSave={(v) => put(id(p), v)} />
          </div>
        ))}
      </Locked>
    </Sub>
  );
}

// --- By network type --------------------------------------------------------------------------------

// Settings for every stretch of one network type (§6.3: "transport preference by network type; a
// network-specific model"): a model, transport and values, between the trip's and a stretch's own; and
// features switched off on all its stretches (owner, 10 Dec). Each type folds.
// Layers (owner, 12 Dec: templates): `mine` is the level's own settings (◆ and Revert where it differs
// from its template); `template` the one it follows, to flag what the route uses and the template doesn't
// cover; `standalone` a template's card, with no route: its own network types, added from any in the world
// (owner: "the template needs to be able to select connectors of its own accord").
type Layering = { mine?: Journey; template?: { key: string; name: string; journey: Journey }; standalone?: boolean };

// A level's own entry differs from its template's: ◆, and Revert takes it away.
function EntryDiff({ layering, has, revert, editing }: { layering?: Layering; has: boolean; revert: () => void; editing: boolean }) {
  if (!layering?.template) return null;
  return has ? <p className="sub">◆ Set here, over {layering.template.name}. {editing && <button className="link" onClick={revert}>Revert</button>}</p> : <p className="sub">As {layering.template.name}.</p>;
}

// What the route uses that the template doesn't cover (owner, 12 Dec): flagged, worked out meanwhile from the top box.
function NotOnTemplate({ nav, layering, names, editing }: { nav: Nav; layering?: Layering; names: string[]; editing: boolean }) {
  if (!layering?.template || !names.length) return null;
  const t = layering.template;
  return <p className="sub warn">⚠ {names.join(", ")}: not set on {t.name}, so worked out from the top box. Set {names.length === 1 ? "it" : "them"} on <button className="link" onClick={() => nav.open({ name: "event-template", key: t.key, ...(editing ? { edit: true } : {}) })}>the template</button>, or here.</p>;
}

export function NetworkSettings({ data, nav, world, journey: j, set, models, editing, topSetup, layering }: { data: AppData; nav: Nav; world: string; journey: Journey; set: (patch: Partial<Journey>) => void; models: Model[]; editing: boolean; topSetup: ModelSlot | undefined; layering?: Layering }) {
  const types = linkKindsIn(data.items, world).filter((k) => k.hierarchy === "none");
  const routeLinks = j.links.map((k) => linkOf(data.items, k)).filter((l): l is Link => !!l);
  const onRoute = new Set(routeLinks.map((l) => l.linkKind));
  const covered = (key: string) => (layering?.template?.journey.networks ?? []).some((n) => n.networkType === key);
  // On an event, what the route uses (and what it sets itself); on a template, what it covers.
  const shown = types.filter((t) => (layering?.standalone ? false : onRoute.has(t.key)) || (layering?.standalone ? (j.networks ?? []) : (layering?.mine ?? j).networks ?? []).some((n) => n.networkType === t.key));
  const put = (networkType: string, patch: Partial<NetworkEntry>) => set({ networks: putEntry<NetworkEntry>(j.networks, (n) => n.networkType === networkType, { networkType }, patch) });
  const mineOf = (key: string) => (layering?.mine?.networks ?? []).find((n) => n.networkType === key);
  const revert = (key: string) => layering?.mine && set({ networks: (j.networks ?? []).filter((n) => n.networkType !== key || covered(key)).map((n) => (n.networkType === key ? (layering.template!.journey.networks ?? []).find((x) => x.networkType === key)! : n)) });
  const addable = types.filter((t) => !shown.includes(t));
  const add = layering?.standalone ? (
    <Locked editing={editing}>
      <div className="field">
        <span className="label">+ Add a network type</span>
        <select value="" onChange={(e) => e.target.value && set({ networks: [...(j.networks ?? []), { networkType: e.target.value }] })}>
          <option value="">(choose)</option>
          {addable.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
        </select>
      </div>
    </Locked>
  ) : null;
  const flagged = layering?.standalone ? [] : types.filter((t) => onRoute.has(t.key) && !covered(t.key)).map((t) => t.name);
  if (shown.length === 0) return <>{add ?? <p className="sub">No connectors on the route yet.</p>}</>;
  return (
    <>
      <p className="sub">{layering?.standalone ? "For every leg on each network type an event using this template takes: a model, a transport (boat on rivers), stopping at what sits on them, and features. The event's own settings still win." : "For every stretch of a network type on the route: a model, a transport (boat on rivers), splitting at what sits on them, and features; a stretch's own settings still win."}</p>
      <NotOnTemplate nav={nav} layering={layering} names={flagged} editing={editing} />
      {shown.map((t) => {
        const own = (j.networks ?? []).find((n) => n.networkType === t.key);
        const model = models.find((m) => m.key === (own?.model ?? topModel(data.items, j, HOW_FAST)));
        const features = routeLinks.filter((l) => linkKindIs(data.items, l.linkKind, t.key)).flatMap((l) => featuresOnStretch(data.items, l, offOnStretch(data.items, j, l)));
        return (
          <details key={t.key} className="fold network-settings">
            <summary>{t.name}{(layering?.template ? mineOf(t.key) : !layering?.standalone && own) ? " ◆" : ""}</summary>
            {covered(t.key) && <EntryDiff layering={layering} has={!!mineOf(t.key)} revert={() => revert(t.key)} editing={editing} />}
            {layering?.standalone && editing && <div className="buttons"><button className="link" onClick={() => set({ networks: (j.networks ?? []).filter((n) => n.networkType !== t.key) })}>✕ Take {t.name} off the template</button></div>}
            <Sub title="Model" says={own?.setup ? modelOf(data.items, own.setup!.model)?.name : own?.model ? model?.name : "as the journey"} changed={!!(own?.setup || own?.model)}>
              <LevelModel items={data.items} nav={nav} world={world} own={own?.setup} above={own?.model ? { id: "m1", model: own.model } : topSetup} aboveWord="the journey" set={(setup) => put(t.key, { setup, model: undefined })} editing={editing} />
            </Sub>
            <Sub title="Transport" says={own?.transport ? data.items.find((x) => x.key === own.transport)?.name : "as the journey"} changed={!!own?.transport}>
              <ItemPickField items={data.items} nav={nav} world={world} label="Transport" use="transport" editing={editing} value={own?.transport} none={`(as the journey${j.transport ? `: ${data.items.find((x) => x.key === j.transport)?.name ?? "?"}` : ": none"})`} set={(transport) => put(t.key, { transport })} />
            </Sub>
            <Sub title={ON_THE_WAY} says={own?.split ? stopWords(own.split === "yes") : `as the journey: ${stopWords(!!j.splitAll)}`} changed={!!own?.split}>
              <p className="sub">{ON_THE_WAY_WORDS}</p>
              <SplitChoice label={`Every ${t.name}`} value={own?.split} above={!!j.splitAll} set={(split) => put(t.key, { split })} editing={editing} />
            </Sub>
            {carriedNamesIn(data.items, world).length > 0 && <Locked editing={editing}><UnwindField value={own?.unwind} set={(unwind) => put(t.key, { unwind })} above="(as the journey)" changed={!!own?.unwind} /></Locked>}
            <FeatureSwitches editing={editing} what={`on every ${t.name}`} byKey features={features} off={own?.featuresOff ?? []} allOff={!!own?.allOff} setOff={(featuresOff) => put(t.key, { featuresOff })} setAll={(allOff) => put(t.key, { allOff })} />
          </details>
        );
      })}
      {add}
    </>
  );
}

// --- By item type -----------------------------------------------------------------------------------

// Settings for every node of one item type (owner, 10 Dec: "each item type a setting in a section like
// network settings"): a wait (overriding), a wait model and values, and features switched off at all
// of them. A node's own settings still win. Each type folds.
export function KindSettings({ data, nav, world, journey: j, set, editing, waitModels, nodes, layering }: { data: AppData; nav: Nav; world: string; journey: Journey; set: (patch: Partial<Journey>) => void; editing: boolean; waitModels: Model[]; nodes: string[]; layering?: Layering }) {
  const things = nodes.map((k) => thingOf(data.items, k)).filter((t) => t?.kind === "thing");
  // The item types of the places themselves (for the flag), and those with their flavours' parents (shown).
  const direct = new Set(things.flatMap((t) => (t?.kind === "thing" ? t.kinds : [])));
  const onRoute = new Set(things.flatMap((t) => (t?.kind === "thing" ? t.kinds.flatMap((k) => kindLine(data.items, world, k).map((x) => x.key)) : [])));
  const all = thingKindsIn(data.items, world);
  const covered = (key: string) => (layering?.template?.journey.kinds ?? []).some((x) => x.kind === key);
  const coveredLine = (key: string) => kindLine(data.items, world, key).some((x) => covered(x.key));
  const shown = all.filter((k) => (layering?.standalone ? false : onRoute.has(k.key)) || (layering?.standalone ? (j.kinds ?? []) : (layering?.mine ?? j).kinds ?? []).some((x) => x.kind === k.key));
  const put = (kind: string, patch: Partial<KindEntry>) => set({ kinds: putEntry<KindEntry>(j.kinds, (x) => x.kind === kind, { kind }, patch) });
  const mineOf = (key: string) => (layering?.mine?.kinds ?? []).find((x) => x.kind === key);
  const revert = (key: string) => layering?.mine && set({ kinds: (j.kinds ?? []).filter((x) => x.kind !== key || covered(key)).map((x) => (x.kind === key ? (layering.template!.journey.kinds ?? []).find((y) => y.kind === key)! : x)) });
  const addable = all.filter((k) => !shown.includes(k));
  const add = layering?.standalone ? (
    <Locked editing={editing}>
      <div className="field">
        <span className="label">+ Add an item type</span>
        <select value="" onChange={(e) => e.target.value && set({ kinds: [...(j.kinds ?? []), { kind: e.target.value }] })}>
          <option value="">(choose)</option>
          {addable.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
        </select>
      </div>
    </Locked>
  ) : null;
  // A place's item type is covered where the template sets it or a type it's a flavour of.
  const flagged = layering?.standalone ? [] : all.filter((k) => direct.has(k.key) && !coveredLine(k.key)).map((k) => k.name);
  if (shown.length === 0) return <>{add ?? <p className="sub">No items on the route yet.</p>}</>;
  return (
    <>
      <p className="sub">{layering?.standalone ? "For every place of each item type (and its flavours) on an event's route: a wait, a wait model and its values, and features to leave out. The event's own settings still win." : "For every place of an item type on the route (and its flavours): a wait, a wait model and its values, and features to leave out; a place's own settings still win."}</p>
      <NotOnTemplate nav={nav} layering={layering} names={flagged} editing={editing} />
      {shown.map((k) => {
        const own = (j.kinds ?? []).find((x) => x.kind === k.key);
        const model = waitModels.find((m) => m.key === (own?.model ?? topModel(data.items, j, WAIT)));
        const ofIt = nodes.filter((p) => things.some((t) => t?.key === p && t.kind === "thing" && t.kinds.some((x) => kindLine(data.items, world, x).some((y) => y.key === k.key))));
        const features = ofIt.flatMap((p) => featuresAtNode(data.items, p, offAtNode(data.items, j, p)));
        return (
          <details key={k.key} className="fold network-settings">
            <summary>{k.name}{(layering?.template ? mineOf(k.key) : !layering?.standalone && own) ? " ◆" : ""} {!layering?.standalone && <span className="sub">· {ofIt.length} on the route</span>}</summary>
            {covered(k.key) && <EntryDiff layering={layering} has={!!mineOf(k.key)} revert={() => revert(k.key)} editing={editing} />}
            {layering?.standalone && editing && <div className="buttons"><button className="link" onClick={() => set({ kinds: (j.kinds ?? []).filter((x) => x.kind !== k.key) })}>✕ Take {k.name} off the template</button></div>}
            <Sub title="Wait" says={`${own?.wait ? own.wait : model ? `by ${model.name}` : "none"}${own?.until ? `, then until ${own.until}` : ""}`} changed={!!(own?.wait || own?.until || own?.model || own?.values?.length)}>
              <Locked editing={editing}>
                <div className="field">
                  <span className="label">{own?.wait ? "◆ " : ""}Wait</span>
                  <TextBox className="field-box" value={own?.wait ?? ""} placeholder="none (overrides any worked out)" onSave={(v) => put(k.key, { wait: v || undefined })} />
                </div>
              </Locked>
              <UntilField items={data.items} world={world} value={own?.until} editing={editing} onSave={(until) => put(k.key, { until })} />
              <PickField nav={nav} label="Wait model" editing={editing} value={own?.model} none="(as the journey)" options={waitModels} screen="model" set={(model) => put(k.key, { model })} inherited={topModel(data.items, j, WAIT)} />
              <Locked editing={editing}>
                {model && <ValueBoxes model={model} values={own?.values} set={(values) => put(k.key, { values })} />}
              </Locked>
            </Sub>
            <Sub title={ON_THE_WAY} says={own?.split ? stopWords(own.split === "yes") : "as its network type or the journey"} changed={!!own?.split}>
              <SplitChoice label={`At every ${k.name}`} value={own?.split} above={!!j.splitAll} set={(split) => put(k.key, { split })} editing={editing} />
              <p className="sub">Where a {k.name} sits on a connector (a town on a road), does the journey stop there (its wait, features and running totals count) or go straight past? A connector's or the place's own setting still wins. A {k.name} you put on the route yourself is always a stop, unless set to go past at the place.</p>
            </Sub>
            {carriedNamesIn(data.items, world).length > 0 && <Locked editing={editing}><UnwindField value={own?.unwind} set={(unwind) => put(k.key, { unwind })} above="(as the journey)" changed={!!own?.unwind} /></Locked>}
            <FeatureSwitches editing={editing} what={`at every ${k.name}`} byKey features={features} off={own?.featuresOff ?? []} allOff={!!own?.allOff} setOff={(featuresOff) => put(k.key, { featuresOff })} setAll={(allOff) => put(k.key, { allOff })} />
          </details>
        );
      })}
      {add}
    </>
  );
}
