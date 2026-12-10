// A journey's models on its card (owner, 11 Dec): "it should just be 'add another model' (so you can add
// as many as you want)"; "the number of required models/asked for models should be keyed to the input
// variables"; "a model which is an input to a top model may also require model inputs"; "the top model
// takes one weariness model and some other factor takes a different one … obviously they may also be the
// same".
// Shows: the list (models and packages, each removable), "Add another model", then the wiring: what the
// journey reads (how fast; the wait, if a wait model is on the list) and, under each model, what it reads,
// with the model giving it (a choice where the list has more than one) or, where nothing gives it, the
// models that could. Then each model's values for the whole trip.
// Engine: src/world/journey-models.ts. Build log "11 Dec 2026: World — a journey's models by variable".
import type { Journey, Model } from "../../../items/items";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import type { Choice } from "../../../world/movers";
import { addReadyMadeModels, modelsIn, READY_MADE, type JourneyResult } from "../../../world/journeys";
import { addJourneyModel, bindJourneyModel, journeyModelKeys, openModels, removeJourneyModel, variableOf, variableWords, wiredModels, type Wire } from "../../../world/journey-models";
import { PickField, Sub, ValueBoxes } from "./journey-settings";
import { Locked } from "./card-edit";

const PACKAGES = "Packages";

// What a model on the list gives, in words: "gives How fast", "a package: Speed, Weariness, carried".
function givesWords(data: AppData, m: Model): string {
  if (m.measure === "package") return `package: ${openModels(data.items, [m.key]).map((x) => x.name).join(", ") || "empty"}`;
  const v = variableOf(m);
  return v ? `gives ${variableWords(v)}` : "gives nothing yet (name what it carries)";
}

// The models not on the list, under the variable each gives (packages last).
function addChoices(all: Model[], onList: string[]): Choice[] {
  const group = (m: Model) => (m.measure === "package" ? PACKAGES : variableWords(variableOf(m) ?? "Not named yet"));
  const order = (g: string) => (g === "How fast" ? 0 : g === "Wait at places" ? 1 : g === PACKAGES ? 3 : 2);
  return all
    .filter((m) => !onList.includes(m.key))
    .map((m) => ({ key: m.key, name: m.name, group: group(m) }))
    .sort((a, b) => order(a.group) - order(b.group) || a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
}

export function JourneyModels({ data, nav, world, journey: j, set, result, editing, onNew, hint }: {
  data: AppData; nav: Nav; world: string; journey: Journey; set: (patch: Partial<Journey>) => void; result: JourneyResult; editing: boolean;
  onNew?: () => void; hint: (input: string) => string;
}) {
  const all = modelsIn(data.items, world).sort((a, b) => a.name.localeCompare(b.name));
  const keys = journeyModelKeys(j, data.items);
  const listed = keys.map((k) => all.find((m) => m.key === k)).filter((m): m is Model => !!m);
  const missing = READY_MADE.filter((r) => !all.some((m) => m.name === r.name));
  const used = wiredModels(result.wires).filter((m) => m.inputs.length > 0);
  return (
    <>
      <p className="sub">The models this journey is worked out by. Each gives one thing: how fast, the wait at places, or a value carried along (weariness). A package brings several. The journey reads how fast, and the wait if a wait model is here; a model may read others in turn.</p>
      {listed.length === 0 && <p className="sub">None yet: add one below.</p>}
      <ul className="plain journey-models">
        {listed.map((m) => (
          <li key={m.key}>
            <button className="link" onClick={() => nav.open({ name: "model", key: m.key })}>{m.name}</button>
            <span className="sub"> · {givesWords(data, m)}</span>
            {editing && <> <button className="link" aria-label={`Take ${m.name} off the journey`} onClick={() => set(removeJourneyModel(data.items, j, m.key))}>✕</button></>}
          </li>
        ))}
      </ul>
      <PickField nav={nav} label="Add another model" editing={editing} value={undefined} none="(choose a model or package)" options={addChoices(all, keys)} screen="model"
        set={(key) => key && set(addJourneyModel(data.items, j, key))} onNew={onNew} newLabel="+ New model…" />
      {missing.length > 0 && <Locked editing={editing}><div className="buttons"><button onClick={() => data.setItems(addReadyMadeModels(data.items, world))}>+ Add the ready-made models and packages</button></div></Locked>}

      <p className="wire-head">Which model gives what</p>
      {result.wires.map((w, n) => <WireRow key={n} data={data} nav={nav} journey={j} wire={w} set={set} editing={editing} />)}

      {used.map((m) => (
        <Sub key={m.key} title={`Values: ${m.name}`} changed={m.inputs.some((i) => (j.values ?? []).some((v) => v.input === i.name))}>
          {m.about && <p className="sub">{m.about}</p>}
          <Locked editing={editing}><ValueBoxes model={m} values={j.values} set={(values) => set({ values })} hint={hint} /></Locked>
        </Sub>
      ))}
    </>
  );
}

// One reader reading one variable: the model giving it (chosen among those on the list that could), or
// what could give it, to add.
function WireRow({ data, nav, journey: j, wire: w, set, editing }: { data: AppData; nav: Nav; journey: Journey; wire: Wire; set: (patch: Partial<Journey>) => void; editing: boolean }) {
  // Under a model: "↳ weariness", for the model reading it.
  const choose = (key: string) => set(bindJourneyModel(j, w.reader, w.variable, key === w.choices[0]?.key ? undefined : key));
  return (
    <div className="field wire-row" style={{ paddingLeft: `${w.depth * 1.2}em` }}>
      <span className="label">{w.depth === 0 ? variableWords(w.variable) : <>↳ {w.variable}<span className="sub wire-for">for {w.readerName}</span></>}</span>
      {w.model && w.choices.length > 1 && (
        <select value={w.model.key} disabled={!editing} onChange={(e) => choose(e.target.value)}>
          {w.choices.map((m) => <option key={m.key} value={m.key}>{m.name}</option>)}
        </select>
      )}
      {w.model && <button className="link pick-open" onClick={() => nav.open({ name: "model", key: w.model!.key })}>{w.choices.length > 1 ? "Open" : w.model.name}</button>}
      {!w.model && (
        <span className="sub wire-needed">
          nothing here gives it{w.potential.length ? ": add " : "."}
          {w.potential.map((m, n) => (
            <span key={m.key}>{n > 0 && " or "}<button className="link" disabled={!editing} onClick={() => set(addJourneyModel(data.items, j, m.key))}>{m.name}</button></span>
          ))}
        </span>
      )}
    </div>
  );
}
