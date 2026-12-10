// World → Kinds → Events: events and the models their journeys are worked out by (owner, 9 Dec: "Put
// events in their own place in kinds for now"; "I need the ability to put my own [models] in so I can
// play with it and have them editable and visible"). Each opens its card.
// Research: spec/research/propagation-first-principles.md §5 (models), §6 (an event with a propagation
// item: what, the route, general, network and per-stretch settings), §7 (where each value comes from),
// §9 (what the item must show: started here, is here now, the evolution, how it adds up).
import { useState } from "react";
import type { Item, Journey, JourneyValue, Link, Model, ModelInput, Thing, WorldEvent } from "../../../items/items";
import type { InputValue } from "../../../world/journeys";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { linkKindsIn, newKey, thingsIn } from "../../../world/world";
import { linkKindOf, plainLinks } from "../../../world/links";
import { linkKindIs } from "../../../world/kinds";
import { BUILT_IN, READY_MADE, addReadyMadeModels, carriedAtTime, readsNamed, connectorsBetween, timeWords, eventsIn, modelProblems, modelsIn, newEvent, newModel, positionAt, reversedRoute, routeFromRoad, routeName, workOutJourney, type JourneyResult } from "../../../world/journeys";
import { KindSettings, NetworkSettings, NodeFold, OpenName, PickField, SourceWords, StretchRow, Sub, ValueBoxes, sourceWords } from "./journey-settings";
import { plain, readFormula, workOut } from "../../../world/formula";
import { SwipeRow } from "../../swipe";
import { TextBox } from "./text-box";
import { Locked, rememberBeforeMade, useCardEdit } from "./card-edit";
import { CardFold } from "./card-fold";
import { FlagIcon } from "./misfit-list";
import { openDiagramOnNetworks, showRoute, startRoutePick } from "./route-pick";
import { settle, whenMade } from "./pending";
import { moverChoices, transportChoices } from "../../../world/movers";
import { carriedFormulas, carriedInPlay, carriedModelsIn, carriedNamesIn, modelsUsedBy } from "../../../world/carried";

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
          const j = e.journey;
          const result = j ? workOutJourney(data.items, j) : undefined;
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

export function ModelList({ data, nav, world }: { data: AppData; nav: Nav; world: string }) {
  const models = modelsIn(data.items, world).sort((a, b) => a.name.localeCompare(b.name));
  const missing = READY_MADE.filter((m) => !models.some((x) => x.name === m.name));
  const used = (m: Model) => eventsIn(data.items, world).filter((e) => usesModel(e.journey, m.key, data.items)).length;
  const remove = async (m: Model) => {
    const n = used(m);
    if (!confirm(`Remove the model ${m.name}?${n ? ` ${n} event${n === 1 ? " uses" : "s use"} it: they'll need another.` : ""}`)) return;
    await data.setItems(data.items.filter((i) => i.key !== m.key));
  };
  return (
    <>
      <p className="sub">How a journey is worked out: how fast (a formula over its inputs and t, the time since setting off) and how far (along each connector's length, or by places); how long a stop takes; and values carried along (weariness, money) that the others can read. Your own, to change and play with; copy one as a start for another.</p>
      {models.length === 0 && <p className="sub">None yet.</p>}
      <ul className="list kind-rows">
        {models.map((m) => (
          <li key={m.key}>
            <SwipeRow action="Remove" onAction={() => remove(m)}>
              <button onClick={() => nav.open({ name: "model", key: m.key })}>
                <span className="title"><span className="kind-lead">ƒ</span>{m.name}</span>
                <span className="sub">{[m.measure === "carried" ? `carries ${m.carries || "?"}` : `${m.rate} ${m.measure === "wait" ? "long" : m.measure === "places" ? "places per unit time" : "per unit time"}`, m.steps === "whole" ? "read each whole unit" : "", used(m) ? `${used(m)} event${used(m) === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}</span>
              </button>
            </SwipeRow>
          </li>
        ))}
      </ul>
      <div className="buttons">
        <button onClick={() => nav.open({ name: "new-model", world })}>+ New model</button>
        {missing.length > 0 && <button onClick={() => data.setItems(addReadyMadeModels(data.items, world))}>+ Add the ready-made ones ({missing.map((m) => m.name).join(", ")})</button>}
      </div>
    </>
  );
}

// Chosen anywhere on the journey, or (with `items`) carried on it because a model there reads it.
function usesModel(j: Journey | undefined, model: string, items?: Item[]): boolean {
  if (!j) return false;
  const world = items?.find((i): i is Thing => i.kind === "thing" && i.key === j.places[0])?.world;
  if (items && world && carriedInPlay(items, world, j, modelsUsedBy(items, j)).plan.some((p) => p.model.key === model)) return true;
  return j.model === model || j.waitModel === model || [...(j.networks ?? []), ...(j.stretches ?? []), ...(j.stops ?? []), ...(j.kinds ?? [])].some((x) => x.model === model);
}

// A card held until it has a name, then saved (as kinds and features are: owner, 28 Nov).
function useDraftCard<T extends Model | WorldEvent>(data: AppData, nav: Nav, key: string | undefined, draft: T | undefined, screen: "model" | "event", token?: string) {
  const [, setChanged] = useState(0);
  const [local, setLocal] = useState<T | undefined>(draft);
  const saved = key ? (data.items.find((i) => i.key === key && i.kind === screen) as T | undefined) : undefined;
  const item = saved ?? local;
  const change = async (patch: Partial<T>) => {
    if (!item) return;
    const next = { ...item, ...patch } as T;
    if (saved) return (await data.setItems(data.items.map((i) => (i.key === saved.key ? next : i))), setChanged((n) => n + 1));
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

export function ModelScreen({ data, nav, modelKey, world, copyOf, startEditing, token }: { data: AppData; nav: Nav; modelKey?: string; world?: string; copyOf?: string; startEditing?: boolean; token?: string }) {
  const [draft] = useState<Model | undefined>(() => {
    if (modelKey) return undefined;
    const source = data.items.find((i): i is Model => i.kind === "model" && i.key === copyOf);
    if (source) return { ...structuredClone(source), key: "", name: "" };
    return newModel(data.items, world ?? "", "");
  });
  const { item: model, isDraft, change } = useDraftCard<Model>(data, nav, modelKey, draft, "model", token);
  const { editing, bar } = useCardEdit(data, isDraft, startEditing, modelKey, () => nav.back());
  if (!model) return <p className="hint">This model isn't in the world any more.</p>;
  const problems = modelProblems(model, carriedNamesIn(data.items, model.world).filter((n) => n !== model.carries));
  const setInput = (n: number, patch: Partial<ModelInput>) => change({ inputs: model.inputs.map((x, i) => (i === n ? cleanInput({ ...x, ...patch }) : x)) });
  const users = eventsIn(data.items, model.world).filter((e) => usesModel(e.journey, model.key, data.items));

  return (
    <article className="card">
      <p className="sub">{isDraft ? `A new model${copyOf ? ", copied" : ""}: nothing is saved until it has a name.` : "A model: how a journey is worked out."}</p>
      {bar}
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
          </select>
        </div>
        {model.measure === "carried" ? <CarriedParts model={model} change={change} carried={carriedNamesIn(data.items, model.world)} /> : <>
        <div className="field">
          <span className="label">{model.measure === "wait" ? "How long" : "How fast"}</span>
          <TextBox className="field-box formula-box" value={model.rate} placeholder="a formula, e.g. speed × mud" onSave={(v) => change({ rate: v })} />
        </div>
        <p className="sub">{model.measure === "wait" ? "In units of time." : model.measure === "places" ? "Places per unit time." : "Length per unit time."} Time is a plain count of units of time from setting off. Reads its inputs below, {BUILT_IN.map((b) => `${b.name} (${b.about})`).join(", ")}{carriedNamesIn(data.items, model.world).length ? `, and the values carried: ${carriedNamesIn(data.items, model.world).join(", ")} (as they stood at the end of the previous slice of time)` : ""}. Use + − × ÷ ^, brackets, and {"min, max, floor, ceil, round, abs, sqrt, exp, ln"}.</p>
        </>}
        {model.measure !== "carried" && <label className="choice"><input type="checkbox" checked={model.steps === "whole"} onChange={() => change({ steps: model.steps === "whole" ? undefined : "whole" })} /> <span>Read at each whole unit of time: where he is at the end of each, arriving "during time unit 2"</span></label>}
      </Locked>
      {problems.length > 0 && <ul className="plain warn">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}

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

      <CardFold card="model" id="model-try" title="How it goes, with its defaults" startOpen>
        {model.measure === "carried" ? <CarriedTry model={model} /> : <ModelTry model={model} />}
      </CardFold>

      {!isDraft && (
        <CardFold card="model" id="model-used" title={`Used by (${users.length})`}>
          <ul className="plain">{users.map((e) => <li key={e.key}><button className="link" onClick={() => nav.open({ name: "event", key: e.key })}>{e.name}</button></li>)}</ul>
          <div className="buttons"><button onClick={() => nav.open({ name: "new-model", world: model.world, copyOf: model.key })}>Copy as a new model</button></div>
        </CardFold>
      )}
    </article>
  );
}

// A carried value's parts (owner, 11 Dec): its name, its value setting off, how it changes per unit
// time while moving and while waiting, and its value on reaching a place. Each a formula.
function CarriedParts({ model, change, carried }: { model: Model; change: (patch: Partial<Model>) => void; carried: string[] }) {
  const others = carried.filter((n) => n !== model.carries);
  const part = (label: string, value: string | undefined, placeholder: string, set: (v: string) => void) => (
    <div className="field">
      <span className="label">{label}</span>
      <TextBox className="field-box formula-box" value={value ?? ""} placeholder={placeholder} onSave={set} />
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

export function EventScreen({ data, nav, eventKey, world, draft: given, startEditing }: { data: AppData; nav: Nav; eventKey?: string; world?: string; draft?: Partial<WorldEvent>; startEditing?: boolean }) {
  const [draft] = useState<WorldEvent | undefined>(() => (eventKey ? undefined : newEvent(data.items, world ?? "", "", { journey: { places: [], links: [] }, ...given })));
  const { item: event, isDraft, change } = useDraftCard<WorldEvent>(data, nav, eventKey, draft, "event");
  const { editing, bar } = useCardEdit(data, isDraft, startEditing, eventKey, () => nav.back());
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
        <JourneyPart data={data} nav={nav} event={event} journey={j} set={setJourney} editing={editing} />
      )}
    </article>
  );
}

function JourneyPart({ data, nav, event, journey: j, set, editing }: { data: AppData; nav: Nav; event: WorldEvent; journey: Journey; set: (patch: Partial<Journey>) => void; editing: boolean }) {
  const world = event.world;
  const result = workOutJourney(data.items, j);
  // Made only once the event is saved: what's made is then picked on it.
  const made = data.items.some((i) => i.kind === "event" && i.key === event.key);
  const all = modelsIn(data.items, world).sort((a, b) => a.name.localeCompare(b.name));
  const models = all.filter((m) => m.measure === "length" || m.measure === "places"); // for travelling
  const waitModels = all.filter((m) => m.measure === "wait"); // for stops (owner, 10 Dec)
  const nameOf = (key: string | undefined) => (key ? routeName(data.items, key) : "");
  const tripModel = models.find((m) => m.key === j.model);
  const nodes = [...result.nodes.map((n) => n.place), ...j.places.slice(-1)];

  return (
    <>
      <CardFold card="event" id="journey-what" title="The journey" startOpen>
        {/* Those that can move, and the transports, first (owner, 10 Dec); "+ New…" makes one and picks it. */}
        <PickField nav={nav} label="What moves" editing={editing} value={j.what} none="(nothing chosen)" options={moverChoices(data.items, world)} screen="place" set={(what) => set({ what })}
          onNew={!made ? undefined : (() => nav.open({ name: "new-item", world, title: "Something that moves, for this journey", token: whenMade(pickOnEvent(event.key, "what", { canMove: true })) }))} newLabel="+ New item that moves…" />
        <PickField nav={nav} label="Transport" editing={editing} value={j.transport} none="(none named)" options={transportChoices(data.items, world)} screen="place" set={(transport) => set({ transport })}
          onNew={!made ? undefined : (() => nav.open({ name: "new-item", world, title: "A transport, for this journey: give it a transport type under Journeys", token: whenMade(pickOnEvent(event.key, "transport", {})) }))} newLabel="+ New transport…" />
        <PickField nav={nav} label="Model" editing={editing} value={j.model} none="(none chosen)" options={models} screen="model" set={(model) => set({ model })}
          onNew={!made ? undefined : (() => nav.open({ name: "new-model", world, token: whenMade(pickOnEvent(event.key, "model")) }))} newLabel="+ New model…" />
        {models.length === 0 && <Locked editing={editing}><div className="buttons"><button onClick={() => data.setItems(addReadyMadeModels(data.items, world))}>+ Add the ready-made models</button></div></Locked>}
        {tripModel?.about && <p className="sub">{tripModel.about}</p>}
        {tripModel && <Locked editing={editing}><ValueBoxes model={tripModel} values={j.values} set={(values) => set({ values })} hint={(input) => usedFor(result, input, (k) => nameOf(k))} /></Locked>}
        {/* How long each stop takes, from the place and its features (owner, 10 Dec). */}
        <PickField nav={nav} label="Wait model" editing={editing} value={j.waitModel} none="(none: no waits worked out)" options={waitModels} screen="model" set={(waitModel) => set({ waitModel })}
          onNew={!made ? undefined : (() => nav.open({ name: "new-model", world, token: whenMade(pickOnEvent(event.key, "waitModel")) }))} newLabel="+ New model (set How long to wait)…" />
        {waitModels.length === 0 && all.length > 0 && <Locked editing={editing}><div className="buttons"><button onClick={() => data.setItems(addReadyMadeModels(data.items, world))}>+ Add the ready-made wait model</button></div></Locked>}
      </CardFold>

      {/* Above the route (owner, 9 Dec: "By network type should be further up"). */}
      <CardFold card="event" id="journey-networks" title="By network type">
        <NetworkSettings data={data} nav={nav} world={world} journey={j} set={set} models={models} editing={editing} />
      </CardFold>
      <CardFold card="event" id="journey-kinds" title="By item type">
        <KindSettings data={data} nav={nav} world={world} journey={j} set={set} editing={editing} waitModels={waitModels} nodes={nodes} />
      </CardFold>

      {/* Values carried from place to place (owner, 11 Dec): only those the journey's models read. */}
      <CardFold card="event" id="journey-carried" title={`Carried values${result.carried.plan.length ? ` (${result.carried.plan.map((p) => p.name).join(", ")})` : ""}`}>
        <CarriedSettings data={data} nav={nav} world={world} journey={j} set={set} result={result} editing={editing} />
      </CardFold>

      <CardFold card="event" id="journey-route" title={`Route (${j.places.length} place${j.places.length === 1 ? "" : "s"})`} startOpen>
        <RouteEditor data={data} nav={nav} event={event} journey={j} set={set} result={result} editing={editing} models={models} waitModels={waitModels} />
      </CardFold>

      <JourneyResults data={data} nav={nav} result={result} nameOf={nameOf} />
    </>
  );
}

// Once a new item or model is saved, it's picked on the event (what moves, transport, a model); a new
// item for what moves is ticked as one that can move.
function pickOnEvent(eventKey: string, field: "what" | "transport" | "model" | "waitModel", thingPatch?: { canMove?: boolean }) {
  return (items: Item[], key: string): Item[] => items.map((i) => {
    if (i.kind === "event" && i.key === eventKey) return { ...i, journey: { ...(i.journey ?? { places: [], links: [] }), [field]: key } };
    if (thingPatch?.canMove && i.kind === "thing" && i.key === key) return { ...i, canMove: true };
    return i;
  });
}

// The values carried on this journey: for each, the model carrying it (where more than one could) and
// its values for the whole trip; and the carried models nothing here reads.
function CarriedSettings({ data, nav, world, journey: j, set, result, editing }: { data: AppData; nav: Nav; world: string; journey: Journey; set: (patch: Partial<Journey>) => void; result: JourneyResult; editing: boolean }) {
  const carriers = carriedModelsIn(data.items, world);
  const inPlay = result.carried.plan;
  const idle = carriers.filter((m) => !inPlay.some((p) => p.name === m.carries?.trim()));
  const choose = (name: string, model: string | undefined) => {
    const rest = (j.carried ?? []).filter((c) => c.name !== name);
    set({ carried: model ? [...rest, { name, model }] : rest.length ? rest : undefined });
  };
  return (
    <>
      <p className="sub">Numbers carried from place to place (weariness, money): set off with a value, changed on the move, while waiting and on arriving. Only those a model on this journey reads are carried; the speed, a wait or another carried value reads them as they stood at the end of the previous slice of time.</p>
      {inPlay.length === 0 && <p className="sub">None carried: no model on this journey reads one.</p>}
      {inPlay.map((p) => (
        <Sub key={p.name} title={p.name} says={`${p.model.name}${result.carried.end ? ` · ends at ${plain(Math.round(result.carried.end[p.name] * 100) / 100)}` : ""}`} changed={(j.carried ?? []).some((c) => c.name === p.name)}>
          <PickField nav={nav} label="Carried by" editing={editing} value={j.carried?.find((c) => c.name === p.name)?.model} none={`(${p.model.name})`} options={carriers.filter((m) => m.carries?.trim() === p.name)} screen="model" set={(m) => choose(p.name, m)} inherited={p.model.key} />
          <Locked editing={editing}><ValueBoxes model={p.model} values={j.values} set={(values) => set({ values })} /></Locked>
        </Sub>
      ))}
      {idle.length > 0 && <p className="sub">Not carried here (nothing reads them): {idle.map((m, n) => <span key={m.key}>{n > 0 && ", "}<button className="link" onClick={() => nav.open({ name: "model", key: m.key })}>{m.carries} ({m.name})</button></span>)}.</p>}
      {carriers.length === 0 && <Locked editing={editing}><div className="buttons"><button onClick={() => data.setItems(addReadyMadeModels(data.items, world))}>+ Add the ready-made models (weariness, carried)</button></div></Locked>}
    </>
  );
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
      {j.places.length > 1 && <p className="sub"><button className="link" onClick={() => (showRoute(world, j.places), openDiagramOnNetworks(data.items, world, j), nav.home())}>Show on the Diagram</button></p>}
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
              {n < j.places.length - 1 && <StretchRow data={data} nav={nav} world={world} journey={j} n={n} legs={legsOf(n)} nodes={result.nodes} set={set} setLink={setLink} editing={editing} models={models} waitModels={waitModels} carried={result.carried} />}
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
        {j.places.length > 1 && (
          <label className="choice">
            <input type="checkbox" checked={!!j.splitAll} onChange={() => set({ splitAll: !j.splitAll || undefined })} />
            <span>Split every connector at what sits on it <span className="sub">· each becomes a stop with its own settings</span></span>
          </label>
        )}
        <div className="buttons">
          {/* On the Diagram, showing the networks (owner, 9 Dec): tap the places or connectors in order. */}
          <button disabled={!event.key} onClick={() => (startRoutePick(world, event.key), openDiagramOnNetworks(data.items, world, j), nav.home())}>Pick on the Diagram</button>
          {j.places.length > 1 && <button onClick={() => set(reversedRoute(j))}>Reverse</button>}
          {j.places.length > 0 && <button onClick={() => confirm("Clear the route?") && set({ places: [], links: [] })}>Clear</button>}
        </div>
      </Locked>
    </>
  );
}

// --- What it shows (§9): where he is now, the evolution, how it adds up ---------------------------------

function JourneyResults({ data, nav, result, nameOf }: { data: AppData; nav: Nav; result: JourneyResult; nameOf: (key: string | undefined) => string }) {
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
  const carriedNames = result.carried.plan.map((p) => p.name);
  const nowCarried = carriedAtTime(result, t);
  const num = (v: number | undefined) => (v === undefined ? "?" : plain(Math.round(v * 100) / 100));
  const carriedAt = (index: number) => result.carried.at.find((a) => a.index === index);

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
            <span className="label">Time {plain(t)}</span>
            <input type="range" min={0} max={top} step={result.whole ? 1 : 0.05} value={t} onChange={(e) => setTime(Number(e.target.value))} aria-label="Time since setting off" />
          </div>
          <p className="journey-where"><b>{at.text}</b></p>
          {nowCarried && <p className="sub journey-carried">{carriedNames.map((n) => `${n} ${num(nowCarried[n])}`).join(" · ")}</p>}
          <RouteStrip result={result} t={t} nameOf={nameOf} />
          <p className="sub">{result.end !== undefined ? `Started ${nameOf(result.arrivals[0]?.place)}, at time 0 · arrives ${nameOf(result.arrivals[result.arrivals.length - 1]?.place)}, ${timeWords(result, result.end)}.` : "The arrival isn't known: see the flags."}</p>
        </section>
      )}
      {result.legs.length > 0 && (
        <CardFold card="event" id="journey-adds-up" title="How it adds up" startOpen>
          <div className="grid-wrap">
            <table className="grid journey-table">
              <thead><tr><th>Stretch, and how</th><th>Wait</th><th>Takes</th><th>Arrives</th>{carriedNames.map((n) => <th key={n}>{n}</th>)}</tr></thead>
              <tbody>
                {result.legs.map((leg) => (
                  <tr key={leg.index}>
                    <td className="journey-how">
                      <b>{nameOf(leg.from)} – {nameOf(leg.to)}</b>{leg.length !== undefined ? <span className="sub"> · {plain(leg.length)}</span> : null}
                      <div>{leg.model ? <><OpenName nav={nav} screen="model" item={leg.model} />: {leg.rateText}</> : "—"}</div>
                      {leg.inputs.length > 0 && <div className="sub">{leg.inputs.map((v, n) => <span key={v.input}>{n > 0 && " · "}{v.input} {plain(v.value)} (<SourceWords nav={nav} v={v} nameOf={(k) => nameOf(k)} />)</span>)}</div>}
                    </td>
                    <td>{leg.wait ? <>{plain(leg.wait)}{result.nodes[leg.index]?.how === "worked out" ? <div className="sub">{result.nodes[leg.index].model?.name}: {result.nodes[leg.index].rateText}</div> : null}</> : ""}</td>
                    <td>{leg.start !== undefined && leg.end !== undefined ? plain(leg.end - leg.start) : "?"}</td>
                    <td>{leg.end !== undefined ? timeWords(result, leg.end) : "?"}</td>
                    {carriedNames.map((n) => <td key={n}>{num(carriedAt(leg.index)?.left?.[n])} → {num(carriedAt(leg.index + 1)?.arrived?.[n])}</td>)}
                  </tr>
                ))}
                <tr className="sub-row"><td>Total</td><td>{plain(result.legs.reduce((s, l) => s + l.wait, 0)) || ""}</td><td>{result.end !== undefined ? plain(result.end) : "?"}</td><td>{result.end !== undefined ? timeWords(result, result.end) : "?"}</td>{carriedNames.map((n) => <td key={n}>{num(result.carried.end?.[n])}</td>)}</tr>
              </tbody>
            </table>
          </div>
          {flags.some((f) => f.level === "info") && (
            <ul className="plain sub">{flags.filter((f) => f.level === "info").map((f, n) => <li key={n}><FlagIcon level="info" /> {f.why} {flagLink(f.leg)}</li>)}</ul>
          )}
        </CardFold>
      )}
    </>
  );
}

// The route drawn as a line, its places spaced by when he reaches them (the evolution, §9): solid up
// to where he is, dashed after, a dot where he is. Places past a gap are spaced evenly.
function RouteStrip({ result, t, nameOf }: { result: JourneyResult; t: number; nameOf: (key: string | undefined) => string }) {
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
      <circle cx={dotX} cy={35} r={8} className="route-dot" />
    </svg>
  );
}

// The fields an input reads, typed with commas (owner, 10 Dec: "Moving pace and walking pace").
function readsList(text: string): string[] | undefined {
  const names = text.split(",").map((s) => s.trim()).filter(Boolean);
  return names.length ? names : undefined;
}

