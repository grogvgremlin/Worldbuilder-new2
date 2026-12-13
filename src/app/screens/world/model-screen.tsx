// World → Kinds → Events → Models and Model packages: their lists and a model's card (owner, 9 Dec: "I need
// the ability to put my own [models] in so I can play with it and have them editable and visible"; 12 Dec:
// packages in their own tab). Research: spec/research/propagation-first-principles.md §5 (models). Moved out
// of EventScreens.tsx (clean-up, 12 Dec), word for word.

import { useState } from "react";
import type { Item, Journey, Model, ModelInput } from "../../../items/items";
import { follows, journeyDiffs, journeyLiveSetup, setupModels } from "../../../world/model-setup";
import { SliceField } from "./slice-field";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { workOutJourney } from "../../../world/journeys";
import { addReadyMadeModels, missingReadyMade, eventsIn, modelProblems, modelsIn, newModel } from "../../../world/models";
import { sliceWords, slicingFor } from "../../../world/slices";
import { readsNamed } from "../../../world/journey-inputs";
import { plain, readFormula, workOut } from "../../../world/formula";
import { SwipeRow } from "../../swipe";
import { TextBox } from "./text-box";
import { Locked, useCardEdit } from "./card-edit";
import { CardFold } from "./card-fold";
import { FormulaBox, NamesToHand } from "./formula-box";
import { namesToHand, readLine, writeLine, type NameToHand } from "../../../world/model-lines";
import { carriedFormulas, carriedNamesIn } from "../../../world/carried";
import { fixClash, journeyModelKeys, journeyPool, outputClash, outputOf } from "../../../world/journey-models";
import { JourneyModels } from "./journey-models-fold";
import { useFollowersAsk } from "./followers-popup";
import { worldSettings, worldVariableNames } from "../../../world/world-settings";
import { sameTemplates as sameTemplatesIn, packageJourney, TOP_FIELDS } from "../../../world/event-layers";
import { modelOf } from "../../../world/lookups";
import { useDraftCard } from "./EventScreens";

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
  const was = modelOf(before, model.key);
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
    const source = modelOf(data.items, copyOf);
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

// The fields an input reads, typed with commas (owner, 10 Dec: "Moving pace and walking pace").
function readsList(text: string): string[] | undefined {
  const names = text.split(",").map((s) => s.trim()).filter(Boolean);
  return names.length ? names : undefined;
}
