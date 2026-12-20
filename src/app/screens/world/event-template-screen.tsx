// Event templates (owner, 12 Dec: "Then I have down to networks and items. This is the templates"; "I may
// have the same sort of wiring (model specific) for more than one event type/template … they're all likely
// to have the same or similar top boxes, but potentially different lower ones"). Under Kinds → Events.
// A template's card is the event card without a route: what moves and transport, the top box (following a
// package, with its own differences), and its own network types and item types, chosen from any in the
// world (owner: "the template needs to be able to select connectors of its own accord"). Events follow it.
// Core: src/world/event-layers.ts. Build log "12 Dec: packages, event templates, and what's next".
import { useState } from "react";
import type { EventTemplate, Journey, Model } from "../../../items/items";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { workOutJourney } from "../../../world/journeys";
import { eventsIn, modelsIn } from "../../../world/models";
import { followersOf, templatesIn } from "../../../world/event-layers";
import { journeyLiveSetup } from "../../../world/model-setup";
import { JourneyModels } from "./journey-models-fold";
import { KindSettings, NetworkSettings } from "./journey-settings";
import { ItemPickField } from "./item-pick-popup";
import { Locked, useCardEdit, useDraftCard } from "./card-edit";
import { CardFold } from "./card-fold";
import { TextBox } from "./text-box";
import { SwipeRow } from "../../swipe";
import { useFollowersAsk } from "./followers-popup";
import { templateOf, itemName } from "../../../world/lookups";
import { isTravelModel } from "../../../world/journey-models";
import { counted } from "../../words";
import { RangeRuleField } from "./range-rule-field";
import { sortedByName } from "../../../world/world";

function newTemplate(world: string, extra: Partial<EventTemplate> = {}): EventTemplate {
  return { key: "", kind: "event-template", world, name: "", journey: { places: [], links: [] }, ...extra };
}

// What a template sets, in a line.
function templateWords(data: AppData, t: EventTemplate): string {
  const nameOf = (key: string | undefined) => (key ? itemName(data.items, key, "?") : "");
  const j = t.journey;
  const users = eventsIn(data.items, t.world).filter((e) => e.journey?.template === t.key).length;
  return [
    j.what ? nameOf(j.what) : "",
    j.setupFrom ? `top box: ${nameOf(j.setupFrom)}` : j.setup ? `top box: ${nameOf(j.setup.model)}` : "no top box yet",
    j.networks?.length ? counted(j.networks.length, "network type") : "",
    j.kinds?.length ? counted(j.kinds.length, "item type") : "",
    users ? counted(users, "event") : "",
  ].filter(Boolean).join(" · ");
}

export function TemplateList({ data, nav, world }: { data: AppData; nav: Nav; world: string }) {
  const templates = sortedByName(templatesIn(data.items, world));
  const remove = async (t: EventTemplate) => {
    const n = followersOf(data.items, t.key).length;
    if (!confirm(`Remove the template ${t.name}?${n ? ` ${counted(n, "event follows", "events follow")} it: they keep only their own settings.` : ""}`)) return;
    await data.setItems(data.items.filter((i) => i.key !== t.key).map((i) => (i.kind === "event" && i.journey?.template === t.key ? { ...i, journey: { ...i.journey, template: undefined } } : i)));
  };
  return (
    <>
      <p className="sub">The lower part of an event (what moves, transport, by network type, by item type), with a top box that follows a model package. Events follow a template, each changing what it needs (◆).</p>
      {templates.length === 0 && <p className="sub">None yet.</p>}
      <ul className="list kind-rows">
        {templates.map((t) => (
          <li key={t.key}>
            <SwipeRow action="Remove" onAction={() => remove(t)}>
              <button onClick={() => nav.open({ name: "event-template", key: t.key })}>
                <span className="title"><span className="kind-lead">▤</span>{t.name}</span>
                <span className="sub">{templateWords(data, t)}</span>
              </button>
            </SwipeRow>
          </li>
        ))}
      </ul>
      <div className="buttons"><button onClick={() => nav.open({ name: "new-event-template", world })}>+ New event template</button></div>
    </>
  );
}

export function EventTemplateScreen({ data, nav, templateKey, world, draft: given, startEditing, holder }: { data: AppData; nav: Nav; templateKey?: string; world?: string; draft?: Partial<EventTemplate>; startEditing?: boolean; holder?: object }) {
  const [draft] = useState<EventTemplate | undefined>(() => (templateKey ? undefined : newTemplate(world ?? "", given)));
  const { item: t, isDraft, change } = useDraftCard<EventTemplate>(data, nav, templateKey, draft, { holder });
  // Changed: each event following it chosen in a list (owner, 12 Dec: "some configurability").
  const followers = useFollowersAsk(data);
  const { editing, bar } = useCardEdit(data, isDraft, startEditing, templateKey, () => nav.back(), undefined, (before) => t && followers.ask(t.name, t.key, before));
  if (!t) return <p className="hint">This template isn't in the world any more.</p>;
  const j = t.journey;
  // A change from the template as it is now (several in a row each build on the last).
  const set = (patch: Partial<Journey>) => {
    const now = templateOf(data.items, t.key) ?? t;
    change({ journey: { ...now.journey, ...patch } });
  };
  const result = workOutJourney(data.items, j);
  const all = sortedByName(modelsIn(data.items, t.world));
  const models = all.filter(isTravelModel);
  const waitModels = all.filter((m: Model) => m.measure === "wait");
  const users = eventsIn(data.items, t.world).filter((e) => e.journey?.template === t.key);
  return (
    <article className="card">
      <p className="sub">{isDraft ? "A new event template: nothing is saved until it has a name." : "An event template: what events following it start with."}</p>
      {bar}
      {followers.popup}
      <Locked editing={editing}>
        <TextBox className="name-box" autoFocus={isDraft} value={t.name} placeholder="Its name (e.g. Lone messenger)" onSave={(v) => v && change({ name: v })} />
        <TextBox className="filter" value={t.about ?? ""} placeholder="What it's for (one line)" onSave={(v) => change({ about: v || undefined })} />
      </Locked>
      <CardFold card="event-template" id="template-what" title="What moves" startOpen>
        <ItemPickField items={data.items} nav={nav} world={t.world} label="What moves" use="what" editing={editing} value={j.what} none="(each event chooses)" set={(what) => set({ what })} />
        <ItemPickField items={data.items} nav={nav} world={t.world} label="Transport" use="transport" editing={editing} value={j.transport} none="(none named)" set={(transport) => set({ transport })} />
        <RangeRuleField items={data.items} journey={j} editing={editing} set={(rangeRule) => set({ rangeRule })} template />
      </CardFold>
      <CardFold card="event-template" id="template-models" title="Top box" startOpen>
        <JourneyModels data={data} nav={nav} world={t.world} journey={j} set={set} result={result} editing={editing} hint={() => ""} />
      </CardFold>
      <CardFold card="event-template" id="template-networks" title={`By network type (${j.networks?.length ?? 0})`} startOpen>
        <NetworkSettings data={data} nav={nav} world={t.world} journey={j} set={set} models={models} editing={editing} topSetup={journeyLiveSetup(data.items, j)} layering={{ standalone: true }} />
      </CardFold>
      <CardFold card="event-template" id="template-kinds" title={`By item type (${j.kinds?.length ?? 0})`} startOpen>
        <KindSettings data={data} nav={nav} world={t.world} journey={j} set={set} editing={editing} waitModels={waitModels} nodes={[]} layering={{ standalone: true }} />
      </CardFold>
      {!isDraft && (
        <CardFold card="event-template" id="template-used" title={`Used by (${users.length})`}>
          <ul className="plain">{users.map((e) => <li key={e.key}><button className="link" onClick={() => nav.open({ name: "event", key: e.key })}>{e.name}</button></li>)}</ul>
          <div className="buttons"><button onClick={() => nav.open({ name: "new-event", world: t.world, draft: { journey: { places: [], links: [], template: t.key } } })}>+ New event from it</button></div>
        </CardFold>
      )}
    </article>
  );
}
