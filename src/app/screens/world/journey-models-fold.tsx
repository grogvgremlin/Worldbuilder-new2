// A journey's models on its card (owner, 12 Dec): "I would prefer either the model or package gets
// selected (package layout - the top model should be the ultimate output, everything else is a feeder).
// That brings up the inputs box for the model … The model or the values (inc defaults) should be shown on
// the front of the card … can we have all of this behaviour in the package build as well - effectively a
// package should be able to prepopulate all of this info, and then allow the event to edit it."
// Shows: How fast (one model or package, from one group at a time or All), its set-up box (setup-box.tsx),
// then the wait at places (a wait model, with its values). A journey from before (a list of models) shows
// its tree as the list wired it; the first change saves the tree.
// Engine: src/world/model-setup.ts. Build log "12 Dec 2026: World — a journey's models set up as a tree".
import { TravellerModelsNote } from "./named-models";
import { useState } from "react";
import type { Item, Journey, Model, ModelSlot } from "../../../items/items";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { type JourneyResult } from "../../../world/journeys";
import { addReadyMadeModels, missingReadyMade, modelsIn } from "../../../world/models";
import { bindJourneyModel, groupOrder, HOW_FAST, JOURNEY, journeyModelKeys, modelGroups, PACKAGES, WAIT, type Wire } from "../../../world/journey-models";
import { diffsBetween, followedSetup, follows, journeyDiffs, journeyLiveSetup, setupFrom, setupModels, setupOrigin, withDiffs } from "../../../world/model-setup";
import { differsHere, effectiveJourney, linkedToPackage, ownPatch, samePackages, topBoxOf, topParent } from "../../../world/event-layers";
import { newKey } from "../../../world/world";
import { worldSettings } from "../../../world/world-settings";
import { SetupBox } from "./setup-box";
import { PickField, Sub, ValueBoxes, type Choice } from "./journey-settings";
import { Locked } from "./card-edit";
import { SliceField } from "./slice-field";
import { sliceWords, slicingFor } from "../../../world/slices";
import { modelOf, itemName } from "../../../world/lookups";
import { carriedNamesIn } from "../../../world/carried";
import { UnwindField } from "./unwind-field";

const ALL = "All";

// The models not on the list in one group (a package says so), or with All every one once, under the
// first group it has (packages under Packages).
function addChoices(items: Item[], all: Model[], onList: string[], group: string): Choice[] {
  const free = all.filter((m) => !onList.includes(m.key));
  if (group === ALL) {
    const first = (m: Model) => (m.measure === "package" ? PACKAGES : modelGroups(items, m)[0]);
    return free.map((m) => ({ key: m.key, name: m.name, group: first(m) })).sort((a, b) => groupOrder(a.group, b.group) || a.name.localeCompare(b.name));
  }
  return free
    .filter((m) => modelGroups(items, m).includes(group))
    .map((m) => ({ key: m.key, name: m.measure === "package" && group !== PACKAGES ? `${m.name} (package)` : m.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// The groups there are, each with how many could be added, for the dropdown.
function groupsOf(items: Item[], all: Model[], onList: string[]): { group: string; count: number }[] {
  const free = all.filter((m) => !onList.includes(m.key));
  const groups = [...new Set(free.flatMap((m) => modelGroups(items, m)))].sort(groupOrder);
  return groups.map((group) => ({ group, count: free.filter((m) => modelGroups(items, m).includes(group)).length }));
}

// The top box (owner, 12 Dec: "the top box on an event card, this is basically the packages, so let's make
// them equivalent"): on an event's card, a template's, and a package's own (`self`: the package, which it
// can't pick). What it follows (a package, or the template's top box) gives what it leaves unset; what it
// sets itself is a difference (◆, with Revert). event-layers.ts.
export function JourneyModels({ data, nav, world, journey: j, set, result, editing, onNew, hint, self }: {
  data: AppData; nav: Nav; world: string; journey: Journey; set: (patch: Partial<Journey>) => void; result: JourneyResult; editing: boolean;
  onNew?: () => void; hint: (input: string) => string; self?: string;
}) {
  const all = modelsIn(data.items, world).filter((m) => m.key !== self).sort((a, b) => a.name.localeCompare(b.name));
  const eff = effectiveJourney(data.items, j);
  const parent = topParent(data.items, j);
  // A change written as differences from what it follows (the same as above isn't kept).
  const setOwn = (patch: Partial<Journey>) => set(ownPatch(data.items, j, patch));
  const keys = journeyModelKeys(eff, data.items);
  const missing = missingReadyMade(data.items, world);
  // How fast: one model or one package (owner, 12 Dec: "either the model or package gets selected").
  const tops = all.filter((m) => m.measure === "length" || m.measure === "places" || m.measure === "package");
  const groups = groupsOf(data.items, tops, []);
  const [chosen, setGroup] = useState<string | undefined>();
  const group = chosen && (chosen === ALL || groups.some((g) => g.group === chosen)) ? chosen : ALL;
  // As its models and package are now (owner, 12 Dec: no resetting every event after a model change).
  const setup = journeyLiveSetup(data.items, j) ?? derivedSetup(result.wires);
  const origin = setupOrigin(data.items, j);
  // Following the template's top box: the model or package it picks shows here, "from the template".
  const fromTemplate = parent?.via === "template" ? (parent.journey.setupFrom ?? setupOrigin(data.items, parent.journey)?.key) : undefined;
  const topKey = j.setupFrom ?? fromTemplate ?? origin?.key ?? setup?.model;
  const followsName = parent ? (parent.via === "template" ? `the template ${parent.name}` : parent.name) : origin?.name;
  // Following it, with differences (owner, 12 Dec, the 5 Dec rule): what it follows, and where this differs.
  const following = (!!parent || !!origin) && follows(j);
  const base = following ? followedSetup(data.items, j) : undefined;
  const diffs = following ? journeyDiffs(data.items, j) : [];
  const stranded = base ? withDiffs(base, diffs).stranded : [];
  const setDiffs = (next: typeof diffs) => set({ setupDiffs: next, setup: undefined, carried: undefined });
  // A change in the box: the models now in it go on the journey's list too (owner, 12 Dec: a weariness model
  // chosen here has to reach every stretch, including those with a set-up of their own).
  const onList = (top: ModelSlot) => [...new Set([...keys, ...setupModels(data.items, top).map((m) => m.key)])];
  const differs = following ? { has: (slot: string, name: string) => diffs.some((d) => d.slot === slot && d.name === name), revert: (slot: string, name: string) => setDiffs(diffs.filter((d) => !(d.slot === slot && d.name === name))) } : undefined;
  const waits = all.filter((m) => m.measure === "wait");
  const wait = eff.waitModel === "" ? undefined : result.wires.find((w) => w.reader === JOURNEY && w.variable === WAIT)?.model;
  const feeders = all.filter((m) => m.measure !== "package");
  const differs_ = (field: keyof Journey) => differsHere(data.items, j, field);
  const revert = (...fields: (keyof Journey)[]) => set(Object.fromEntries(fields.map((f) => [f, undefined])) as Partial<Journey>);
  const aboveEff = parent ? effectiveJourney(data.items, parent.journey) : undefined;

  // A model or package chosen for how fast: its set-up (a package's, or the model with what fed the same
  // names before), and the list keeps the wait.
  const chooseTop = (key: string | undefined) => {
    const m = all.find((x) => x.key === key);
    const clear = { setup: undefined, setupDiffs: undefined, setupFollows: undefined, model: undefined, carried: undefined };
    // The template's own pick: follow the template's top box again.
    if (fromTemplate && key === fromTemplate) return set({ ...clear, setupFrom: undefined });
    if (!m) return set({ ...clear, setupFrom: undefined, models: undefined });
    // A package brings its whole top box; its own settings show through what this level leaves unset.
    if (m.measure === "package") return set({ ...clear, setupFrom: m.key, models: undefined });
    // Followed from now (owner, 12 Dec); a model keeps what fed its names before (they stay on the list).
    const before = setup ? setupModels(data.items, setup).filter((x) => x.key !== m.key).map((x) => x.key) : [];
    set({ ...clear, setupFrom: m.key, splitAll: m.splitAll, models: [...new Set([m.key, ...before])] });
  };
  const chooseWait = (key: string | undefined) => {
    const rest = (j.models ?? []).filter((k) => all.find((x) => x.key === k)?.measure !== "wait");
    setOwn({ waitModel: key ?? "", models: rest.length ? rest : undefined, ...bindJourneyModel(j, JOURNEY, WAIT, undefined), model: undefined, carried: undefined });
  };
  // Saved as a package of its own (owner, 12 Dec: "from both a template and an event we should be able to
  // create a package (which they would have the option to then link to)").
  const saveAsPackage = async () => {
    const name = prompt("Name the package (its top box as it works out here):")?.trim();
    if (!name) return;
    const pkg: Model = { key: newKey(data.items, world, "model", name), kind: "model", world, name, measure: "package", rate: "", inputs: [], box: topBoxOf(data.items, j) };
    await data.setItems([...data.items, pkg]);
    if (confirm(`Saved as the package ${name}.\n\nLink to it? This top box then follows ${name} as it changes.`)) set(linkedToPackage(pkg.key));
  };
  const topChoices: Choice[] = addChoices(data.items, tops, [], group);

  return (
    <>
      <p className="sub">One model, or a package (its top model, fed by the rest). Each name the model reads has a box: a flat value for the whole trip (blank: found on the way, shown in grey), or a model feeding it, set up the same way in its own box below.</p>
      {editing && groups.length > 1 && (
        <div className="field">
          <span className="label">Show</span>
          <select className="model-group" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value={ALL}>All ({tops.length})</option>
            {groups.map((g) => <option key={g.group} value={g.group}>{g.group} ({g.count})</option>)}
          </select>
        </div>
      )}
      <PickField nav={nav} label="Model" editing={editing} value={topKey} none={group === ALL ? "(choose a model or package)" : `(choose: ${group})`}
        options={topKey && !topChoices.some((c) => c.key === topKey) ? [...topChoices, { key: topKey, name: all.find((m) => m.key === topKey)?.name ?? "?" }] : topChoices}
        screen="model" set={chooseTop} onNew={onNew} newLabel="+ New model…" />
      {fromTemplate && j.setupFrom && j.setupFrom !== fromTemplate && (
        <p className="sub">◆ Its own pick, not the template's. {editing && <button className="link" onClick={() => chooseTop(fromTemplate)}>Revert to the template's</button>}</p>
      )}
      {/* The same as a package already there (owner, 12 Dec): offer to link to it. */}
      {!self && samePackages(data.items, j, world).map((p) => (
        <p key={p.key} className="sub same-as">The same as the package {p.name}. {editing && <button className="link" onClick={() => set(linkedToPackage(p.key))}>Link to it</button>}</p>
      ))}
      {followsName && following && (
        <p className="sub">
          Follows {followsName} as it changes{diffs.length ? `, with ${diffs.length} difference${diffs.length === 1 ? "" : "s"} here (◆)` : ""}.
          {editing && diffs.length > 0 && <> <button className="link" onClick={() => setDiffs([])}>Revert all</button></>}
          {editing && <> <button className="link" onClick={() => set({ setupFollows: false, setup: setup, setupDiffs: undefined })}>Detach</button></>}
        </p>
      )}
      {stranded.length > 0 && <p className="sub warn">{stranded.length} difference{stranded.length === 1 ? "" : "s"} no longer {stranded.length === 1 ? "has" : "have"} a place in {followsName}: {stranded.map((d) => d.name).join(", ")}. {editing && <button className="link" onClick={() => setDiffs(diffs.filter((d) => !stranded.includes(d)))}>Drop {stranded.length === 1 ? "it" : "them"}</button>}</p>}
      {followsName && !following && (parent || j.setupFrom) && (
        <p className="sub">
          Detached from {followsName}: this one's own.
          {editing && <> <button className="link" onClick={() => { const b = followedSetup(data.items, { ...j, setupFollows: undefined }); set({ setupFollows: undefined, setupDiffs: b && j.setup ? diffsBetween(b, j.setup) : undefined, setup: undefined }); }}>Follow it again (keeping what's set here)</button></>}
        </p>
      )}
      {setup && (
        <SetupBox items={data.items} nav={nav} top={setup} editing={editing} models={feeders} hint={(name) => hint(name) || undefined}
          differs={differs}
          set={(top) => following && base ? set({ setupDiffs: diffsBetween(base, top), setup: undefined, carried: undefined, ...ownPatch(data.items, j, { models: onList(top) }) }) : set({ setup: top, models: [...new Set([topKey ?? top.model, ...setupModels(data.items, top).map((m) => m.key)])], model: undefined, carried: undefined })} />
      )}
      {setup && <OwnLevels data={data} journey={j} />}
      {!setup && <p className="sub">None yet: choose one above.</p>}
      {/* How finely it's worked out (owner, 12 Dec): the event's own, else its model's. */}
      <Locked editing={editing}>
        {(() => { const m = setup ? modelOf(data.items, setup.model) : undefined; const s = slicingFor(aboveEff ?? {}, m, worldSettings(data.items, world)); return (
          <SliceField slice={j.slice} by={j.sliceBy} above={`as ${s.from === "event" ? followsName : s.from === "model" ? m!.name : "the world's settings"}: ${sliceWords(s)}`} set={(p) => set({ ...p, carried: undefined })} />
        ); })()}
      </Locked>
      {/* The top of the split settings (owner, 12 Dec): network types, item types and each connector can change it. */}
      <Locked editing={editing}>
        <label className="choice">
          <input type="checkbox" checked={!!eff.splitAll} onChange={() => setOwn({ splitAll: !eff.splitAll })} />
          <span>{differs_("splitAll") ? "◆ " : ""}Stop at places on the way (interact with nodes) <span className="sub">· a place sitting on a connector (a town on a road) becomes a stop: its wait, features and running totals count; unticked, the journey goes straight past. A network type, item type, connector or the place itself can change this; places you put on the route are always stops unless set at the place</span></span>
          {differs_("splitAll") && <button className="link" onClick={() => revert("splitAll")}>Revert</button>}
        </label>
      </Locked>
      {/* Spans shown on every leg (owner, 15 Dec: "a tick box for all and per connection"); only declutters. */}
      <Locked editing={editing}>
        <label className="choice">
          <input type="checkbox" checked={!!eff.showSpans} onChange={() => setOwn({ showSpans: !eff.showSpans || undefined })} />
          <span>{differs_("showSpans") ? "◆ " : ""}Show spans <span className="sub">· each leg folds open a Spans box, a section for each span along it with its own settings. Unticked, they're hidden, never switched off: a leg whose spans have settings says so. Each leg can differ</span></span>
          {differs_("showSpans") && <button className="link" onClick={() => revert("showSpans")}>Revert</button>}
        </label>
      </Locked>
      {/* The models' second stage, for the whole event (owner, 13 Dec: "Models, packages and templates get a tick to apply output modifiers"). */}
      <Locked editing={editing}>
        <div className="field">
          <span className="label">{differs_("applyModifiers") ? "◆ " : ""}Apply modifiers</span>
          <span>
            <select value={eff.applyModifiers ?? ""} aria-label="Apply modifiers" onChange={(e) => setOwn({ applyModifiers: (e.target.value || undefined) as "yes" | "no" | undefined })}>
              <option value="">as each model says</option>
              <option value="yes">yes, for every model</option>
              <option value="no">no, for every model</option>
            </select>
            {differs_("applyModifiers") && <button className="link" onClick={() => revert("applyModifiers")}>Revert</button>}
            <span className="sub"> · what each model gives, changed by the features where it's worked out</span>
          </span>
        </div>
      </Locked>
      {/* How whilst-here changes to running totals are undone (owner, 15 Dec), over each running total's own. */}
      {carriedNamesIn(data.items, world).length > 0 && (
        <Locked editing={editing}>
          <UnwindField value={eff.unwind} set={(unwind) => setOwn({ unwind })} above="as each running total says" changed={differs_("unwind")} revert={() => revert("unwind")} />
        </Locked>
      )}
      <PickField nav={nav} label={`${differs_("waitModel") ? "◆ " : ""}Wait at places`} editing={editing} value={wait?.key} none="(no wait model: only the waits set on places)" options={waits.map((m) => ({ key: m.key, name: m.name }))} screen="model" set={chooseWait} />
      {differs_("waitModel") && editing && <p className="sub">Its own, not {followsName}'s. <button className="link" onClick={() => revert("waitModel")}>Revert</button></p>}
      {wait && wait.inputs.length > 0 && (
        <Sub title={`Values: ${wait.name}`} changed={wait.inputs.some((i) => (j.values ?? []).some((v) => v.input === i.name))}>
          <Locked editing={editing}><ValueBoxes model={wait} values={eff.values} set={(values) => setOwn({ values })} hint={hint} /></Locked>
          {differs_("values") && editing && <p className="sub">◆ set here: {(j.values ?? []).map((v) => `${v.input} ${v.value}`).join(", ")}. <button className="link" onClick={() => revert("values")}>Revert</button></p>}
        </Sub>
      )}
      <TravellerModelsNote data={data} world={world} own={j} what={eff.what} />
      {(editing || missing.length > 0) && (
        <Locked editing={editing}>
          <div className="buttons">
            {!self && <button onClick={saveAsPackage}>Save the top box as a package…</button>}
            {missing.length > 0 && <button onClick={() => data.setItems(addReadyMadeModels(data.items, world))}>+ Add the ready-made models and packages</button>}
          </div>
        </Locked>
      )}
    </>
  );
}

// A journey from before set-ups: its tree as its list wired it (how fast, then what fed each name).
export function derivedSetup(wires: Wire[]): ModelSlot | undefined {
  const top = wires.find((w) => w.reader === JOURNEY && w.variable === HOW_FAST)?.model;
  return top ? setupFrom(top, (name, reader) => wires.find((w) => w.reader === reader.key && w.variable === name)?.model) : undefined;
}


// Where a level has a set-up of its own (owner, 12 Dec: "even when a model is selected" a stretch still
// said nothing gives weariness): changes to the journey's box don't reach what those set (a name they
// leave unset is still fed as the journey feeds it).
function OwnLevels({ data, journey: j }: { data: AppData; journey: Journey }) {
  const name = (key: string) => itemName(data.items, key, "?");
  const levels = [
    ...(j.networks ?? []).filter((n) => n.setup).map((n) => `every ${name(n.networkType)}`),
    ...(j.stretches ?? []).filter((s) => s.setup).map((s) => {
      const link = data.items.find((i) => i.key === s.link);
      return link?.kind === "link" ? `${name(link.from)} – ${name(link.to)}` : name(s.link);
    }),
  ];
  if (!levels.length) return null;
  return <p className="sub warn">Set up separately, so what's set in this box doesn't reach them: {levels.join(", ")}. Change or clear their own set-up (under By network type, or the leg's own settings).</p>;
}
