// World → Kinds → Events: events and the models their journeys are worked out by (owner, 9 Dec: "Put
// events in their own place in kinds for now"; "I need the ability to put my own [models] in so I can
// play with it and have them editable and visible"). Each opens its card.
// Research: spec/research/propagation-first-principles.md §5 (models), §6 (an event with a propagation
// item: what, the route, general, network and per-stretch settings), §7 (where each value comes from),
// §9 (what the item must show: started here, is here now, the evolution, how it adds up).
import { useState } from "react";
import type { EventTemplate, Item, Journey, Link, Model, WorldEvent } from "../../../items/items";
import { journeyLiveSetup } from "../../../world/model-setup";
import { routeColour } from "./events-on-diagram";
import { IconField } from "./icon-look";
import { ItemPickField } from "./item-pick-popup";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { newKey, thingsIn } from "../../../world/world";
import { plainLinks } from "../../../world/links";
import { workOutJourney, type JourneyResult } from "../../../world/journeys";
import { eventsIn, modelsIn, newEvent, olderModelOf } from "../../../world/models";
import { FlagIcon } from "./misfit-list";
import { connectorsBetween, reversedRoute, routeFromRoad, routeName } from "../../../world/routes";
import { timeWords } from "../../../world/journey-reading";
import { KindSettings, NetworkSettings, NodeFold, PickField, StretchRow, sourceWords } from "./journey-settings";
import { plain } from "../../../world/formula";
import { SwipeRow } from "../../swipe";
import { TextBox } from "./text-box";
import { Locked, rememberBeforeMade, useCardEdit } from "./card-edit";
import { CardFold } from "./card-fold";
import { openDiagramOnNetworks, showRoute } from "./route-pick";
import { heldDraft, holdDraft, settle, whenMade } from "./pending";
import { addJourneyModel, journeyModelKeys } from "../../../world/journey-models";
import { derivedSetup, JourneyModels } from "./journey-models-fold";
import { useFollowersAsk } from "./followers-popup";
import { sameTemplates as sameTemplatesIn, copyToTemplate, ownOverTemplate, differsHere, effectiveJourney, linkedToTemplate, ownPatch, templateJourneyFrom, templatesIn } from "../../../world/event-layers";
import { templateOf, eventOf, itemName, linkOf } from "../../../world/lookups";
import { JourneyResults } from "./journey-results";

// --- The lists, under Kinds → Events --------------------------------------------------------------

export function EventList({ data, nav, world }: { data: AppData; nav: Nav; world: string }) {
  const events = eventsIn(data.items, world).sort((a, b) => a.name.localeCompare(b.name));
  const nameOf = (key: string | undefined) => (key ? itemName(data.items, key, "?") : "");
  const remove = async (e: WorldEvent) => confirm(`Remove the event ${e.name}?`) && (await data.setItems(data.items.filter((i) => i.key !== e.key)));
  return (
    <>
      <p className="sub">Things that happen in the world (Bob makes a journey). Here for now; they move to the timeline and the log when those come.</p>
      {events.length === 0 && <p className="sub">None yet.</p>}
      <ul className="list kind-rows">
        {events.map((e) => {
          const j = e.journey ? effectiveJourney(data.items, e.journey) : undefined; // with its template's what moves
          const older = olderModelOf(data.items, world, e.journey); // red: a model in an older shape (13 Dec)
          const result = e.journey && !older ? workOutJourney(data.items, e.journey) : undefined;
          const route = j && j.places.length ? `${nameOf(j.places[0])} → ${nameOf(j.places[j.places.length - 1])}` : "";
          const arrives = result?.end !== undefined ? `arrives ${timeWords(result, result.end)}` : j && j.places.length > 1 ? "arrival not known" : "";
          return (
            <li key={e.key}>
              <SwipeRow action="Remove" onAction={() => remove(e)}>
                <button onClick={() => nav.open({ name: "event", key: e.key })}>
                  <span className="title"><span className="kind-lead">🧭</span>{e.name}</span>
                  {older ? <span className="sub"><FlagIcon level="break" /> Uses {older.name}, saved in an older shape: remove the model and make it again (or remove this event)</span>
                    : <span className="sub">{[j?.what ? nameOf(j.what) : "", route, arrives, e.summary].filter(Boolean).join(" · ") || "no journey yet"}</span>}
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

// --- An event's card, with its journey -----------------------------------------------------------------

export function EventScreen({ data, nav, eventKey, world, draft: given, startEditing, holder }: { data: AppData; nav: Nav; eventKey?: string; world?: string; draft?: Partial<WorldEvent>; startEditing?: boolean; holder?: object }) {
  const [draft] = useState<WorldEvent | undefined>(() => (eventKey ? undefined : newEvent(data.items, world ?? "", "", { journey: { places: [], links: [] }, ...given })));
  const { item: event, isDraft, change } = useDraftCard<WorldEvent>(data, nav, eventKey, draft, "event", undefined, holder);
  const followers = useFollowersAsk(data);
  // Copied up to its template (owner, 12 Dec: "give the option to port to the template - if update is
  // clicked then flag existing links, and ask to update or detach"): the template takes the event's ◆, the
  // event follows it with nothing of its own there, and every other follower is asked (followers-popup.tsx).
  const copyUp = async () => {
    const now = eventOf(data.items, eventKey);
    const done = now?.journey && copyToTemplate(data.items, now.journey);
    if (!now || !done) return;
    const before = data.items;
    const after = before.map((i) => (i.key === done.template.key ? done.template : i.key === now.key ? { ...now, journey: done.journey } : i));
    await data.setItems(after);
    await followers.ask(done.template.name, done.template.key, before, after, now.key);
  };
  // At Save: changed what it sets over its template in this edit? Offer to copy it up.
  const offerCopyUp = async (before: Item[]) => {
    const was = eventOf(before, eventKey);
    const now = eventOf(data.items, eventKey);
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
  const words: Partial<Record<keyof Journey, string>> = { what: "what moves", transport: "the transport", networks: "by network type", kinds: "by item type", values: "values", waitModel: "the wait at places", splitAll: "stops on the way", showSpans: "show spans", spans: "spans", slice: "the slice", sliceBy: "what's sliced", models: "models", setup: "the set-up", setupDiffs: "the set-up", setupFrom: "the package", bindings: "the set-up" };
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
  const newMover = () => nav.open({ name: "new-item", world, title: "Something that moves, for this journey", token: whenMade(onEvent(event, holder, (_, key) => ({ what: key }))) });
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
    if (confirm(`Saved as the template ${name}.\n\nLink to it? This event then follows ${name} as it changes, keeping only its route and its own legs and places.`)) set(linkedToTemplate(t.key));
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
// saved event, or, while the event has no name, on its held draft.
type JourneyPatch = (journey: Journey, key: string, items: Item[]) => Partial<Journey>;
function onEvent(event: WorldEvent, holder: object | undefined, patch: JourneyPatch) {
  const patched = (e: WorldEvent, items: Item[], key: string): WorldEvent => {
    const journey = e.journey ?? { places: [], links: [] };
    return { ...e, journey: { ...journey, ...patch(journey, key, items) } };
  };
  return (items: Item[], key: string): Item[] => {
    const draft = heldDraft<WorldEvent>(holder);
    if (draft) holdDraft(holder, patched(draft, items, key));
    return items.map((i) => (!draft && i.kind === "event" && i.key === event.key ? patched(i, items, key) : i));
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
  const nameOf = (key: string) => itemName(data.items, key, "?");
  const last = j.places[j.places.length - 1];
  // Places to go to next: those a connector joins to the last place first, then any item.
  const near = last ? [...new Set(plainLinks(data.items, world).filter((l) => l.from === last || l.to === last).map((l) => (l.from === last ? l.to : l.from)))] : [];
  const things = [...thingsIn(data.items, world)].sort((a, b) => a.name.localeCompare(b.name));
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
        const l = linkOf(data.items, k);
        return !!l && ((l.from === a && l.to === b) || (l.from === b && l.to === a));
      });
      return kept ?? connectorsBetween(data.items, world, a, b)[0]?.key ?? "";
    });
    set({ places, links });
  };
  const setLink = (n: number, key: string) => set({ links: j.places.slice(1).map((_, i) => (i === n ? key : j.links[i] ?? "")) });
  // Each place of the route: when it's reached (its stretch's last part), and its node (the first leg
  // setting off from it).
  const legsOf = (n: number) => result.legs.filter((l) => l.route === n && !l.crossing);
  // Crossing a place with a size, passing through (owner, 13 Dec): after reaching it, before setting off.
  const crossingOf = (n: number) => (n > 0 ? result.legs.find((l) => l.crossing && l.route === n - 1) : undefined);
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
              {crossingOf(n) && <StretchRow data={data} nav={nav} world={world} journey={j} n={n - 1} legs={[crossingOf(n)!]} nodes={result.nodes} set={set} setLink={setLink} editing={editing} waitModels={waitModels} carried={result.carried} models={models} topSetup={journeyLiveSetup(data.items, j) ?? derivedSetup(result.wires)} crossing={place} />}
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
