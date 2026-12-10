// World → Kinds → Events: events and the models their journeys are worked out by (owner, 9 Dec: "Put
// events in their own place in kinds for now"; "I need the ability to put my own [models] in so I can
// play with it and have them editable and visible"). Each opens its card.
// Research: spec/research/propagation-first-principles.md §5 (models), §6 (an event with a propagation
// item: what, the route, general, network and per-stretch settings), §7 (where each value comes from),
// §9 (what the item must show: started here, is here now, the evolution, how it adds up).
import { useState } from "react";
import type { Item, Journey, JourneyValue, Link, Model, ModelInput, WorldEvent } from "../../../items/items";
import type { InputValue } from "../../../world/journeys";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { linkKindsIn, newKey, thingsIn } from "../../../world/world";
import { linkKindOf, plainLinks } from "../../../world/links";
import { linkKindIs } from "../../../world/kinds";
import { BUILT_IN, READY_MADE, SOURCE_WORDS, addReadyMadeModels, readsNamed, characteristicsOf, connectorsBetween, featuresOnStretch, partsWords, dayWords, eventsIn, modelProblems, modelsIn, newEvent, newModel, positionAt, reversedRoute, routeFromRoad, workOutJourney, type JourneyResult, type Leg } from "../../../world/journeys";
import { plain, readFormula, workOut } from "../../../world/formula";
import { SwipeRow } from "../../swipe";
import { TextBox } from "./text-box";
import { Locked, rememberBeforeMade, useCardEdit } from "./card-edit";
import { CardFold } from "./card-fold";
import { FlagIcon } from "./misfit-list";
import { openDiagramOnNetworks, showRoute, startRoutePick } from "./route-pick";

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
          const arrives = result?.end !== undefined ? `arrives ${dayWords(result, result.end)}` : j && j.places.length > 1 ? "arrival not known" : "";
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
  const used = (m: Model) => eventsIn(data.items, world).filter((e) => usesModel(e.journey, m.key)).length;
  const remove = async (m: Model) => {
    const n = used(m);
    if (!confirm(`Remove the model ${m.name}?${n ? ` ${n} event${n === 1 ? " uses" : "s use"} it: they'll need another.` : ""}`)) return;
    await data.setItems(data.items.filter((i) => i.key !== m.key));
  };
  return (
    <>
      <p className="sub">How a journey is worked out: how fast (a formula over its inputs and t, the time since setting off) and how far (along each connector's length, or by places). Your own, to change and play with; copy one as a start for another.</p>
      {models.length === 0 && <p className="sub">None yet.</p>}
      <ul className="list kind-rows">
        {models.map((m) => (
          <li key={m.key}>
            <SwipeRow action="Remove" onAction={() => remove(m)}>
              <button onClick={() => nav.open({ name: "model", key: m.key })}>
                <span className="title"><span className="kind-lead">ƒ</span>{m.name}</span>
                <span className="sub">{[`${m.rate} ${m.measure === "places" ? "places" : "a"} ${m.unit || "day"}`.replace(" a ", " per "), m.steps === "whole" ? `read each whole ${m.unit || "day"}` : "", used(m) ? `${used(m)} event${used(m) === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}</span>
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

function usesModel(j: Journey | undefined, model: string): boolean {
  if (!j) return false;
  return j.model === model || (j.networks ?? []).some((n) => n.model === model) || (j.stretches ?? []).some((s) => s.model === model);
}

// A card held until it has a name, then saved (as kinds and features are: owner, 28 Nov).
function useDraftCard<T extends Model | WorldEvent>(data: AppData, nav: Nav, key: string | undefined, draft: T | undefined, screen: "model" | "event") {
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
    await data.setItems([...data.items, made]);
    nav.back();
    nav.open({ name: screen, key: made.key, edit: true });
  };
  return { item, isDraft: !saved, change };
}

// --- A model's card ----------------------------------------------------------------------------------

export function ModelScreen({ data, nav, modelKey, world, copyOf, startEditing }: { data: AppData; nav: Nav; modelKey?: string; world?: string; copyOf?: string; startEditing?: boolean }) {
  const [draft] = useState<Model | undefined>(() => {
    if (modelKey) return undefined;
    const source = data.items.find((i): i is Model => i.kind === "model" && i.key === copyOf);
    if (source) return { ...structuredClone(source), key: "", name: "" };
    return newModel(data.items, world ?? "", "");
  });
  const { item: model, isDraft, change } = useDraftCard<Model>(data, nav, modelKey, draft, "model");
  const { editing, bar } = useCardEdit(data, isDraft, startEditing, modelKey, () => nav.back());
  if (!model) return <p className="hint">This model isn't in the world any more.</p>;
  const problems = modelProblems(model);
  const setInput = (n: number, patch: Partial<ModelInput>) => change({ inputs: model.inputs.map((x, i) => (i === n ? cleanInput({ ...x, ...patch }) : x)) });
  const unit = model.unit || "day";
  const users = eventsIn(data.items, model.world).filter((e) => usesModel(e.journey, model.key));

  return (
    <article className="card">
      <p className="sub">{isDraft ? `A new model${copyOf ? ", copied" : ""}: nothing is saved until it has a name.` : "A model: how a journey is worked out."}</p>
      {bar}
      <Locked editing={editing}>
        <TextBox className="name-box" autoFocus={isDraft} value={model.name} placeholder="Its name (e.g. Horse in mud)" onSave={(v) => v && change({ name: v })} />
        <TextBox className="filter" value={model.about ?? ""} placeholder="What it does (one line)" onSave={(v) => change({ about: v || undefined })} />
        <div className="field">
          <span className="label">How far</span>
          <select value={model.measure} onChange={(e) => change({ measure: e.target.value as Model["measure"] })}>
            <option value="length">Along each connector's length (miles)</option>
            <option value="places">By places: each stretch counts as one</option>
          </select>
        </div>
        <div className="field">
          <span className="label">How fast</span>
          <TextBox className="field-box formula-box" value={model.rate} placeholder="a formula, e.g. speed × mud" onSave={(v) => change({ rate: v })} />
        </div>
        <p className="sub">{model.measure === "places" ? "Places" : "Miles"} per {unit}. Reads its inputs below, and {BUILT_IN.map((b) => `${b.name} (${b.about})`).join(", ")}. Use + − × ÷ ^, brackets, and {"min, max, floor, ceil, round, abs, sqrt, exp, ln"}.</p>
        <div className="field">
          <span className="label">Per</span>
          <TextBox className="field-box" value={model.unit ?? ""} placeholder="day" onSave={(v) => change({ unit: v || undefined })} />
        </div>
        <label className="choice"><input type="checkbox" checked={model.steps === "whole"} onChange={() => change({ steps: model.steps === "whole" ? undefined : "whole" })} /> <span>Read at each whole {unit}: where he is each evening, arriving "in day 2"</span></label>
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
        <ModelTry model={model} />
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
        <tbody><tr><td>{model.measure === "places" ? "places" : "miles"} / {model.unit || "day"}</td>{times.map((t) => <td key={t}>{plain(workOut(read.formula!, { ...values, t }))}</td>)}</tr></tbody>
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
  const things = thingsIn(data.items, world).sort((a, b) => a.name.localeCompare(b.name));
  const models = modelsIn(data.items, world).sort((a, b) => a.name.localeCompare(b.name));
  const nameOf = (key: string | undefined) => (key ? data.items.find((i) => i.key === key)?.name ?? "?" : "");
  const tripModel = models.find((m) => m.key === j.model);

  return (
    <>
      <CardFold card="event" id="journey-what" title="The journey" startOpen>
        <PickField nav={nav} label="What moves" editing={editing} value={j.what} none="(nothing chosen)" options={things} screen="place" set={(what) => set({ what })} />
        <PickField nav={nav} label="Transport" editing={editing} value={j.transport} none="(none named)" options={things} screen="place" set={(transport) => set({ transport })} />
        <PickField nav={nav} label="Model" editing={editing} value={j.model} none="(none chosen)" options={models} screen="model" set={(model) => set({ model })} />
        {models.length === 0 && <Locked editing={editing}><div className="buttons"><button onClick={() => data.setItems(addReadyMadeModels(data.items, world))}>+ Add the ready-made models</button></div></Locked>}
        {tripModel?.about && <p className="sub">{tripModel.about}</p>}
        {tripModel && <Locked editing={editing}><ValueBoxes model={tripModel} values={j.values} set={(values) => set({ values })} hint={(input) => usedFor(result, input, (k) => nameOf(k))} /></Locked>}
      </CardFold>

      {/* Above the route (owner, 9 Dec: "By network type should be further up"). */}
      <CardFold card="event" id="journey-networks" title="By network type">
        <NetworkSettings data={data} nav={nav} world={world} journey={j} set={set} models={models} editing={editing} />
      </CardFold>

      <CardFold card="event" id="journey-route" title={`Route (${j.places.length} place${j.places.length === 1 ? "" : "s"})`} startOpen>
        <RouteEditor data={data} nav={nav} event={event} journey={j} set={set} result={result} editing={editing} />
      </CardFold>

      <JourneyResults data={data} nav={nav} result={result} nameOf={nameOf} />
    </>
  );
}

// The value boxes for a model's inputs at one level: blank is "not set here" (the next level down is
// used, shown as the placeholder).
function ValueBoxes({ model, values, set, hint, withLength }: { model: Model; values: JourneyValue[] | undefined; set: (values: JourneyValue[] | undefined) => void; hint?: (input: string) => string; withLength?: boolean }) {
  const names = [...(withLength ? ["length"] : []), ...model.inputs.map((i) => i.name)];
  const valueOf = (name: string) => (values ?? []).find((v) => v.input === name)?.value ?? "";
  const put = (name: string, value: string) => {
    const rest = (values ?? []).filter((v) => v.input !== name);
    const next = value.trim() ? [...rest, { input: name, value: value.trim() }] : rest;
    set(next.length ? next : undefined);
  };
  return (
    <>
      {names.map((name) => (
        <div className="field" key={name}>
          <span className="label">{valueOf(name) ? "◆ " : ""}{name}</span>
          <TextBox className="field-box" value={valueOf(name)} placeholder={hint?.(name) || model.inputs.find((i) => i.name === name)?.about || ""} onSave={(v) => put(name, v)} />
        </div>
      ))}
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

// Where a value came from, in words: "the transport (Bessie: speed)", "the connector (10 (the connector) + 2 (Rest house))".
function sourceWords(v: InputValue, nameOf: (key: string) => string): string {
  const detail = [v.holder ? nameOf(v.holder) : "", v.field && v.field !== v.input ? v.field : "", v.parts && v.parts.includes("+") ? v.parts : ""].filter(Boolean).join(": ");
  return `${SOURCE_WORDS[v.from]}${detail ? ` (${detail})` : ""}`;
}

// The route: each place, and between each two the connector taken (nodes plus edges: owner, 9 Dec),
// with that stretch's own settings and a wait at each place on the way.
function RouteEditor({ data, nav, event, journey: j, set, result, editing }: { data: AppData; nav: Nav; event: WorldEvent; journey: Journey; set: (patch: Partial<Journey>) => void; result: JourneyResult; editing: boolean }) {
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
  const setStop = (place: string, wait: string) => {
    const rest = (j.stops ?? []).filter((s) => s.place !== place);
    const stops = wait.trim() ? [...rest, { place, wait: wait.trim() }] : rest;
    set({ stops: stops.length ? stops : undefined });
  };

  return (
    <>
      {j.places.length > 1 && <p className="sub"><button className="link" onClick={() => (showRoute(world, j.places), openDiagramOnNetworks(data.items, world, j), nav.home())}>Show on the Diagram</button></p>}
      <ol className="route-list">
        {j.places.map((place, n) => {
          const arrival = result.arrivals[n];
          const wait = (j.stops ?? []).find((s) => s.place === place)?.wait ?? "";
          return (
            <li key={`${place}|${n}`}>
              <div className="route-place">
                <button className="link" onClick={() => nav.open({ name: "place", key: place })}>{nameOf(place)}</button>
                <span className="sub">{arrival?.time !== undefined ? (n === 0 ? "sets off, " + dayWords(result, 0) : dayWords(result, arrival.time)) : n > 0 ? "not known" : ""}</span>
                <Locked editing={editing}>
                  {n < j.places.length - 1 && <span className="route-wait"><TextBox className="field-box" value={wait} placeholder="wait" onSave={(v) => setStop(place, v)} /></span>}
                  <span className="order-arrows">
                    <button className="link" aria-label="Up" disabled={n === 0} onClick={() => movePlace(n, -1)}>↑</button>
                    <button className="link" aria-label="Down" disabled={n === j.places.length - 1} onClick={() => movePlace(n, 1)}>↓</button>
                  </span>
                  <button className="link" aria-label={`Take ${nameOf(place)} off the route`} onClick={() => removePlace(n)}>✕</button>
                </Locked>
              </div>
              {n < j.places.length - 1 && <StretchRow data={data} nav={nav} world={world} journey={j} n={n} leg={result.legs[n]} set={set} setLink={setLink} editing={editing} />}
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
          <button disabled={!event.key} onClick={() => (startRoutePick(world, event.key), openDiagramOnNetworks(data.items, world, j), nav.home())}>Pick on the Diagram</button>
          {j.places.length > 1 && <button onClick={() => set(reversedRoute(j))}>Reverse</button>}
          {j.places.length > 0 && <button onClick={() => confirm("Clear the route?") && set({ places: [], links: [] })}>Clear</button>}
        </div>
      </Locked>
    </>
  );
}

// One stretch: the connector taken (a choice where several join the two places), what it comes to,
// and its own settings (a model, a length, values) folding under it.
function StretchRow({ data, nav, world, journey: j, n, leg, set, setLink, editing }: { data: AppData; nav: Nav; world: string; journey: Journey; n: number; leg?: Leg; set: (patch: Partial<Journey>) => void; setLink: (n: number, key: string) => void; editing: boolean }) {
  const between = connectorsBetween(data.items, world, j.places[n], j.places[n + 1]);
  const linkKey = j.links[n] ?? "";
  const own = (j.stretches ?? []).find((s) => s.link === linkKey);
  const models = modelsIn(data.items, world).sort((a, b) => a.name.localeCompare(b.name));
  const model = leg?.model;
  const setOwn = (patch: { model?: string; transport?: string; values?: JourneyValue[]; featuresOff?: string[] }) => {
    const rest = (j.stretches ?? []).filter((s) => s.link !== linkKey);
    const next = { link: linkKey, ...own, ...patch };
    const keep = next.model || next.transport || next.values?.length || next.featuresOff?.length;
    const stretches = keep ? [...rest, Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as typeof next] : rest;
    set({ stretches: stretches.length ? stretches : undefined });
  };
  const kindName = (key: string) => linkKindOf(data.items, key)?.name ?? "connector";
  const nameOf = (key: string) => data.items.find((i) => i.key === key)?.name ?? "?";
  const things = thingsIn(data.items, world).sort((a, b) => a.name.localeCompare(b.name));
  const linkOf = data.items.find((i): i is Link => i.kind === "link" && i.key === linkKey);
  const networkTransport = linkOf ? (j.networks ?? []).find((x) => linkKindIs(data.items, linkOf.linkKind, x.networkType))?.transport : undefined;
  const off = own?.featuresOff ?? [];
  const features = linkOf ? featuresOnStretch(data.items, linkOf, off) : [];
  const chars = linkOf ? characteristicsOf(data.items, linkOf, leg?.direction ?? "from to", off) : [];
  const time = leg?.start !== undefined && leg.end !== undefined ? leg.end - leg.start : undefined;
  return (
    <div className={"route-stretch" + (linkKey ? "" : " gap")}>
      <Locked editing={editing}>
        <select value={linkKey} onChange={(e) => setLink(n, e.target.value)}>
          <option value="">(no connector: a gap)</option>
          {between.map((l) => <option key={l.key} value={l.key}>{kindName(l.linkKind)}{leg?.link?.key === l.key && leg.length !== undefined ? ` · ${plain(leg.length)}` : ""}</option>)}
        </select>
      </Locked>
      {linkKey && <span className="sub"><button className="link" onClick={() => nav.open({ name: "link", key: linkKey })}>Open the connector</button></span>}
      {leg?.model && <span className="sub"><OpenName nav={nav} screen="model" item={leg.model} />: {leg.rateText}{time !== undefined ? ` · ${plain(time)} ${model?.unit || "day"}s` : ""}{own ? " · ◆" : ""}</span>}
      {linkKey && (
        <details className="fold stretch-own">
          <summary>This stretch's own settings{own ? " ◆" : ""}</summary>
          <PickField nav={nav} label="Model" editing={editing} value={own?.model} none="(as the journey)" options={models} screen="model" set={(m) => setOwn({ model: m })} inherited={leg?.model?.key} />
          <PickField nav={nav} label="Transport" editing={editing} value={own?.transport} none={`(as the journey${networkTransport ? `'s ${kindName(linkOf?.linkKind ?? "")}: ${nameOf(networkTransport)}` : ""})`} options={things} screen="place" set={(x) => setOwn({ transport: x })} inherited={networkTransport ?? j.transport} />
          <Locked editing={editing}>
            {model && <ValueBoxes model={model} values={own?.values} set={(values) => setOwn({ values })} hint={(input) => {
              const v = leg?.inputs.find((x) => x.input === input);
              return v ? `${plain(v.value)} from ${sourceWords(v, nameOf)}` : "";
            }} withLength />}
            {/* Its features, ticked: unticked, ignored on this journey (owner, 9 Dec). */}
            {features.length > 0 && <div className="sub field-group">Features on this stretch · untick to leave out on this journey</div>}
            {features.map((f) => (
              <label key={f.id} className="choice">
                <input type="checkbox" checked={!f.off} onChange={() => setOwn({ featuresOff: f.off ? off.filter((x) => x !== f.id) : [...off, f.id] })} />
                <span>{f.name} <span className="sub">· {f.where}{f.values.length ? ` · ${f.values.map((v) => `${v.field} ${v.value}`).join(", ")}` : ""}</span></span>
              </label>
            ))}
          </Locked>
          {chars.length > 0 && <p className="sub">The connector, as this journey reads it: {chars.map((c) => `${c.name} ${c.parts.length > 1 ? `${c.value} = ${partsWords(c)}` : c.value}`).join(" · ")}</p>}
        </details>
      )}
    </div>
  );
}

// Settings for every stretch of one network type (§6.3: "transport preference by network type; a
// network-specific model"): a model and values, between the trip's and a stretch's own.
function NetworkSettings({ data, nav, world, journey: j, set, models, editing }: { data: AppData; nav: Nav; world: string; journey: Journey; set: (patch: Partial<Journey>) => void; models: Model[]; editing: boolean }) {
  const types = linkKindsIn(data.items, world).filter((k) => k.hierarchy === "none");
  const onRoute = new Set(j.links.map((k) => data.items.find((i) => i.key === k)).filter((l) => l?.kind === "link").map((l) => (l as { linkKind: string }).linkKind));
  const shown = types.filter((t) => onRoute.has(t.key) || (j.networks ?? []).some((n) => n.networkType === t.key));
  const things = thingsIn(data.items, world).sort((a, b) => a.name.localeCompare(b.name));
  const put = (networkType: string, patch: { model?: string; transport?: string; values?: JourneyValue[] }) => {
    const own = (j.networks ?? []).find((n) => n.networkType === networkType);
    const rest = (j.networks ?? []).filter((n) => n.networkType !== networkType);
    const next = { networkType, ...own, ...patch };
    const keep = next.model || next.transport || next.values?.length;
    const networks = keep ? [...rest, Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as typeof next] : rest;
    set({ networks: networks.length ? networks : undefined });
  };
  if (shown.length === 0) return <p className="sub">No connectors on the route yet.</p>;
  return (
    <>
      <p className="sub">For every stretch of a network type on the route: a model, a transport (boat on rivers) and values of its own; a stretch's own settings still win.</p>
      {shown.map((t) => {
        const own = (j.networks ?? []).find((n) => n.networkType === t.key);
        const model = models.find((m) => m.key === (own?.model ?? j.model));
        return (
          <div key={t.key} className="network-settings">
            <div className="sub field-group">{t.name}{own ? " ◆" : ""}</div>
            <PickField nav={nav} label="Model" editing={editing} value={own?.model} none="(as the journey)" options={models} screen="model" set={(model) => put(t.key, { model })} inherited={j.model} />
            <PickField nav={nav} label="Transport" editing={editing} value={own?.transport} none="(as the journey)" options={things} screen="place" set={(transport) => put(t.key, { transport })} inherited={j.transport} />
            {model && <Locked editing={editing}><ValueBoxes model={model} values={own?.values} set={(values) => put(t.key, { values })} withLength /></Locked>}
          </div>
        );
      })}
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
  const unit = result.unit;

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
            <span className="label">{unit[0].toUpperCase() + unit.slice(1)} {plain(t)}</span>
            <input type="range" min={0} max={top} step={result.whole ? 1 : 0.05} value={t} onChange={(e) => setTime(Number(e.target.value))} aria-label="Time since setting off" />
          </div>
          <p className="journey-where"><b>{at.text}</b></p>
          <RouteStrip result={result} t={t} nameOf={nameOf} />
          <p className="sub">{result.end !== undefined ? `Started ${nameOf(result.arrivals[0]?.place)}, ${unit} 0 · arrives ${nameOf(result.arrivals[result.arrivals.length - 1]?.place)}, ${dayWords(result, result.end)}.` : "The arrival isn't known: see the flags."}</p>
        </section>
      )}
      {result.legs.length > 0 && (
        <CardFold card="event" id="journey-adds-up" title="How it adds up" startOpen>
          <div className="grid-wrap">
            <table className="grid journey-table">
              <thead><tr><th>Stretch, and how</th><th>Wait</th><th>Takes</th><th>Arrives</th></tr></thead>
              <tbody>
                {result.legs.map((leg) => (
                  <tr key={leg.index}>
                    <td className="journey-how">
                      <b>{nameOf(leg.from)} – {nameOf(leg.to)}</b>{leg.length !== undefined ? <span className="sub"> · {plain(leg.length)}</span> : null}
                      <div>{leg.model ? <><OpenName nav={nav} screen="model" item={leg.model} />: {leg.rateText}</> : "—"}</div>
                      {leg.inputs.length > 0 && <div className="sub">{leg.inputs.map((v, n) => <span key={v.input}>{n > 0 && " · "}{v.input} {plain(v.value)} (<SourceWords nav={nav} v={v} nameOf={(k) => nameOf(k)} />)</span>)}</div>}
                    </td>
                    <td>{leg.wait ? plain(leg.wait) : ""}</td>
                    <td>{leg.start !== undefined && leg.end !== undefined ? plain(leg.end - leg.start) : "?"}</td>
                    <td>{leg.end !== undefined ? dayWords(result, leg.end) : "?"}</td>
                  </tr>
                ))}
                <tr className="sub-row"><td>Total</td><td>{plain(result.legs.reduce((s, l) => s + l.wait, 0)) || ""}</td><td>{result.end !== undefined ? plain(result.end) : "?"}</td><td>{result.end !== undefined ? dayWords(result, result.end) : "?"}</td></tr>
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

// A choice of a model, transport or what moves, with Open beside it (owner, 10 Dec: "accessible from
// wherever it's selected … go to the transport and transported cards wherever they pop up"). Open
// works without Edit; left on "as the journey", it opens what the journey uses (`inherited`).
function PickField({ nav, label, editing, value, none, options, screen, set, inherited }: {
  nav: Nav; label: string; editing: boolean; value: string | undefined; none: string; options: { key: string; name: string }[];
  screen: "model" | "place"; set: (key: string | undefined) => void; inherited?: string;
}) {
  const target = value || inherited;
  const name = options.find((o) => o.key === target)?.name;
  return (
    <div className="field pick-field">
      <span className="label">{label}</span>
      <Locked editing={editing}>
        <select value={value ?? ""} onChange={(e) => set(e.target.value || undefined)}>
          <option value="">{none}</option>
          {options.map((o) => <option key={o.key} value={o.key}>{o.name}</option>)}
        </select>
      </Locked>
      {target && name && <button className="link pick-open" onClick={() => nav.open({ name: screen, key: target })}>Open{value ? "" : ` ${name}`}</button>}
    </div>
  );
}

// A model's or item's name as a link to its card.
function OpenName({ nav, screen, item }: { nav: Nav; screen: "model" | "place"; item: { key: string; name: string } }) {
  return <button className="link" onClick={() => nav.open({ name: screen, key: item.key })}>{item.name}</button>;
}

// Where an input's value came from, with the transport or the one moving as a link to its card.
function SourceWords({ nav, v, nameOf }: { nav: Nav; v: InputValue; nameOf: (key: string) => string }) {
  if (!v.holder) return <>{sourceWords(v, nameOf)}</>;
  const rest = [v.field && v.field !== v.input ? v.field : "", v.parts && v.parts.includes("+") ? v.parts : ""].filter(Boolean).join(": ");
  return <>{SOURCE_WORDS[v.from]} (<OpenName nav={nav} screen="place" item={{ key: v.holder, name: nameOf(v.holder) }} />{rest ? `: ${rest}` : ""})</>;
}
