// World → the open world: the Diagram (the central tool) and Kinds (the world's settings), plus the
// screen for a new kind (a new item is its own card: PlaceScreen). Items and Maps were taken out on 30 Nov (owner: "will come
// back to them later"); Find in the World bar reaches any item.
// Design: design/world-structure.md §1 (one kind of node: a thing, here a "world item": owner,
// 25 Nov), §2 (kinds as world content), §3 (several trees: "different views are different link
// kinds"), §4 (containment; groups as area things); spec/session-20-notes-3.md §0.1.
import { TemplateBoard } from "./template-board";
import { FieldPackageList } from "./field-package-screen";
import { differencesOf } from "../../../world/places";
import { useState, type ReactNode } from "react";
import { Board, type BoardSource } from "./board";
import { featureSource, storedSource } from "./board-sources";
import { fieldPackagesIn } from "../../../world/field-lists";
import { eventsIn, modelsIn } from "../../../world/models";
import type { Item, LinkKind, ThingKind } from "../../../items/items";
import { LinkKindScreen, ThingKindScreen } from "./KindScreens";
import { FeatureList } from "./FeatureScreen";
import { EventList } from "./EventScreens";
import { ModelList } from "./model-screen";
import { TemplateList } from "./event-template-screen";
import { templatesIn } from "../../../world/event-layers";
import { featuresIn, linkKindsIn, linksIn, newLinkKind, newThingKind, removeThingKind, thingKindsIn, thingsIn, worldOf } from "../../../world/world";
import { SwipeRow } from "../../swipe";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { useRemembered } from "./remembered";
import { TreeDiagram } from "./TreeDiagram";
import { BulkScreen } from "./BulkScreen";
import { WorldSettingsScreen } from "./world-settings-screen";
import { linkKindStyle } from "../../../world/links";
import { worldTab } from "./Trail";
import { directionOf, inOrder, linkKindTree, moveInOrder, removeLinkKind } from "../../../world/kinds";
import { KindLead } from "./icon-look";
import { itemName } from "../../../world/lookups";
import { DragHandle, useDragOrder } from "./drag-order";

export function WorldScreen({ data, nav, worldKey }: { data: AppData; nav: Nav; worldKey: string }) {
  // Which section is open: chosen in the World bar (src/app/screens/world/Trail.tsx), read here.
  const tab = worldTab(worldKey);
  const [, setChanged] = useState(0);
  const world = worldOf(data.items, worldKey);
  if (!world) return <p className="hint">This world isn't on the device any more.</p>;
  const save = async (items: Item[]) => (await data.setItems(items), setChanged((n) => n + 1));

  return (
    <section>
      <h1>{world.name}</h1>
      {world.description && <p className="sub">{world.description}</p>}
      {tab === "diagram" && <TreeDiagram data={data} nav={nav} world={worldKey} save={save} />}
      {tab === "kinds" && <Kinds data={data} nav={nav} world={worldKey} save={save} />}
      {tab === "bulk" && <BulkScreen data={data} world={worldKey} save={save} />}
      {tab === "settings" && <WorldSettingsScreen data={data} world={worldKey} save={save} />}
    </section>
  );
}

export type Part = { data: AppData; nav: Nav; world: string; save: (items: Item[]) => Promise<void> };

// --- Kinds: item templates, containers, network types and features --------------------------------

// World → Kinds: the world's settings (owner, 27–28 Nov; 1 Dec), in tabs (owner, 5 Dec: "the Kinds
// screen moves to tabs"):
//   - Items: Item templates (kinds of item: a kind is a template, with flavours folding under it; those
//     made for connectors grouped apart) · Containers (trees and group kinds) · Features;
//   - Connectors: Network types (and link containers, the containers of connectors) · Connector item
//     templates (the matching kinds of item: Road for road);
//   - Features: one list for items and connectors both, and packages (owner, 7 Dec: "why is there still
//     separate feature sections?"): each feature says where it goes;
//   - Events: events, and the models their journeys are worked out by (owner, 9 Dec: "Put events in
//     their own place in kinds for now").
// Each kind opens its card; Add goes straight to a new card, saved once it has a name.
type KindsTab = "field-packages" | "templates" | "containers" | "features" | "packages" | "networks" | "connector-templates" | "events" | "event-templates" | "models" | "model-packages";
type Side = "items" | "connectors" | "features" | "events";
const TABS: Record<Side, [KindsTab, string][]> = {
  items: [["templates", "Item templates"], ["containers", "Containers"], ["field-packages", "Field packages"]],
  connectors: [["networks", "Network types"], ["connector-templates", "Connector item templates"]],
  features: [["features", "Features"], ["packages", "Packages"]],
  events: [["events", "Events"], ["event-templates", "Event templates"], ["models", "Models"], ["model-packages", "Model packages"]],
};
// The old connector feature tabs (remembered from before 7 Dec) open the one list.
const OLD_TABS: Record<string, KindsTab> = { "connector-features": "features", "connector-packages": "packages" };

function Kinds({ data, nav, world, save }: Part) {
  const [remembered, setTab] = useRemembered<KindsTab>(`${world}|kinds-tab`, "templates");
  const tab = OLD_TABS[remembered] ?? remembered;
  const side = (Object.keys(TABS) as Side[]).find((s) => TABS[s].some(([t]) => t === tab)) ?? "items";
  const tabs = TABS[side];
  const linkKinds = inOrder(data.items, world, linkKindsIn(data.items, world)); // the owner's display order
  const of = (h: LinkKind["hierarchy"]) => linkKinds.filter((k) => k.hierarchy === h);
  // Item templates made for connectors (a network type's matching kind of item: Road for road).
  const forConnectors = new Set(of("none").map((k) => k.itemKind).filter((k): k is string => !!k));
  const removeKind = async (key: string, name: string) => {
    const only = thingsIn(data.items, world).filter((t) => t.kinds.length === 1 && t.kinds[0] === key).length;
    if (only) return alert(`${only} item${only === 1 ? " has" : "s have"} no other template than ${name}: every item needs one, so give ${only === 1 ? "it" : "them"} another first.`);
    const count = thingsIn(data.items, world).filter((t) => t.kinds.includes(key)).length;
    if (!confirm(`Remove the item template ${name}?${count ? ` ${count} item${count === 1 ? "" : "s"} lose it; their fields stay as their own.` : ""}`)) return;
    await save(removeThingKind(data.items, key));
  };
  const removeLink = async (key: string, name: string) => {
    const count = linksIn(data.items, world).filter((l) => l.linkKind === key).length;
    if (!confirm(`Remove ${name}?${count ? ` Its ${count} connector${count === 1 ? "" : "s"} go too.` : ""}`)) return;
    await save(removeLinkKind(data.items, world, key));
  };
  const add = (what: NewKindWhat) => nav.open({ name: "new-kind", world, what });
  // Tucked templates (generic parents: owner, 11 Dec) left out unless asked; a List or a Board of groups.
  const [showTucked, setShowTucked] = useRemembered(`${world}|kinds-tucked`, false);
  const [layout, setLayout] = useRemembered<"list" | "board">(`${world}|kinds-layout`, "list");
  const tuckedCount = thingKindsIn(data.items, world).filter((k) => k.tucked).length;
  const templates = (which: "ordinary" | "connectors") => <ItemKindRows data={data} nav={nav} world={world} save={save} parent={undefined} depth={0} onRemove={removeKind} only={(k) => forConnectors.has(k.key) === (which === "connectors")} showTucked={showTucked} />;

  return (
    <>
      <p className="sub">The world's settings: its own, change them freely. Swipe one left to remove it; drag ⠿ to set the order.</p>
      <nav className="segments">
        <button className={side === "items" ? "on" : ""} onClick={() => setTab("templates")}>Items</button>
        <button className={side === "connectors" ? "on" : ""} onClick={() => setTab("networks")}>Connectors</button>
        <button className={side === "features" ? "on" : ""} onClick={() => setTab("features")}>Features</button>
        <button className={side === "events" ? "on" : ""} onClick={() => setTab("events")}>Events</button>
      </nav>
      <nav className="segments small kinds-tabs">
        {tabs.map(([t, label]) => <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{label}</button>)}
      </nav>
      {tab === "templates" && (
        <>
          <p className="sub">What an item is (a settlement, a landscape): each with its fields; a template can be a flavour of another (set on its card), folding under it here.</p>
          <div className="buttons kinds-view">
            <nav className="segments small">
              <button className={layout === "list" ? "on" : ""} onClick={() => setLayout("list")}>List</button>
              <button className={layout === "board" ? "on" : ""} onClick={() => setLayout("board")}>Board (groups)</button>
            </nav>
            {tuckedCount > 0 && <label className="choice"><input type="checkbox" checked={showTucked} onChange={() => setShowTucked(!showTucked)} /> Show tucked away ({tuckedCount})</label>}
          </div>
          {layout === "board" ? <TemplateBoard data={data} nav={nav} world={world} save={save} showTucked={showTucked} /> : templates("ordinary")}
          <div className="buttons"><button onClick={() => add("item")}>+ New item template</button></div>
          {layout === "list" && forConnectors.size > 0 && (
            <>
              <div className="sub field-group kinds-subhead">Made for connectors</div>
              <p className="sub">The matching item templates of network types (Road for road): also under Connectors.</p>
              {templates("connectors")}
            </>
          )}
        </>
      )}
      {tab === "field-packages" && (
        <ListOrBoard id={`${world}|field-packages`} list={<FieldPackageList data={data} nav={nav} world={world} />} newButton={<button onClick={() => nav.open({ name: "new-field-package", world })}>+ New field package</button>}
          board={() => storedSource(world, "field-packages", data.items, fieldPackagesIn(data.items, world).map((p) => ({ key: p.key, name: p.name, icon: "≡" })).sort(byName), "All field packages", (key) => nav.open({ name: "field-package", key }))} data={data} save={save} />
      )}
      {tab === "containers" && (
        <>
          <p className="sub">Hold items, always one way: a tree (in one container at a time) or a group (in many at once).</p>
          <div className="sub field-group">Trees · shown in this order: the first is used wherever no tree is chosen</div>
          <LinkKindList data={data} nav={nav} world={world} save={save} kinds={of("one parent")} onRemove={removeLink} />
          <div className="buttons"><button onClick={() => add("one parent")}>+ New tree</button></div>
          <div className="sub field-group">Group kinds · a kind of membership ("in area", "in alliance"); a group itself is an item (the Diagram's + New group)</div>
          <LinkKindList data={data} nav={nav} world={world} save={save} kinds={of("several parents")} onRemove={removeLink} />
          <div className="buttons"><button onClick={() => add("several parents")}>+ New group kind</button></div>
        </>
      )}
      {tab === "networks" && (
        <>
          <p className="sub">What a connector is: it joins two items (a road, an alliance, a feud), one way or both. Drawn as lines on the Diagram, with fields; each type can be shown as a network on the Diagram.</p>
          <LinkKindList data={data} nav={nav} world={world} save={save} kinds={of("none")} onRemove={removeLink} />
          <div className="buttons"><button onClick={() => add("none")}>+ New network type</button></div>
          <div className="sub field-group kinds-subhead">Containers of connectors</div>
          <p className="sub">Link containers: an item that holds connectors (a road of its stretches, a border).</p>
          <LinkKindList data={data} nav={nav} world={world} save={save} kinds={of("links")} onRemove={removeLink} />
          <div className="buttons"><button onClick={() => add("links")}>+ New link container</button></div>
        </>
      )}
      {tab === "connector-templates" && (
        <>
          <p className="sub">The item templates a connector can be or be part of: a network type's matching template (Road for road), set on the network type's card.</p>
          {forConnectors.size ? templates("connectors") : <p className="sub">None yet: a network type's card sets its matching item template.</p>}
        </>
      )}
      {tab === "features" && (
        <ListOrBoard id={`${world}|features`} list={<FeatureList data={data} nav={nav} world={world} />} boardName="Board (types)" newButton={<button onClick={() => nav.open({ name: "new-feature", world, form: "feature" })}>+ New feature</button>}
          board={() => featureSource(data.items, nav, world)} data={data} save={save} />
      )}
      {tab === "packages" && (
        <ListOrBoard id={`${world}|packages`} list={<FeatureList data={data} nav={nav} world={world} show="packages" />} newButton={<button onClick={() => nav.open({ name: "new-feature", world, form: "package" })}>+ New package</button>}
          board={() => storedSource(world, "feature-packages", data.items, featuresIn(data.items, world).filter((f) => f.form === "package").map((f) => ({ key: f.key, name: f.name, icon: "▣" })).sort(byName), "All packages", (key) => nav.open({ name: "feature", key }))} data={data} save={save} />
      )}
      {tab === "events" && (
        <ListOrBoard id={`${world}|events`} list={<EventList data={data} nav={nav} world={world} />} newButton={<button onClick={() => nav.open({ name: "new-event", world })}>+ New event (a journey)</button>}
          board={() => storedSource(world, "events", data.items, eventsIn(data.items, world).map((e) => ({ key: e.key, name: e.name, icon: "🧭" })).sort(byName), "All events", (key) => nav.open({ name: "event", key }))} data={data} save={save} />
      )}
      {tab === "event-templates" && (
        <ListOrBoard id={`${world}|event-templates`} list={<TemplateList data={data} nav={nav} world={world} />} newButton={<button onClick={() => nav.open({ name: "new-event-template", world })}>+ New event template</button>}
          board={() => storedSource(world, "event-templates", data.items, templatesIn(data.items, world).map((t) => ({ key: t.key, name: t.name, icon: "▤" })).sort(byName), "All event templates", (key) => nav.open({ name: "event-template", key }))} data={data} save={save} />
      )}
      {(tab === "models" || tab === "model-packages") && (
        <ListOrBoard key={tab} id={`${world}|${tab}`} list={<ModelList data={data} nav={nav} world={world} show={tab === "models" ? "models" : "packages"} />} newButton={<button onClick={() => nav.open({ name: "new-model", world, ...(tab === "model-packages" ? { asPackage: true } : {}) })}>{tab === "models" ? "+ New model" : "+ New model package"}</button>}
          board={() => storedSource(world, tab, data.items, modelsIn(data.items, world).filter((m) => (m.measure === "package") === (tab === "model-packages")).map((m) => ({ key: m.key, name: m.name, icon: m.measure === "package" ? "▣" : "ƒ" })).sort(byName), tab === "models" ? "All models" : "All model packages", (key) => nav.open({ name: "model", key }))} data={data} save={save} />
      )}
    </>
  );
}

// A list or a board of groups (owner, 12 Dec: "Packages gets the board view as well. Same for events and
// models … start with the same viewing templates that we currently have"): which is remembered per list.
function ListOrBoard({ id, list, board, newButton, boardName = "Board (groups)", data, save }: { id: string; list: ReactNode; board: () => BoardSource; newButton: ReactNode; boardName?: string; data: AppData; save: (items: Item[]) => Promise<void> }) {
  const [layout, setLayout] = useRemembered<"list" | "board">(`${id}|layout`, "list");
  return (
    <>
      <div className="buttons kinds-view">
        <nav className="segments small">
          <button className={layout === "list" ? "on" : ""} onClick={() => setLayout("list")}>List</button>
          <button className={layout === "board" ? "on" : ""} onClick={() => setLayout("board")}>{boardName}</button>
        </nav>
      </div>
      {layout === "list" ? list : (
        <>
          <Board source={board()} items={data.items} save={save} />
          <div className="buttons">{newButton}</div>
        </>
      )}
    </>
  );
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

// Kinds of item in their flavour tree: a kind with flavours has a twisty to fold them (owner, 28 Nov:
// "the flavours … need to be collapsible").
function ItemKindRows({ data, nav, world, save, parent, depth, onRemove, only, showTucked }: Part & { parent: string | undefined; depth: number; onRemove: (key: string, name: string) => void; only?: (k: ThingKind) => boolean; showTucked?: boolean }) {
  const all = thingKindsIn(data.items, world);
  const keys = new Set(all.map((k) => k.key));
  // `only`: which top-level templates (their flavours follow them).
  const under = (p: string | undefined) => inOrder(data.items, world, all.filter((k) => (p ? k.flavourOf === p : (!k.flavourOf || !keys.has(k.flavourOf)) && (!only || only(k)))));
  // A tucked template is left out, its flavours shown in its place (owner, 11 Dec: "some of the useful
  // templates are mid line").
  const open = (list: ThingKind[]): ThingKind[] => list.flatMap((k) => (k.tucked && !showTucked ? open(under(k.key)) : [k]));
  const here = open(under(parent));
  const drag = useDragOrder((key, to) => save(moveInOrder(data.items, world, here, key, { to })));
  if (here.length === 0) return null;
  return (
    <ul className="list kind-rows">
      {here.map((k) => <ItemKindRow key={k.key} data={data} nav={nav} world={world} save={save} kind={k} depth={depth} onRemove={onRemove} showTucked={showTucked} handle={drag.handle(k.key, here.map((x) => x.key))} look={drag.rowClass(k.key)} />)}
    </ul>
  );
}

function ItemKindRow({ data, nav, world, save, kind: k, depth, onRemove, showTucked, handle, look }: Part & { kind: ThingKind; depth: number; onRemove: (key: string, name: string) => void; showTucked?: boolean; handle: Parameters<typeof DragHandle>[0]; look: string }) {
  const [open, setOpen] = useRemembered(`${world}|kind-open|${k.key}`, true);
  const flavours = thingKindsIn(data.items, world).filter((f) => f.flavourOf === k.key);
  return (
    <li className={k.flavourOf ? "derived" : undefined}>
      <div className={"ordered-row" + look} data-order-key={k.key} style={{ paddingLeft: depth * 18 }}>
        {flavours.length > 0 ? <button className="twisty" aria-label={open ? "Fold" : "Unfold"} onClick={() => setOpen(!open)}>{open ? "▾" : "▸"}</button> : <span className="twisty-space" />}
        <SwipeRow action="Remove" onAction={() => onRemove(k.key, k.name)}>
          <button onClick={() => nav.open({ name: "thing-kind", key: k.key })}>
            <span className="title"><KindLead icon={k.icon} look={k.look} />{depth > 0 ? "↳ " : ""}{k.name}{k.flavourOf && <FromMark name={data.items.find((i) => i.key === k.flavourOf)?.name} />}{k.tucked ? <span className="sub"> · tucked away</span> : null}</span>
            <span className="sub">{[flavours.length ? `${flavours.length} flavour${flavours.length === 1 ? "" : "s"}` : "", k.about, k.fields.map((f) => f.name).join(", ")].filter(Boolean).join(" · ") || (depth > 0 ? "its parent's fields" : "no fields yet")}</span>
          </button>
        </SwipeRow>
        {/* A new item of this template, straight from the list (owner, 11 Dec). */}
        <button className="link new-of-kind" aria-label={`New ${k.name}`} title={`New ${k.name}`} onClick={() => nav.open({ name: "new-item", world, kind: k.key, title: `A new ${k.name}` })}>+</button>
        <DragHandle {...handle} />
      </div>
      {open && <ItemKindRows data={data} nav={nav} world={world} save={save} parent={k.key} depth={depth + 1} onRemove={onRemove} showTucked={showTucked} />}
    </li>
  );
}

// A new kind: its card straight away, held until it has a name (owner, 28 Nov).
export type NewKindWhat = "item" | LinkKind["hierarchy"];

export function NewKindScreen({ data, nav, world, what, token, draft: given }: { data: AppData; nav: Nav; world: string; what: NewKindWhat; token?: string; draft?: Partial<LinkKind> }) {
  if (what === "item") return <ThingKindScreen data={data} nav={nav} token={token} draft={newThingKind(data.items, world, "")} />;
  // A draft can come pre-filled (owner, 28 Nov: "pre populate the types"): a network type's ends from
  // the two items it will connect.
  const draft = newLinkKind(data.items, world, "", what, given);
  return <LinkKindScreen data={data} nav={nav} draft={draft} token={token} />;
}

// One section's link kinds: tap to open, swipe to remove, drag ⠿ to order within the section.
function LinkKindList({ data, nav, world, save, kinds, onRemove }: Part & { kinds: LinkKind[]; onRemove: (key: string, name: string) => void }) {
  const drag = useDragOrder((key, to) => {
    const k = kinds.find((x) => x.key === key);
    if (k) save(moveInOrder(data.items, world, siblingsOf(k), key, { to }));
  });
  if (kinds.length === 0) return <p className="sub">None yet.</p>;
  // The same row as a kind of item's (owner, 29 Nov: "inconsistent and messy"): a mark (its line, in
  // its colour), the name, then one line of detail. Flavours under their type (owner, 1 Dec).
  const tree = kinds[0] ? linkKindTree(data.items, world, kinds[0].hierarchy).filter((t) => kinds.some((k) => k.key === t.kind.key)) : [];
  const depthOf = new Map(tree.map((t) => [t.kind.key, t.depth]));
  const ordered = tree.map((t) => t.kind);
  const siblingsOf = (k: LinkKind) => ordered.filter((x) => (x.flavourOf ?? "") === (k.flavourOf ?? ""));
  return (
    <ul className="list kind-rows">
      {ordered.map((k) => (
        <li key={k.key} className={"ordered-row" + (k.flavourOf || k.basedOn ? " derived" : "") + drag.rowClass(k.key)} data-order-key={k.key} style={{ paddingLeft: (depthOf.get(k.key) ?? 0) * 18 }}>
          <span className="twisty-space" />
          <SwipeRow action="Remove" onAction={() => onRemove(k.key, k.name)}>
            <button onClick={() => nav.open({ name: "link-kind", key: k.key })}>
              <span className="title"><span className="kind-lead"><span className={`kind-line ${linkKindStyle(data.items, world, k).line}`} style={{ color: k.hierarchy === "none" ? linkKindStyle(data.items, world, k).colour : k.colour ?? "var(--muted)" }} /></span>{(depthOf.get(k.key) ?? 0) > 0 ? "↳ " : ""}{k.name}{k.reverseName ? ` / ${k.reverseName}` : ""}{(k.flavourOf || k.basedOn) && <FromMark name={data.items.find((i) => i.key === (k.flavourOf ?? k.basedOn))?.name} />}</span>
              <span className="sub">{[k.flavourOf ? `flavour of ${itemName(data.items, k.flavourOf, "?")}` : "", k.basedOn ? `derived: follows ${itemName(data.items, k.basedOn, "?")}, ${differencesOf(data.items, world, k.key).length} difference(s)` : "", k.hierarchy === "none" ? directionOf(data.items, k.key) : "", k.strictness === "warn" ? "warn only" : "", k.about].filter(Boolean).join(" · ") || "no description yet"}</span>
            </button>
          </SwipeRow>
          <DragHandle {...drag.handle(k.key, siblingsOf(k).map((x) => x.key))} />
        </li>
      ))}
    </ul>
  );
}

// Where a flavour or a derived tree comes from (owner, 6 Dec: "the derived nature should be much more
// visible … one treatment and style"): the same mark on both, beside the name.
function FromMark({ name }: { name: string | undefined }) {
  return <span className="from-mark">from {name ?? "?"}</span>;
}
