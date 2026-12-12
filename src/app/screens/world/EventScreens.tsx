// World → Kinds → Events: events and the models their journeys are worked out by (owner, 9 Dec: "Put
// events in their own place in kinds for now"; "I need the ability to put my own [models] in so I can
// play with it and have them editable and visible"). Each opens its card.
// Research: spec/research/propagation-first-principles.md §5 (models), §6 (an event with a propagation
// item: what, the route, general, network and per-stretch settings), §7 (where each value comes from),
// §9 (what the item must show: started here, is here now, the evolution, how it adds up).
import { Fragment, useState } from "react";
import type { EventTemplate, Item, Journey, JourneyValue, Link, Model, ModelInput, ModelSlot, Thing, WorldEvent } from "../../../items/items";
import { follows, journeyDiffs, journeyLiveSetup, setupModels } from "../../../world/model-setup";
import { SetupBox } from "./setup-box";
import { JourneyGraph } from "./journey-graph-view";
import { useRemembered } from "./remembered";
import { routeColour } from "./events-on-diagram";
import { SliceField } from "./slice-field";
import { IconField, IconMark } from "./icon-look";
import { ItemPickField } from "./item-pick-popup";
import type { InputValue } from "../../../world/journeys";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { linkKindsIn, newKey, thingsIn } from "../../../world/world";
import { linkKindOf, plainLinks } from "../../../world/links";
import { linkKindIs } from "../../../world/kinds";
import { BUILT_IN, addReadyMadeModels, missingReadyMade, carriedAtTime, readsNamed, connectorsBetween, timeWords, eventsIn, modelProblems, modelsIn, newEvent, newModel, positionAt, reversedRoute, routeFromRoad, routeName, workOutJourney, legBreakdown, MAX_ROWS, readSlice, sliceWords, slicingFor, type JourneyResult, type Leg } from "../../../world/journeys";
import { KindSettings, NetworkSettings, NodeFold, OpenName, PickField, SourceWords, StretchRow, Sub, ValueBoxes, sourceWords } from "./journey-settings";
import { plain, readFormula, workOut } from "../../../world/formula";
import { SwipeRow } from "../../swipe";
import { TextBox } from "./text-box";
import { Locked, rememberBeforeMade, useCardEdit } from "./card-edit";
import { CardFold } from "./card-fold";
import { FlagIcon } from "./misfit-list";
import { openDiagramOnNetworks, showRoute } from "./route-pick";
import { heldDraft, holdDraft, settle, whenMade } from "./pending";
import { FormulaBox, NamesToHand } from "./formula-box";
import { namesToHand, readLine, writeLine, type NameToHand } from "../../../world/model-lines";
import { carriedFormulas, carriedNamesIn } from "../../../world/carried";
import { addJourneyModel, fixClash, journeyModelKeys, journeyPool, outputClash, outputOf } from "../../../world/journey-models";
import { derivedSetup, JourneyModels } from "./journey-models-fold";
import { useFollowersAsk } from "./followers-popup";
import { worldSettings, worldVariableNames } from "../../../world/world-settings";
import { sameTemplates as sameTemplatesIn, copyToTemplate, ownOverTemplate, differsHere, effectiveJourney, linkedToTemplate, ownPatch, packageJourney, templateJourneyFrom, templateOf, templatesIn, TOP_FIELDS } from "../../../world/event-layers";

// --- The lists, under Kinds → Events --------------------------------------------------------------

export function EventList({ data, nav, world }: { data: AppData; nav: Nav; world: string }) {
  const events = eventsIn(data.items, world).sort((a, b) => a.name.localeCompare(b.name));
  const nameOf = (key: string | undefined) => (key ? data.items.find((i) => i.key === key)?.name ?? "?" : "");
  const remove = async (e: WorldEvent) => confirm(`Remove the event ${e.name}?`) && (await data.setItems(data.items.filter((i) => i.key !== e.key)));
  return (
    <>
      <p className="sub">Things that happen in the world (Bob makes a journey). Here for now; they move to the timeline and the log when those come.</p>
      {events.length === 0 && <p className="sub">None yet.</p>}
      <ul className="list kind-rows">
        {events.map((e) => {
          const j = e.journey ? effectiveJourney(data.items, e.journey) : undefined; // with its template's what moves
          const result = e.journey ? workOutJourney(data.items, e.journey) : undefined;
          const route = j && j.places.length ? `${nameOf(j.places[0])} → ${nameOf(j.places[j.places.length - 1])}` : "";
          const arrives = result?.end !== undefined ? `arrives ${timeWords(result, result.end)}` : j && j.places.length > 1 ? "arrival not known" : "";
          return (
            <li key={e.key}>
              <SwipeRow action="Remove" onAction={() => remove(e)}>
                <button onClick={() => nav.open({ name: "event", key: e.key })}>
                  <span className="title"><span className="kind-lead">🧭</span>{e.name}</span>
                  <span className="sub">{[j?.what ? nameOf(j.what) : "", route, arrives, e.summary].filter(Boolean).join(" · ") || "no journey yet"}</span>
                </button>
              </SwipeRow>
            </li>
          );
        })}
      </ul>
      <div className="buttons"><button onClick={() => nav.open({ name: "new-event", world })}>+ New event (a journey)</button></div>
    </>
  );
}

// Models and model packages each have their own tab (owner, 12 Dec: "model packages should be split in the
// same way as features and their packages").
export function ModelList({ data, nav, world, show = "models" }: { data: AppData; nav: Nav; world: string; show?: "models" | "packages" }) {
  const models = modelsIn(data.items, world).filter((m) => (m.measure === "package") === (show === "packages")).sort((a, b) => a.name.localeCompare(b.name));
  const missing = missingReadyMade(data.items, world);
  const used = (m: Model) => eventsIn(data.items, world).filter((e) => usesModel(e.journey, m.key, data.items)).length;
  const remove = async (m: Model) => {
    const n = used(m);
    if (!confirm(`Remove the model ${m.name}?${n ? ` ${n} event${n === 1 ? " uses" : "s use"} it: they'll need another.` : ""}`)) return;
    await data.setItems(data.items.filter((i) => i.key !== m.key));
  };
  return (
    <>
      {show === "packages" ? <p className="sub">Several models that go together (a speed and the weariness it reads), added to a journey in one go.</p> : <p className="sub">How a journey is worked out: how fast (a formula over its inputs and t, the time since setting off) and how far (along each connector's length, or by places); how long a stop takes; and values carried along (weariness, money) that the others can read. Your own, to change and play with; copy one as a start for another.</p>}
      {models.length === 0 && <p className="sub">None yet.</p>}
      <ul className="list kind-rows">
        {models.map((m) => (
          <li key={m.key}>
            <SwipeRow action="Remove" onAction={() => remove(m)}>
              <button onClick={() => nav.open({ name: "model", key: m.key })}>
                <span className="title"><span className="kind-lead">ƒ</span>{m.name}</span>
                <span className="sub">{[m.measure === "package" ? packageWords(data.items, m) : m.measure === "carried" ? `carries ${m.carries || "?"}` : `${m.rate} ${m.measure === "wait" ? "long" : m.measure === "places" ? "places per unit time" : "per unit time"}`, m.steps === "whole" ? "read each whole unit" : "", used(m) ? `${used(m)} event${used(m) === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}</span>
              </button>
            </SwipeRow>
          </li>
        ))}
      </ul>
      <div className="buttons">
        {show === "packages" ? <button onClick={() => nav.open({ name: "new-model", world, asPackage: true })}>+ New model package</button> : <button onClick={() => nav.open({ name: "new-model", world })}>+ New model</button>}
        {missing.length > 0 && <button onClick={() => data.setItems(addReadyMadeModels(data.items, world))}>+ Add the ready-made ones ({missing.map((m) => m.name).join(", ")})</button>}
      </div>
    </>
  );
}

// A package in a line: its top model, and what's set in its top box.
function packageWords(items: Item[], m: Model): string {
  const j = packageJourney(items, m);
  const top = items.find((i) => i.key === (j.setupFrom ?? j.setup?.model))?.name;
  const wait = j.waitModel ? items.find((i) => i.key === j.waitModel)?.name : undefined;
  return [top ? `top box: ${top}` : "top box: no model yet", wait ? `wait: ${wait}` : "", j.splitAll ? "stops on the way" : "", j.slice ? `slices ${j.slice}` : ""].filter(Boolean).join(" · ");
}

// On the journey's list (or in a package there), or chosen anywhere on it.
function usesModel(j: Journey | undefined, model: string, items?: Item[]): boolean {
  if (!j) return false;
  if (journeyModelKeys(j, items).includes(model)) return true;
  if ([...(j.networks ?? []), ...(j.stretches ?? []), ...(j.stops ?? []), ...(j.kinds ?? [])].some((x) => x.model === model)) return true;
  if (!items) return false;
  if (journeyPool(items, j).some((m) => m.key === model) || j.setupFrom === model) return true;
  return setupModels(items, journeyLiveSetup(items, j)).some((m) => m.key === model);
}

// At Save of a model or package the events use (owner, 12 Dec, "Ask"): change them too (and offer to drop
// the differences of those that differ), or keep them as they were, each detached onto a copy of how it was.
async function askAboutEvents(data: AppData, model: Model, before: Item[]): Promise<void> {
  const was = before.find((i): i is Model => i.kind === "model" && i.key === model.key);
  if (!was || JSON.stringify(was) === JSON.stringify(model)) return;
  const users = eventsIn(before, model.world).filter((e) => usesModel(e.journey, model.key, before));
  if (!users.length) return;
  const names = users.map((e) => e.name).join(", ");
  const s = users.length === 1 ? "" : "s";
  if (confirm(`${users.length} event${s} use${s ? "" : "s"} ${model.name}: ${names}.\n\nOK: change ${s ? "them" : "it"} too.\nCancel: keep ${s ? "them" : "it"} as ${s ? "they were" : "it was"} (on a copy of how ${model.name} was).`)) {
    const differing = users.filter((e) => e.journey && follows(e.journey) && journeyDiffs(data.items, e.journey).length > 0);
    if (differing.length && confirm(`${differing.map((e) => e.name).join(", ")} ${differing.length === 1 ? "differs" : "differ"} from it here and there (◆).\n\nOK: drop the differences, so ${differing.length === 1 ? "it matches" : "they match"} it exactly.\nCancel: keep them.`)) {
      const ids = new Set(differing.map((e) => e.key));
      await data.setItems(data.items.map((i) => (i.kind === "event" && ids.has(i.key) && i.journey ? { ...i, journey: { ...i.journey, setupDiffs: [], setup: undefined } } : i)));
    }
    return;
  }
  // Kept as they were: a copy of the model as it was, and each event detached onto it.
  const copy: Model = { ...structuredClone(was), key: newModel(data.items, model.world, `${was.name} as it was`).key, name: `${was.name} (as it was)` };
  const swap = (j: Journey): Journey => JSON.parse(JSON.stringify(j).split(JSON.stringify(model.key)).join(JSON.stringify(copy.key)));
  const ids = new Set(users.map((e) => e.key));
  const items = data.items.map((i) => {
    if (i.kind !== "event" || !ids.has(i.key) || !i.journey) return i;
    const old = users.find((e) => e.key === i.key)!.journey!;
    const setup = journeyLiveSetup(before, old);
    return { ...i, journey: swap({ ...i.journey, setupFollows: false, setup, setupDiffs: undefined }) };
  });
  await data.setItems([...items, copy]);
}

// A card held until it has a name, then saved (as kinds and features are: owner, 28 Nov).
// Unsaved, it's held against its screen (`holder`), so going to a model and back finds it as it was.
export function useDraftCard<T extends Model | WorldEvent | EventTemplate>(data: AppData, nav: Nav, key: string | undefined, draft: T | undefined, screen: "model" | "event" | "event-template", token?: string, holder?: object) {
  const [, setChanged] = useState(0);
  const [local, setKept] = useState<T | undefined>(() => {
    if (key || !draft) return draft;
    const held = heldDraft<T>(holder) ?? draft;
    holdDraft(holder, held); // held from the start, so what's made elsewhere can be picked on it
    return held;
  });
  const setLocal = (next: T) => (holdDraft(holder, next), setKept(next));
  const saved = key ? (data.items.find((i) => i.key === key && i.kind === screen) as T | undefined) : undefined;
  const item = saved ?? local;
  const change = async (patch: Partial<T>) => {
    // From the item as it is now, not as this screen last drew it (owner, 12 Dec: "every key press it
    // flicks on and off and doesn't always register"; a sub-model just chosen was lost the same way).
    const current = saved ? ((data.items.find((i) => i.key === saved.key && i.kind === screen) as T | undefined) ?? item) : item;
    if (!current) return;
    const next = { ...current, ...patch } as T;
    if (saved) {
      // Drawn at once: the items change before they're written to the device, so the box keeps up.
      const writing = data.setItems(data.items.map((i) => (i.key === saved.key ? next : i)));
      setChanged((n) => n + 1);
      await writing;
      return;
    }
    if (!next.name.trim()) return setLocal(next);
    const made = { ...next, key: newKey(data.items, next.world, screen, next.name), name: next.name.trim() } as T;
    rememberBeforeMade(made.key, data.items);
    await data.setItems(settle(token, [...data.items, made], made.key)); // what waited on it (picked on an event)
    nav.back();
    nav.open({ name: screen, key: made.key, edit: true });
  };
  return { item, isDraft: !saved, change };
}

// --- A model's card ----------------------------------------------------------------------------------

// What its formula comes to, in words (owner, 12 Dec: "how are you identifying 'places' here … likewise
// 'rest' - how does that model work?").
function measureWords(model: Model): string {
  if (model.measure === "wait") return "How long a stop takes, in units of time: its inputs are read from the place (its fields, then its features' fields added up: a rest house's rest), so Rest at stops waits as long as the place's rest comes to.";
  if (model.measure === "places") return "Places reached per unit time: every stretch counts as one, however long (no connector's length is read).";
  return "Length per unit time: each stretch is as long as its connector's length field.";
}

export function ModelScreen({ data, nav, modelKey, world, copyOf, startEditing, token, holder, asPackage }: { data: AppData; nav: Nav; modelKey?: string; world?: string; copyOf?: string; startEditing?: boolean; token?: string; holder?: object; asPackage?: boolean }) {
  const [draft] = useState<Model | undefined>(() => {
    if (modelKey) return undefined;
    const source = data.items.find((i): i is Model => i.kind === "model" && i.key === copyOf);
    if (source) return { ...structuredClone(source), key: "", name: "" };
    return newModel(data.items, world ?? "", "", asPackage ? { measure: "package", rate: "", inputs: [], has: [] } : {});
  });
  const { item: model, isDraft, change } = useDraftCard<Model>(data, nav, modelKey, draft, "model", token, holder);
  // A package changed: each follower chosen in a list (owner, 12 Dec); a model: the events asked as before.
  const followers = useFollowersAsk(data);
  // A model that reads what it gives can't be saved, but each change on the way is kept (owner, 12 Dec:
  // "I can't change both at once").
  const { editing, bar } = useCardEdit(data, isDraft, startEditing, modelKey, () => nav.back(), () => (model ? outputClash(model) : undefined), (before) => model && (model.measure === "package" ? followers.ask(model.name, model.key, before) : askAboutEvents(data, model, before)));
  if (!model) return <p className="hint">This model isn't in the world any more.</p>;
  const clash = outputClash(model);
  const problems = [...modelProblems(model, [...carriedNamesIn(data.items, model.world).filter((n) => n !== model.carries), ...worldVariableNames(data.items, model.world)]), ...(clash ? [clash] : [])];
  const setInput = (n: number, patch: Partial<ModelInput>) => {
    const inputs = model.inputs.map((x, i) => (i === n ? cleanInput({ ...x, ...patch }) : x));
    change({ inputs });
  };
  const users = eventsIn(data.items, model.world).filter((e) => usesModel(e.journey, model.key, data.items));
  const names = namesToHand(data.items, model.world, model);

  return (
    <article className="card">
      <p className="sub">{isDraft ? `A new model${copyOf ? ", copied" : ""}: nothing is saved until it has a name.` : "A model: how a journey is worked out."}</p>
      {bar}
      {followers.popup}
      {/* The names to hand beside the set-up while editing (owner, 12 Dec: "shown in a side bar"). */}
      <div className={editing && model.measure !== "package" ? "model-setup" : undefined}>
      <div className="model-main">
      <Locked editing={editing}>
        <TextBox className="name-box" autoFocus={isDraft} value={model.name} placeholder="Its name (e.g. Horse in mud)" onSave={(v) => v && change({ name: v })} />
        <TextBox className="filter" value={model.about ?? ""} placeholder="What it does (one line)" onSave={(v) => change({ about: v || undefined })} />
        <div className="field">
          <span className="label">What it works out</span>
          <select value={model.measure} onChange={(e) => change({ measure: e.target.value as Model["measure"] })}>
            <option value="length">Travel, along each connector's length</option>
            <option value="places">Travel, by places: each stretch counts as one</option>
            <option value="wait">A wait at a stop: how long, from the place and its features</option>
            <option value="carried">A carried value: a number carried from place to place (weariness, money)</option>
            <option value="package">A package: several models added to a journey together</option>
          </select>
        </div>
        {model.measure === "package" ? null : model.measure === "carried" ? <CarriedParts model={model} change={change} carried={carriedNamesIn(data.items, model.world)} names={names} /> : <>
        {/* One line, what it gives named first (owner, 12 Dec: "parsed via an ="). */}
        <div className="field formula-line">
          <span className="label">Formula</span>
          <FormulaBox value={writeLine(model)} names={names} placeholder="pace = speed * mud" onSave={(v) => {
            const line = readLine(v);
            if (line.problem) return (alert(line.problem), false);
            change({ rate: line.formula, ...(line.output !== undefined ? { output: line.output === (model.measure === "wait" ? "wait" : "speed") ? undefined : line.output } : {}) });
          }} />
        </div>
        <p className="sub">{measureWords(model)} Time is a plain count of units of time from setting off. Names to hand: {editing ? "beside this (or below on a phone); start typing one and it's offered" : "its inputs, t, length and the values carried"}. Use + − × ÷ ^, brackets, and {"min, max, floor, ceil, round, abs, sqrt, exp, ln"}.</p>
        </>}
        {(model.measure === "length" || model.measure === "places") && <label className="choice"><input type="checkbox" checked={model.steps === "whole"} onChange={() => change({ steps: model.steps === "whole" ? undefined : "whole" })} /> <span>Read at each whole unit of time: where he is at the end of each, arriving "during time unit 2"</span></label>}
        {(model.measure === "length" || model.measure === "places") && <SliceField slice={model.slice} by={model.sliceBy} above={`as the world's settings: ${sliceWords(slicingFor({}, undefined, worldSettings(data.items, model.world)))}`} set={(p) => change(p)} hint="An event can set its own." />}
        {/* The model's own (owner, 12 Dec: "top level and model setting - 'interact with nodes'"). */}
        {(model.measure === "length" || model.measure === "places") && (
          <Locked editing={editing}>
            <label className="choice">
              <input type="checkbox" checked={!!model.splitAll} onChange={() => change({ splitAll: !model.splitAll || undefined })} />
              <span>Stop at places on the way (interact with nodes) <span className="sub">· a town on a road becomes a stop: its wait, features and carried values count; a journey choosing this model starts this way, and can change it</span></span>
            </label>
          </Locked>
        )}
      </Locked>
      {model.measure === "package" && <PackageBox data={data} nav={nav} model={model} change={change} editing={editing} />}
      {problems.length > 0 && <ul className="plain warn">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      {clash && editing && <div className="buttons"><button onClick={() => { const fixed = fixClash(model); change({ rate: fixed.rate, inputs: fixed.inputs }); }}>Fix it: read {`base_${outputOf(model)}`} in its place</button></div>}

      {model.measure !== "package" && <>
      <CardFold card="model" id="model-inputs" title={`Inputs (${model.inputs.length})`} startOpen>
        <p className="sub">Each is looked for on the journey (a stretch, its network type, the whole trip), then the transport, what's moved and the connector, by the field named; else its default.</p>
        <Locked editing={editing}>
          {model.inputs.map((input, n) => (
            <div className="model-input" key={n}>
              <TextBox className="field-box input-name" value={input.name} placeholder="name" onSave={(v) => setInput(n, { name: v })} />
              <TextBox className="field-box" value={input.default ?? ""} placeholder="default" onSave={(v) => setInput(n, { default: v || undefined })} />
              <TextBox className="field-box" value={readsNamed(input).join(", ")} placeholder={`reads field ${input.name || "…"} (several: commas, first found)`} onSave={(v) => setInput(n, { reads: readsList(v) })} />
              <TextBox className="field-box input-about" value={input.about ?? ""} placeholder="what it is" onSave={(v) => setInput(n, { about: v || undefined })} />
              <button className="link" onClick={() => change({ inputs: model.inputs.filter((_, i) => i !== n) })}>✕</button>
            </div>
          ))}
          <div className="buttons"><button onClick={() => change({ inputs: [...model.inputs, { name: `input${model.inputs.length + 1}` }] })}>+ Input</button></div>
        </Locked>
      </CardFold>
      </>}
      </div>
      {editing && model.measure !== "package" && <NamesToHand names={names} />}
      </div>
      {model.measure !== "package" && <>

      <CardFold card="model" id="model-try" title="How it goes, with its defaults" startOpen>
        {model.measure === "carried" ? <CarriedTry model={model} /> : <ModelTry model={model} />}
      </CardFold>
      </>}

      {!isDraft && (
        <CardFold card="model" id="model-used" title={`Used by (${users.length})`}>
          <ul className="plain">{users.map((e) => <li key={e.key}><button className="link" onClick={() => nav.open({ name: "event", key: e.key })}>{e.name}</button></li>)}</ul>
          <div className="buttons"><button onClick={() => nav.open({ name: "new-model", world: model.world, copyOf: model.key })}>Copy as a new model</button></div>
        </CardFold>
      )}
    </article>
  );
}

// A package is the event card's top box (owner, 12 Dec: "the top box on an event card, this is basically the
// packages, so let's make them equivalent"): the same box, kept on the package (`box`).
function PackageBox({ data, nav, model, change, editing }: { data: AppData; nav: Nav; model: Model; change: (patch: Partial<Model>) => void; editing: boolean }) {
  const j = packageJourney(data.items, model);
  const result = workOutJourney(data.items, j);
  const set = (patch: Partial<Journey>) => {
    const next: Record<string, unknown> = { ...packageJourney(data.items, model), ...patch };
    const box: Record<string, unknown> = {};
    for (const f of TOP_FIELDS) if (next[f] !== undefined) box[f] = next[f];
    change({ box: box as Model["box"], has: undefined, setup: undefined, splitAll: undefined });
  };
  return (
    <CardFold card="model" id="package-box" title="Top box" startOpen>
      <p className="sub">What an event or template gets when it takes this package: its top model and what feeds it, the wait at places, values, stopping on the way, slices. Each can change any of it (◆).</p>
      <JourneyModels data={data} nav={nav} world={model.world} journey={j} set={set} result={result} editing={editing} hint={() => ""} self={model.key} />
    </CardFold>
  );
}

// A carried value's parts (owner, 11 Dec): its name, its value setting off, how it changes per unit
// time while moving and while waiting, and its value on reaching a place. Each a formula.
function CarriedParts({ model, change, carried, names }: { model: Model; change: (patch: Partial<Model>) => void; carried: string[]; names: NameToHand[] }) {
  const others = carried.filter((n) => n !== model.carries);
  const part = (label: string, value: string | undefined, placeholder: string, set: (v: string) => void) => (
    <div className="field">
      <span className="label">{label}</span>
      <FormulaBox value={value ?? ""} names={names} placeholder={placeholder} onSave={set} />
    </div>
  );
  const name = model.carries?.trim() || "it";
  return (
    <>
      <div className="field">
        <span className="label">Its name</span>
        <TextBox className="field-box" value={model.carries ?? ""} placeholder="one word: weariness, money" onSave={(v) => change({ carries: v.trim() || undefined })} />
      </div>
      {part("Setting off", model.start, "its value at the start (blank: 0)", (v) => change({ start: v || undefined }))}
      {part("While moving", model.rate, `its change per unit time on the move (blank: none), e.g. tiring`, (v) => change({ rate: v }))}
      {part("While waiting", model.waiting, `its change per unit time at a stop (blank: none), e.g. -${name} / recovery`, (v) => change({ waiting: v || undefined }))}
      {part("On arriving", model.arriving, `its new value on reaching a place (blank: unchanged), e.g. ${name} - toll`, (v) => change({ arriving: v || undefined }))}
      <p className="sub">Other models read it as <b>{name}</b>, as it stood at the end of the previous slice of time. It's carried on a journey only if a model there reads it. Each formula reads the inputs below (from the stretch or place, as any model's are), {name} itself, t, length (moving), wait (how long the stop is){others.length ? `, and the other values carried: ${others.join(", ")}` : ""}.</p>
    </>
  );
}

// A carried value over the first units of time on the move, with its defaults (others carried: 0).
function CarriedTry({ model }: { model: Model }) {
  const { formulas } = carriedFormulas(model);
  const name = model.carries?.trim() || "it";
  const values: Record<string, number> = { length: 10 };
  for (const i of model.inputs) if (i.default !== undefined && Number.isFinite(Number.parseFloat(i.default))) values[i.name] = Number.parseFloat(i.default);
  let now = formulas.start ? workOut(formulas.start, { ...values, t: 0 }) : 0;
  const times = [0, 0.5, 1, 1.5, 2, 3, 4, 5, 6];
  const row: number[] = [];
  let t = 0;
  for (const at of times) {
    for (; t < at - 1e-9; t += 1 / 64) now += (formulas.rate ? workOut(formulas.rate, { ...values, [name]: now, t }) : 0) / 64;
    row.push(now);
  }
  if (!Number.isFinite(now)) return <p className="sub">Fix the formulas (or give the inputs defaults) to see how it goes.</p>;
  return (
    <div className="grid-wrap">
      <table className="grid">
        <thead><tr><th>t</th>{times.map((x) => <th key={x}>{x}</th>)}</tr></thead>
        <tbody><tr><td>{name}, on the move</td>{row.map((v, n) => <td key={n}>{plain(Math.round(v * 100) / 100)}</td>)}</tr></tbody>
      </table>
    </div>
  );
}

function cleanInput(input: ModelInput): ModelInput {
  return Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) as ModelInput;
}

// The rate over the first days, worked out with the defaults (length 10): how the formula behaves.
function ModelTry({ model }: { model: Model }) {
  const read = readFormula(model.rate);
  if (!read.formula) return <p className="sub">Fix the formula to see how it goes.</p>;
  const values: Record<string, number> = { length: 10 };
  for (const i of model.inputs) if (i.default !== undefined && Number.isFinite(Number.parseFloat(i.default))) values[i.name] = Number.parseFloat(i.default);
  const times = [0, 0.5, 1, 1.5, 2, 3, 4, 5, 6];
  return (
    <div className="grid-wrap">
      <table className="grid">
        <thead><tr><th>t</th>{times.map((t) => <th key={t}>{t}</th>)}</tr></thead>
        <tbody><tr><td>{model.measure === "wait" ? "time waiting" : `${model.measure === "places" ? "places" : "length"} per unit time`}</td>{times.map((t) => <td key={t}>{plain(workOut(read.formula!, { ...values, t }))}</td>)}</tr></tbody>
      </table>
    </div>
  );
}

// --- An event's card, with its journey -----------------------------------------------------------------

export function EventScreen({ data, nav, eventKey, world, draft: given, startEditing, holder }: { data: AppData; nav: Nav; eventKey?: string; world?: string; draft?: Partial<WorldEvent>; startEditing?: boolean; holder?: object }) {
  const [draft] = useState<WorldEvent | undefined>(() => (eventKey ? undefined : newEvent(data.items, world ?? "", "", { journey: { places: [], links: [] }, ...given })));
  const { item: event, isDraft, change } = useDraftCard<WorldEvent>(data, nav, eventKey, draft, "event", undefined, holder);
  const followers = useFollowersAsk(data);
  // Copied up to its template (owner, 12 Dec: "give the option to port to the template - if update is
  // clicked then flag existing links, and ask to update or detach"): the template takes the event's ◆, the
  // event follows it with nothing of its own there, and every other follower is asked (followers-popup.tsx).
  const copyUp = async () => {
    const now = data.items.find((i): i is WorldEvent => i.kind === "event" && i.key === eventKey);
    const done = now?.journey && copyToTemplate(data.items, now.journey);
    if (!now || !done) return;
    const before = data.items;
    const after = before.map((i) => (i.key === done.template.key ? done.template : i.key === now.key ? { ...now, journey: done.journey } : i));
    await data.setItems(after);
    await followers.ask(done.template.name, done.template.key, before, after, now.key);
  };
  // At Save: changed what it sets over its template in this edit? Offer to copy it up.
  const offerCopyUp = async (before: Item[]) => {
    const was = before.find((i): i is WorldEvent => i.kind === "event" && i.key === eventKey);
    const now = data.items.find((i): i is WorldEvent => i.kind === "event" && i.key === eventKey);
    const t = templateOf(data.items, now?.journey?.template);
    if (!now?.journey || !t) return;
    const fields = ownOverTemplate(data.items, now.journey);
    const changed = fields.filter((f) => JSON.stringify(now.journey![f]) !== JSON.stringify(was?.journey?.[f]));
    if (!changed.length) return;
    if (confirm(`${now.name} now sets ${changed.map(fieldWords).join(", ")} over the template ${t.name}.\n\nOK: copy it to ${t.name} as well (the other events following ${t.name} are then asked: update or detach).\nCancel: keep it on this event only (◆).`)) await copyUp();
  };
  const { editing, bar } = useCardEdit(data, isDraft, startEditing, eventKey, () => nav.back(), undefined, offerCopyUp);
  if (!event) return <p className="hint">This event isn't in the world any more.</p>;
  const j = event.journey;
  const setJourney = (patch: Partial<Journey>) => change({ journey: { ...(j ?? { places: [], links: [] }), ...patch } });

  return (
    <article className="card">
      <p className="sub">{isDraft ? "A new event: nothing is saved until it has a name." : "An event."}</p>
      {bar}
      <Locked editing={editing}>
        <TextBox className="name-box" autoFocus={isDraft} value={event.name} placeholder="Its name (e.g. Bob goes to Streissen)" onSave={(v) => v && change({ name: v })} />
        <TextBox className="filter" value={event.summary ?? ""} placeholder="One line about it" onSave={(v) => change({ summary: v || undefined })} />
      </Locked>
      {!j ? (
        <Locked editing={editing}><div className="buttons"><button onClick={() => setJourney({})}>+ A journey</button></div></Locked>
      ) : (
        <JourneyPart data={data} nav={nav} event={event} journey={j} set={setJourney} editing={editing} holder={isDraft ? holder : undefined} copyUp={isDraft ? undefined : copyUp} />
      )}
      {/* A wiki section as everything else has (owner, 12 Dec). */}
      <CardFold card="event" id="wiki" title="Wiki entry" big>
        {editing ? (
          <TextBox multiline className="description-box" value={event.description ?? ""} placeholder="Its entry: what happened, who was there, what came of it…" onSave={(v) => change({ description: v || undefined })} />
        ) : event.description ? <div className="description">{event.description}</div> : <p className="sub">No entry yet: Edit to write one.</p>}
      </CardFold>
      {followers.popup}
    </article>
  );
}

// A field of the journey in words, for the offer to copy up.
function fieldWords(f: keyof Journey): string {
  const words: Partial<Record<keyof Journey, string>> = { what: "what moves", transport: "the transport", networks: "by network type", kinds: "by item type", values: "values", waitModel: "the wait at places", splitAll: "stops on the way", slice: "the slice", sliceBy: "what's sliced", models: "models", setup: "the set-up", setupDiffs: "the set-up", setupFrom: "the package", bindings: "the set-up" };
  return words[f] ?? String(f);
}

function JourneyPart({ data, nav, event, journey: own, set: setStored, editing, holder, copyUp }: { data: AppData; nav: Nav; event: WorldEvent; journey: Journey; set: (patch: Partial<Journey>) => void; editing: boolean; holder?: object; copyUp?: () => Promise<void> }) {
  const world = event.world;
  // Read as worked out through its template and package (event-layers.ts); a change is kept as the
  // event's own difference from them (the same as above isn't kept, so it goes on following).
  const j = effectiveJourney(data.items, own);
  const set = (patch: Partial<Journey>) => setStored(ownPatch(data.items, own, patch));
  const result = workOutJourney(data.items, own);
  const topSetup = journeyLiveSetup(data.items, own) ?? derivedSetup(result.wires); // what each level starts from
  // What's made from here is picked on the event: the saved one, or the draft held for when you're back.
  const newMover = () => nav.open({ name: "new-item", world, title: "Something that moves, for this journey", token: whenMade(onEvent(event, holder, (_, key) => ({ what: key }), true)) });
  const newTransport = () => nav.open({ name: "new-item", world, title: "A transport, for this journey", token: whenMade(onEvent(event, holder, (_, key) => ({ transport: key }))) });
  const newModelHere = () => nav.open({ name: "new-model", world, token: whenMade(onEvent(event, holder, (journey, key, items) => addJourneyModel(items, journey, key))) });
  const all = modelsIn(data.items, world).sort((a, b) => a.name.localeCompare(b.name));
  const models = all.filter((m) => m.measure === "length" || m.measure === "places"); // for travelling
  const waitModels = all.filter((m) => m.measure === "wait"); // for stops (owner, 10 Dec)
  const nameOf = (key: string | undefined) => (key ? routeName(data.items, key) : "");
  const nodes = [...result.nodes.map((n) => n.place), ...j.places.slice(-1)];
  const followed = templateOf(data.items, own.template);
  const layering = { mine: own, ...(followed ? { template: { key: followed.key, name: followed.name, journey: followed.journey } } : {}) };

  return (
    <>
      <CardFold card="event" id="journey-what" title="The journey" startOpen>
        {/* The template it follows (owner, 12 Dec: "this is the templates"): its lower part and top box. */}
        <TemplatePick data={data} nav={nav} world={world} own={own} set={setStored} editing={editing} copyUp={copyUp} />
        {/* Those that can move, and the transports, first (owner, 10 Dec); "+ New…" makes one and picks it. */}
        {/* A button beside each to build one (owner, 11 Dec: "needs to have a build item next to it"). */}
        <ItemPickField items={data.items} nav={nav} world={world} label={`${differsHere(data.items, own, "what") ? "◆ " : ""}What moves`} use="what" editing={editing} value={j.what} none="(nothing chosen)" set={(what) => set({ what })} onNew={newMover} />
        {differsHere(data.items, own, "what") && editing && <p className="sub">Its own, not the template's. <button className="link" onClick={() => setStored({ what: undefined })}>Revert</button></p>}
        <ItemPickField items={data.items} nav={nav} world={world} label={`${differsHere(data.items, own, "transport") ? "◆ " : ""}Transport`} use="transport" editing={editing} value={j.transport} none="(none named)" set={(transport) => set({ transport })} onNew={newTransport} />
        {differsHere(data.items, own, "transport") && editing && <p className="sub">Its own, not the template's. <button className="link" onClick={() => setStored({ transport: undefined })}>Revert</button></p>}
        <IconField label="Its dot" title="The journey's dot" look={j.dot} set={(dot) => set({ dot })} editing={editing} fallback="circle" />
        {/* The route's colour on the Diagram and on each stretch below; the dot's colour unless set (owner, 12 Dec). */}
        <div className="field route-colour-field">
          <span className="label">Its route</span>
          <span className="route-swatch" style={{ background: routeColour(j) }} />
          {editing && <input type="color" value={routeColour(j)} aria-label="The route's colour" onChange={(e) => set({ routeColour: e.target.value })} />}
          {editing && j.routeColour && <button className="link" onClick={() => set({ routeColour: undefined })}>as its dot</button>}
          {!editing && <span className="sub">{j.routeColour ? "its own colour" : "as its dot"}</span>}
        </div>
      </CardFold>

      {/* Models added freely, keyed to what each reads (owner, 11 Dec). */}
      <CardFold card="event" id="journey-models" title={`Models (${journeyModelKeys(j, data.items).length})`} startOpen>
        <JourneyModels data={data} nav={nav} world={world} journey={own} set={setStored} result={result} editing={editing}
          onNew={newModelHere} hint={(input) => usedFor(result, input, (k) => nameOf(k))} />
      </CardFold>

      {/* Above the route (owner, 9 Dec: "By network type should be further up"). */}
      <CardFold card="event" id="journey-networks" title="By network type">
        <NetworkSettings data={data} nav={nav} world={world} journey={j} set={set} models={models} editing={editing} topSetup={topSetup} layering={layering} />
      </CardFold>
      <CardFold card="event" id="journey-kinds" title="By item type">
        <KindSettings data={data} nav={nav} world={world} journey={j} set={set} editing={editing} waitModels={waitModels} nodes={nodes} layering={layering} />
      </CardFold>



      <CardFold card="event" id="journey-route" title={`Route (${j.places.length} place${j.places.length === 1 ? "" : "s"})`} startOpen>
        <RouteEditor data={data} nav={nav} event={event} journey={j} set={set} result={result} editing={editing} models={models} waitModels={waitModels} />
      </CardFold>

      <JourneyResults data={data} nav={nav} result={result} nameOf={nameOf} dot={j.dot} />
    </>
  );
}

// The template an event follows (owner, 12 Dec), with Open; Save as a template… makes one from the event as
// it works out, and offers to link to it (owner: "an event should have the ability to do the same for a
// template"). Choosing one keeps what the event sets itself, as its differences.
function TemplatePick({ data, nav, world, own, set, editing, copyUp }: { data: AppData; nav: Nav; world: string; own: Journey; set: (patch: Partial<Journey>) => void; editing: boolean; copyUp?: () => Promise<void> }) {
  const templates = templatesIn(data.items, world).sort((a, b) => a.name.localeCompare(b.name));
  const choose = (key: string | undefined) => {
    const t = templateOf(data.items, key);
    // Picking the template's own package again is no difference.
    set({ template: key, ...(t && own.setupFrom && own.setupFrom === t.journey.setupFrom ? { setupFrom: undefined } : {}) });
  };
  const saveAsTemplate = async () => {
    const name = prompt("Name the template (what moves, transport, by network type and item type, and the top box, as they work out here):")?.trim();
    if (!name) return;
    const t: EventTemplate = { key: newKey(data.items, world, "event-template", name), kind: "event-template", world, name, journey: templateJourneyFrom(data.items, own) };
    await data.setItems([...data.items, t]);
    if (confirm(`Saved as the template ${name}.\n\nLink to it? This event then follows ${name} as it changes, keeping only its route and its own stretches and places.`)) set(linkedToTemplate(t.key));
  };
  return (
    <>
      <PickField nav={nav} label="Template" editing={editing} value={own.template} none="(none: everything set here)" options={templates.map((t) => ({ key: t.key, name: t.name }))} screen="event-template" set={choose}
        onNew={() => nav.open({ name: "new-event-template", world })} newLabel="+ New template…" />
      {sameTemplatesIn(data.items, own, world).map((t) => (
        <p key={t.key} className="sub same-as">The same as the template {t.name}. {editing && <button className="link" onClick={() => set(linkedToTemplate(t.key))}>Link to it</button>}</p>
      ))}
      {copyUp && own.template && ownOverTemplate(data.items, own).length > 0 && (
        <p className="sub">◆ Sets {[...new Set(ownOverTemplate(data.items, own).map(fieldWords))].join(", ")} over the template. {editing && <button className="link" onClick={() => void copyUp()}>Copy to the template…</button>}</p>
      )}
      {editing && <div className="buttons"><button className="link" onClick={saveAsTemplate}>Save as a template…</button></div>}
    </>
  );
}

// Once a new item or model is saved, it's picked on the event (what moves, transport, a model): on the
// saved event, or, while the event has no name, on its held draft. A new item for what moves is ticked as
// one that can move.
type JourneyPatch = (journey: Journey, key: string, items: Item[]) => Partial<Journey>;
function onEvent(event: WorldEvent, holder: object | undefined, patch: JourneyPatch, canMove = false) {
  const patched = (e: WorldEvent, items: Item[], key: string): WorldEvent => {
    const journey = e.journey ?? { places: [], links: [] };
    return { ...e, journey: { ...journey, ...patch(journey, key, items) } };
  };
  return (items: Item[], key: string): Item[] => {
    const draft = heldDraft<WorldEvent>(holder);
    if (draft) holdDraft(holder, patched(draft, items, key));
    return items.map((i) => {
      if (!draft && i.kind === "event" && i.key === event.key) return patched(i, items, key);
      if (canMove && i.kind === "thing" && i.key === key) return { ...i, canMove: true };
      return i;
    });
  };
}

// What a trip-wide input comes to on the first stretch that reads it, as a hint: "10 (the model's default)".
function usedFor(result: JourneyResult, input: string, nameOf: (key: string) => string): string {
  for (const leg of result.legs) {
    const v = leg.inputs.find((x) => x.input === input);
    if (v) return `${plain(v.value)} from ${sourceWords(v, nameOf)}`;
  }
  return "";
}

// The route: each place, and between each two the connector taken (nodes plus edges: owner, 9 Dec),
// with that stretch's own settings and a wait at each place on the way.
function RouteEditor({ data, nav, event, journey: j, set, result, editing, models, waitModels }: { data: AppData; nav: Nav; event: WorldEvent; journey: Journey; set: (patch: Partial<Journey>) => void; result: JourneyResult; editing: boolean; models: Model[]; waitModels: Model[] }) {
  const world = event.world;
  const nameOf = (key: string) => data.items.find((i) => i.key === key)?.name ?? "?";
  const last = j.places[j.places.length - 1];
  // Places to go to next: those a connector joins to the last place first, then any item.
  const near = last ? [...new Set(plainLinks(data.items, world).filter((l) => l.from === last || l.to === last).map((l) => (l.from === last ? l.to : l.from)))] : [];
  const things = thingsIn(data.items, world).sort((a, b) => a.name.localeCompare(b.name));
  const roads = things.filter((t) => t.container?.type === "links" || data.items.some((i) => i.kind === "link" && i.partOf?.includes(t.key)));
  const addPlace = (key: string) => {
    if (!key) return;
    const link = last ? connectorsBetween(data.items, world, last, key)[0]?.key ?? "" : undefined;
    set({ places: [...j.places, key], links: link === undefined ? j.links : [...j.links, link] });
  };
  const removePlace = (n: number) => {
    const places = j.places.filter((_, i) => i !== n);
    // The connectors either side go; the places either side are joined afresh, if anything joins them.
    const links = places.slice(1).map((to, i) => {
      if (i < n - 1) return j.links[i];
      if (i >= n) return j.links[i + 1];
      return connectorsBetween(data.items, world, places[i], to)[0]?.key ?? "";
    });
    set({ places, links });
  };
  // Moving a place up or down (owner, 9 Dec: "be able to reorder the route"): each pair keeps its
  // connector where it still joins them, else is joined afresh, else is a gap.
  const movePlace = (n: number, by: number) => {
    const to = n + by;
    if (to < 0 || to >= j.places.length) return;
    const places = [...j.places];
    [places[n], places[to]] = [places[to], places[n]];
    const links = places.slice(1).map((b, i) => {
      const a = places[i];
      const kept = j.links.find((k) => {
        const l = data.items.find((x): x is Link => x.kind === "link" && x.key === k);
        return !!l && ((l.from === a && l.to === b) || (l.from === b && l.to === a));
      });
      return kept ?? connectorsBetween(data.items, world, a, b)[0]?.key ?? "";
    });
    set({ places, links });
  };
  const setLink = (n: number, key: string) => set({ links: j.places.slice(1).map((_, i) => (i === n ? key : j.links[i] ?? "")) });
  // Each place of the route: when it's reached (its stretch's last part), and its node (the first leg
  // setting off from it).
  const legsOf = (n: number) => result.legs.filter((l) => l.route === n);
  const reachedAt = (n: number) => (n === 0 ? 0 : legsOf(n - 1).at(-1)?.end);
  const nodeOf = (n: number) => {
    const first = legsOf(n)[0];
    return first ? result.nodes[first.index] : undefined;
  };

  return (
    <>
      {/* On a diagram of its own (owner, 12 Dec: "open it locally … or have the back option back into the card"). */}
      <p className="sub route-diagram-links">
        {event.key && <button className="link" onClick={() => nav.open({ name: "event-diagram", key: event.key })}>{j.places.length ? "Open on a diagram (build the route there)" : "Build the route on a diagram"}</button>}
        {j.places.length > 1 && <> · <button className="link" onClick={() => (showRoute(world, j.places), openDiagramOnNetworks(data.items, world, j), nav.home())}>Show on the Diagram tab</button></>}
      </p>
      <ol className="route-list">
        {j.places.map((place, n) => {
          const reached = reachedAt(n);
          const node = nodeOf(n);
          return (
            <li key={`${place}|${n}`}>
              <div className="route-place">
                <button className="link" onClick={() => nav.open({ name: "place", key: place })}>{nameOf(place)}</button>
                <span className="sub">{reached !== undefined ? (n === 0 ? "sets off, " + timeWords(result, 0) : timeWords(result, reached)) : n > 0 ? "not known" : ""}{node?.wait ? ` · waits ${plain(node.wait)}` : ""}</span>
                <Locked editing={editing}>
                  <span className="order-arrows">
                    <button className="link" aria-label="Up" disabled={n === 0} onClick={() => movePlace(n, -1)}>↑</button>
                    <button className="link" aria-label="Down" disabled={n === j.places.length - 1} onClick={() => movePlace(n, 1)}>↓</button>
                  </span>
                  <button className="link" aria-label={`Take ${nameOf(place)} off the route`} onClick={() => removePlace(n)}>✕</button>
                </Locked>
              </div>
              <NodeFold data={data} nav={nav} journey={j} place={place} node={node} set={set} editing={editing} waitModels={waitModels} end={n === j.places.length - 1} carried={result.carried} />
              {n < j.places.length - 1 && <StretchRow data={data} nav={nav} world={world} journey={j} n={n} legs={legsOf(n)} nodes={result.nodes} set={set} setLink={setLink} editing={editing} waitModels={waitModels} carried={result.carried} models={models} topSetup={journeyLiveSetup(data.items, j) ?? derivedSetup(result.wires)} />}
            </li>
          );
        })}
      </ol>
      <Locked editing={editing}>
        <div className="field">
          <span className="label">{last ? "Then to" : "Sets off from"}</span>
          <select value="" onChange={(e) => addPlace(e.target.value)}>
            <option value="">(choose a place)</option>
            {near.length > 0 && <optgroup label={`Joined to ${nameOf(last)}`}>{near.map((k) => <option key={k} value={k}>{nameOf(k)}</option>)}</optgroup>}
            <optgroup label="Any item">{things.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}</optgroup>
          </select>
        </div>
        {roads.length > 0 && (
          <div className="field">
            <span className="label">Along a road</span>
            <select value="" onChange={(e) => e.target.value && set(routeFromRoad(data.items, world, e.target.value))}>
              <option value="">(choose a road: the route becomes its stretches)</option>
              {roads.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
            </select>
          </div>
        )}
        <div className="buttons">
          {/* On the Diagram, showing the networks (owner, 9 Dec): tap the places or connectors in order. */}
          <button disabled={!event.key} onClick={() => nav.open({ name: "event-diagram", key: event.key })}>Pick on a diagram</button>
          {j.places.length > 1 && <button onClick={() => set(reversedRoute(j))}>Reverse</button>}
          {j.places.length > 0 && <button onClick={() => confirm("Clear the route?") && set({ places: [], links: [] })}>Clear</button>}
        </div>
      </Locked>
    </>
  );
}

// --- What it shows (§9): where he is now, the evolution, how it adds up ---------------------------------

function JourneyResults({ data, nav, result, nameOf, dot }: { data: AppData; nav: Nav; result: JourneyResult; nameOf: (key: string | undefined) => string; dot?: Journey["dot"] }) {
  // A flag opens what it's about (owner, 9 Dec: "be able to go to a connector with error"): the
  // connector of its stretch; a gap, the place it stops at.
  const flagLink = (leg: number | undefined) => {
    if (leg === undefined) return null;
    const l = result.legs[leg];
    if (!l) return null;
    return l.link ? <button className="link" onClick={() => nav.open({ name: "link", key: l.link!.key })}>Open the connector</button> : <button className="link" onClick={() => nav.open({ name: "place", key: l.from })}>Open {nameOf(l.from)}</button>;
  };
  const lastKnown = result.end ?? [...result.arrivals].reverse().find((a) => a.time !== undefined)?.time ?? 0;
  const top = Math.max(1, Math.ceil(lastKnown + (result.end === undefined ? 1 : 0)));
  const [time, setTime] = useState(0);
  const t = Math.min(time, top);
  const at = positionAt(data.items, result, t);
  const flags = result.flags;
  // Carried values (owner, 11 Dec): as left from each stretch's start and as reached at its end.
  // A column per carried value, by its model (named by its model too where two carry the same name).
  const carriedCols = result.carried.plan.map((p) => ({ key: p.key, label: result.carried.plan.filter((x) => x.name === p.name).length > 1 ? `${p.name} (${p.model.name})` : p.name }));
  const nowCarried = carriedAtTime(result, t);
  const num = (v: number | undefined) => (v === undefined ? "?" : plain(Math.round(v * 100) / 100));
  const carriedAt = (index: number) => result.carried.at.find((a) => a.index === index);
  const [openLegs, setOpenLegs] = useState<number[]>([]);
  const [addsUpAs, setAddsUpAs] = useRemembered<"table" | "graph">("adds-up-as", "table");
  const flipLeg = (n: number) => setOpenLegs(openLegs.includes(n) ? openLegs.filter((x) => x !== n) : [...openLegs, n]);

  return (
    <>
      {flags.some((f) => f.level !== "info") && (
        <ul className="plain journey-flags">
          {flags.filter((f) => f.level !== "info").map((f, n) => <li key={n}><FlagIcon level={f.level} /> {f.why} {flagLink(f.leg)}</li>)}
        </ul>
      )}
      {result.legs.length > 0 && (
        <section className="journey-now">
          <div className="journey-time">
            {/* Shown to 2 places (owner, 12 Dec); "any" step, so the browser never offers "nearest valid values". */}
            <span className="label">Time {(Math.round(t * 100) / 100).toFixed(result.whole ? 0 : 2)}</span>
            <input type="range" min={0} max={top} step={result.whole ? 1 : "any"} value={t} onChange={(e) => setTime(Number(e.target.value))} aria-label="Time since setting off" />
          </div>
          <p className="journey-where"><b>{at.text}</b></p>
          {nowCarried && <p className="sub journey-carried">{carriedCols.map((c) => `${c.label} ${num(nowCarried[c.key])}`).join(" · ")}</p>}
          <RouteStrip result={result} t={t} nameOf={nameOf} dot={dot} />
          <p className="sub">{result.end !== undefined ? `Started ${nameOf(result.arrivals[0]?.place)}, at time 0 · arrives ${nameOf(result.arrivals[result.arrivals.length - 1]?.place)}, ${timeWords(result, result.end)}.` : "The arrival isn't known: see the flags."}</p>
        </section>
      )}
      {result.legs.length > 0 && (
        <CardFold card="event" id="journey-adds-up" title="How it adds up" startOpen>
          <nav className="segments small" aria-label="Show as">
            <button className={addsUpAs === "table" ? "on" : ""} onClick={() => setAddsUpAs("table")}>Table</button>
            <button className={addsUpAs === "graph" ? "on" : ""} onClick={() => setAddsUpAs("graph")}>Graph</button>
          </nav>
          {addsUpAs === "graph" ? <JourneyGraph result={result} t={t} /> : (
          <div className="grid-wrap">
            <table className="grid journey-table">
              <thead><tr><th>Stretch, and how</th><th>Wait</th><th>Takes</th><th>Arrives</th>{carriedCols.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
              <tbody>
                {result.legs.map((leg) => (
                  <Fragment key={leg.index}>
                  <tr>
                    <td className="journey-how">
                      <b>{nameOf(leg.from)} – {nameOf(leg.to)}</b>{leg.length !== undefined ? <span className="sub"> · {plain(leg.length)}</span> : null}
                      <div>{leg.model ? <OpenName nav={nav} screen="model" item={leg.model} /> : "—"}</div>
                      {leg.track?.length ? <button className="link breakdown-toggle" aria-expanded={openLegs.includes(leg.index)} onClick={() => flipLeg(leg.index)}>{openLegs.includes(leg.index) ? "▾" : "▸"} Breakdown</button> : null}
                    </td>
                    <td>{leg.wait ? <>{plain(leg.wait)}{result.nodes[leg.index]?.how === "worked out" ? <div className="sub">{result.nodes[leg.index].model?.name}: {result.nodes[leg.index].rateText}</div> : null}</> : ""}</td>
                    <td>{leg.start !== undefined && leg.end !== undefined ? plain(leg.end - leg.start) : "?"}</td>
                    <td>{leg.end !== undefined ? timeWords(result, leg.end) : "?"}</td>
                    {carriedCols.map(({ key: n }) => <td key={n}>{num(carriedAt(leg.index)?.left?.[n])} → {num(carriedAt(leg.index + 1)?.arrived?.[n])}</td>)}
                  </tr>
                  {openLegs.includes(leg.index) && (
                    <tr className="breakdown-row"><td colSpan={4 + carriedCols.length}><LegBreakdown nav={nav} leg={leg} carriedCols={carriedCols} nameOf={nameOf} /></td></tr>
                  )}
                  </Fragment>
                ))}
                <tr className="sub-row"><td>Total</td><td>{plain(result.legs.reduce((s, l) => s + l.wait, 0)) || ""}</td><td>{result.end !== undefined ? plain(result.end) : "?"}</td><td>{result.end !== undefined ? timeWords(result, result.end) : "?"}</td>{carriedCols.map(({ key: n }) => <td key={n}>{num(result.carried.end?.[n])}</td>)}</tr>
              </tbody>
            </table>
          </div>
          )}
          {flags.some((f) => f.level === "info") && (
            <ul className="plain sub">{flags.filter((f) => f.level === "info").map((f, n) => <li key={n}><FlagIcon level="info" /> {f.why} {flagLink(f.leg)}</li>)}</ul>
          )}
        </CardFold>
      )}
    </>
  );
}

// One stretch broken down (owner, 12 Dec: "pop into a breakdown of an individual calc … Add the stuff
// underneath the summary as it's the same stuff"): the formula with its values, where each value came from,
// then a row on setting off, at the end of each whole unit of time, and on arriving.
function LegBreakdown({ nav, leg, carriedCols, nameOf }: { nav: Nav; leg: Leg; carriedCols: { key: string; label: string }[]; nameOf: (key: string | undefined) => string }) {
  const [every, setEvery] = useState<"unit" | "slice">("unit");
  const rows = legBreakdown(leg, every);
  // Every name the formula read, in each row (owner, 12 Dec: "all the inputs … as well as the result").
  const names = [...new Set(rows.flatMap((r) => Object.keys(r.env ?? {})))].filter((n) => n !== "t" && n !== "length");
  const extraCarried = carriedCols.filter((c) => !names.includes(c.label));
  const slices = leg.track ? leg.track.length - 1 : 0;
  const n2 = (v: number | undefined) => (v === undefined ? "?" : plain(Math.round(v * 100) / 100));
  const perWord = leg.model?.measure === "places" ? "places per unit" : "per unit";
  return (
    <div className="leg-breakdown">
      {leg.model && <p><b>{leg.model.name}</b>: {leg.rateText}</p>}
      {leg.inputs.length > 0 && <ul className="plain sub">{leg.inputs.map((v) => <li key={v.input}>{v.input} {plain(v.value)}: <SourceWords nav={nav} v={v} nameOf={(k) => nameOf(k)} /></li>)}</ul>}
      {rows.length > 0 && (
        <>
        <nav className="segments small">
          <button className={every === "unit" ? "on" : ""} onClick={() => setEvery("unit")}>Each unit of time</button>
          <button className={every === "slice" ? "on" : ""} onClick={() => setEvery("slice")}>Each slice ({slices}{slices > MAX_ROWS ? `: the first ${MAX_ROWS}` : ""})</button>
        </nav>
        <div className="breakdown-scroll">
        <table className="grid breakdown-table">
          <thead><tr><th>Time</th><th>Along{leg.length !== undefined ? ` (of ${plain(leg.length)})` : ""}</th><th>{every === "unit" ? "This unit" : "This slice"}</th>{names.map((n) => <th key={n}>{n}</th>)}<th>= {leg.model ? outputOf(leg.model) : "speed"} ({perWord})</th>{extraCarried.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{n2(r.t)}{i === 0 ? " (sets off)" : i === rows.length - 1 && leg.end !== undefined ? " (arrives)" : ""}</td>
                <td>{r.along !== undefined ? n2(r.along) : `${Math.round(r.done * 100)}%`}</td>
                <td>{r.gone !== undefined ? n2(r.gone) : ""}</td>
                {names.map((n) => <td key={n}>{n2(r.env?.[n])}</td>)}
                <td><b>{n2(r.speed)}</b></td>
                {extraCarried.map((c) => <td key={c.key}>{n2(r.carried[c.key])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        </>
      )}
      <p className="sub">Worked out in slices of {leg.slicing ? sliceWords(leg.slicing) : "1/256 of a unit of time"}{leg.slicing?.from === "event" ? " (set on this event)" : leg.slicing?.from === "model" ? ` (set on ${leg.model?.name})` : " (the default: set it on the event's models, or on the model's card)"}. Each row is as it was at that moment: what the formula read, and what it gave.</p>
    </div>
  );
}

// The route drawn as a line, its places spaced by when he reaches them (the evolution, §9): solid up
// to where he is, dashed after, a dot where he is. Places past a gap are spaced evenly.
function RouteStrip({ result, t, nameOf, dot }: { result: JourneyResult; t: number; nameOf: (key: string | undefined) => string; dot?: Journey["dot"] }) {
  const W = 400;
  const pad = 16;
  const known = result.arrivals.map((a) => a.time);
  const end = result.end ?? Math.max(1, ...known.filter((x): x is number => x !== undefined)) * 1.25;
  const xs: number[] = [];
  known.forEach((time, n) => {
    if (time !== undefined) xs.push(pad + ((W - 2 * pad) * time) / (end || 1));
    else {
      const prev = xs[n - 1] ?? pad;
      const left = known.length - n;
      xs.push(prev + (W - pad - prev) / left);
    }
  });
  const at = positionAt([], result, t);
  let dotX = xs[0];
  if (at.state === "arrived") dotX = xs[xs.length - 1];
  else if (at.leg !== undefined && at.state === "on the way") {
    // Placed by time on the line (the line is spaced by time), so the dot moves as the slider does.
    const leg = result.legs[at.leg];
    const share = leg.start !== undefined && leg.end !== undefined ? (t - leg.start) / Math.max(1e-9, leg.end - leg.start) : 0;
    dotX = xs[at.leg] + (xs[at.leg + 1] - xs[at.leg]) * share;
  } else if (at.at) dotX = xs[result.arrivals.findIndex((a) => a.place === at.at)] ?? xs[0];
  else if (at.state === "unknown" && at.leg !== undefined) dotX = xs[at.leg];
  return (
    <svg className="route-strip" viewBox={`0 0 ${W} 70`} role="img" aria-label="The route, spaced by time">
      {result.legs.map((leg, n) => (
        <line key={n} x1={xs[n]} x2={xs[n + 1]} y1={35} y2={35} className={leg.end === undefined ? "unknown" : (leg.end ?? 0) <= t ? "done" : "ahead"} />
      ))}
      {xs.map((x, n) => (
        <g key={n}>
          <circle cx={x} cy={35} r={5} className="route-stop" />
          <text x={x} y={n % 2 ? 62 : 18} textAnchor={n === 0 ? "start" : n === xs.length - 1 ? "end" : "middle"}>{nameOf(result.arrivals[n]?.place)}</text>
        </g>
      ))}
      <JourneyDot x={dotX} y={35} dot={dot} />
    </svg>
  );
}

// The dot showing where it is, drawn with the one icon look (owner, 12 Dec); a circle unless shaped.
export function JourneyDot({ x, y, dot, r = 8 }: { x: number; y: number; dot?: Journey["dot"]; r?: number }) {
  return <IconMark x={x} y={y} look={dot} r={r} fallback="circle" className="journey-dot" />;
}

// The fields an input reads, typed with commas (owner, 10 Dec: "Moving pace and walking pace").
function readsList(text: string): string[] | undefined {
  const names = text.split(",").map((s) => s.trim()).filter(Boolean);
  return names.length ? names : undefined;
}

