// Choosing which tree a world's screens show (owner, 25 Nov: several trees, by province, by
// terrain …): the one chosen last, remembered while the app is open, else the main tree.
// Design: design/world-structure.md §3 ("different views are different link kinds").
import type { AppData } from "../../app-data";
import type { Item, Link, WorldEvent } from "../../../items/items";
import { firstNetwork, groupsViewKey, LOOSE, networksViewKey, treesViewKey } from "../../../world/views";
import { groupsIn } from "../../../world/groups";
import { useState } from "react";
import { useRemembered } from "./remembered";
import { linkKindsOf, linkKindTree, tickWithFlavours } from "../../../world/kinds";

// The tree a world's screens follow: the one chosen last (remembered), else the main tree. The
// Diagram can also show a network (a connection link kind: owner, 27 Nov); elsewhere a network
// chosen there reads as the first tree.
export function useChosenTree(data: AppData, world: string, withNetworks = false): [string | undefined, (key: string) => void] {
  const trees = [...linkKindsOf(data.items, world, "one parent"), ...(withNetworks ? linkKindsOf(data.items, world, "none") : [])];
  const [chosen, setChosen] = useRemembered(`${world}|tree`, trees[0]?.key ?? "");
  return [trees.find((k) => k.key === chosen)?.key ?? trees[0]?.key, setChosen];
}

// --- The Diagram's view (owner, 28 Nov): a tree (one), or networks or groups, several at once ---------
export type ViewType = "tree" | "network" | "group" | "loose" | "events";
// `trees`: the trees ticked (owner, 2 Dec: several at once); `tree` is the first of them.
// Events (owner, 12 Dec: "an 'events' view via the drop downs in the same way we have others - events both
// zoomed in to the specific nodes required … or the whole network"): the events ticked, drawn on the
// network types their routes use (`networks`); `whole`: the whole of those networks, else only the places
// on the routes (detached sections where routes don't meet).
export type DiagramView = { type: ViewType; tree: string | undefined; trees: string[]; networks: string[]; groups: string[]; events: string[]; whole: boolean };

export function useDiagramView(data: AppData, world: string): [DiagramView, (v: Partial<DiagramView>) => void] {
  const [tree, setTree] = useChosenTree(data, world);
  const networks = linkKindsOf(data.items, world, "none");
  const [type, setType] = useRemembered<ViewType>(`${world}|view-type`, "tree");
  const first = firstNetwork(data.items, world); // the first with connectors (owner, 6 Dec)
  const [nets, setNets] = useRemembered<string[]>(`${world}|view-networks`, first ? [first] : []);
  const [grps, setGrps] = useRemembered<string[]>(`${world}|view-groups`, groupsIn(data.items, world)[0] ? [groupsIn(data.items, world)[0].key] : []);
  const groups = groupsIn(data.items, world);
  const allTrees = linkKindsOf(data.items, world, "one parent");
  const [trs, setTrs] = useRemembered<string[]>(`${world}|view-trees`, []);
  const shownTrees = trs.filter((k) => allTrees.some((t) => t.key === k));
  const trees = shownTrees.length ? shownTrees : tree ? [tree] : [];
  // A network or group view with nothing chosen stays as it is, empty (owner, 1 Dec: "both empty group
  // and network views should be blank, not switch to tree view"); switching to one with nothing chosen
  // picks the first (owner, 1 Dec).
  const events = journeysIn(data.items, world);
  const [evs, setEvs] = useRemembered<string[]>(`${world}|view-events`, events[0] ? [events[0].key] : []);
  const [whole, setWhole] = useRemembered<boolean>(`${world}|view-events-whole`, false);
  const shownEvents = evs.filter((k) => events.some((e) => e.key === k));
  const view: DiagramView = {
    type: type === "network" && networks.length === 0 ? "tree" : type === "group" && groups.length === 0 ? "tree" : type === "events" && (events.length === 0 || networks.length === 0) ? "tree" : type,
    tree: trees[0] ?? tree,
    trees,
    networks: type === "events" ? networksOfEvents(data.items, world, shownEvents) : nets.filter((k) => networks.some((n) => n.key === k)),
    groups: grps.filter((k) => groups.some((g) => g.key === k)),
    events: shownEvents,
    whole,
  };
  const set = (v: Partial<DiagramView>) => {
    const shownNets = nets.filter((k) => networks.some((n) => n.key === k));
    const shownGroups = grps.filter((k) => groups.some((g) => g.key === k));
    if (v.type === "network" && v.type !== type && !v.networks && shownNets.length === 0 && first) setNets([first]);
    if (v.type === "group" && v.type !== type && !v.groups && shownGroups.length === 0 && groups[0]) setGrps([groups[0].key]);
    if (v.type) setType(v.type);
    if (v.tree) (setTree(v.tree), setTrs([v.tree]));
    if (v.trees) (setTrs(v.trees), v.trees[0] && setTree(v.trees[0]));
    if (v.networks) setNets(v.networks);
    if (v.groups) setGrps(v.groups);
    if (v.events) setEvs(v.events);
    if (v.whole !== undefined) setWhole(v.whole);
  };
  return [view, set];
}

// The view as it's drawn: the Events view is drawn as the network types its routes use.
export type DrawnView = Omit<DiagramView, "type"> & { type: Exclude<ViewType, "events"> };
export function drawnView(view: DiagramView): DrawnView {
  return { ...view, type: view.type === "events" ? "network" : view.type };
}

// The events with a route, by name.
export function journeysIn(items: Item[], world: string): WorldEvent[] {
  return items.filter((i): i is WorldEvent => i.kind === "event" && i.world === world && (i.journey?.places.length ?? 0) > 1).sort((a, b) => a.name.localeCompare(b.name));
}

// The network types the events' routes go along (each connector's type); none: every network type.
export function networksOfEvents(items: Item[], world: string, events: string[]): string[] {
  const all = linkKindsOf(items, world, "none").map((k) => k.key);
  const used = new Set(items.filter((i): i is WorldEvent => i.kind === "event" && events.includes(i.key)).flatMap((e) => e.journey?.links ?? []).map((k) => items.find((i): i is Link => i.kind === "link" && i.key === k)?.linkKind).filter((k): k is string => !!k && all.includes(k)));
  return used.size ? all.filter((k) => used.has(k)) : all;
}

// The key the view is laid out and kept under.
export function viewKeyOf(view: DiagramView): string | undefined {
  if (view.type === "network" || view.type === "events") return view.networks.length ? networksViewKey(view.networks) : undefined;
  if (view.type === "group") return view.groups.length ? groupsViewKey(view.groups) : undefined;
  if (view.type === "loose") return LOOSE;
  return view.trees.length > 1 ? treesViewKey(view.trees) : view.tree;
}

// Every tree, network type or group of the view's type ticked (owner, 10 Dec: "a 'Show All' button").
export function allOfView(data: AppData, world: string, type: ViewType): Partial<DiagramView> {
  if (type === "tree") return { trees: linkKindsOf(data.items, world, "one parent").map((k) => k.key) };
  if (type === "network") return { networks: linkKindsOf(data.items, world, "none").map((k) => k.key) };
  if (type === "group") return { groups: groupsIn(data.items, world).map((g) => g.key) };
  return {};
}

export function ViewPicker({ data, world, view, onChange, onOpen }: { data: AppData; world: string; view: DiagramView; onChange: (v: Partial<DiagramView>) => void; onOpen: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  const trees = linkKindsOf(data.items, world, "one parent");
  const networks = linkKindsOf(data.items, world, "none");
  const groups = groupsIn(data.items, world);
  // Network types with their flavours under them (owner, 1 Dec).
  const list = view.type === "tree" || view.type === "network" ? linkKindTree(data.items, world, view.type === "tree" ? "one parent" : "none").map((t) => ({ key: t.kind.key, name: `${t.depth ? `${"\u00a0\u00a0".repeat(t.depth)}↳ ` : ""}${t.kind.name}` })) : groups.map((g) => ({ key: g.key, name: g.name }));
  if (view.type === "events") return <EventsPicker data={data} world={world} view={view} onChange={onChange} />;
  const chosen = view.type === "tree" ? view.trees : view.type === "network" ? view.networks : view.groups;
  const toggle = (key: string) => {
    const next = chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key];
    if (view.type === "tree") return next.length && onChange({ trees: trees.map((t) => t.key).filter((k) => next.includes(k)) }); // one tree always shown, in the world's order
    onChange(view.type === "network" ? { networks: tickWithFlavours(data.items, world, chosen, key) } : { groups: next });
  };
  const summary = chosen.length === 0 ? "choose…" : chosen.length === 1 ? (list.find((c) => c.key === chosen[0])?.name ?? "1").replace(/^[\u00a0 ]*↳ /, "") : `${chosen.length} shown`;
  return (
    <span className="tree-picker">
      <select value={view.type} onChange={(e) => onChange({ type: e.target.value as ViewType })}>
        <option value="tree">Tree</option>
        {networks.length > 0 && <option value="network">Network</option>}
        {groups.length > 0 && <option value="group">Group</option>}
        <option value="loose">Loose</option>
        {networks.length > 0 && journeysIn(data.items, world).length > 0 && <option value="events">Events</option>}
      </select>
      {view.type === "loose" ? null : (
        <span className="areas-menu">
          <button className="tool" onClick={() => setOpen(!open)}>{summary} ▾</button>
          {/* Its settings card, as for a tree (owner, 29 Nov); several shown: each has its ⚙ in the list. */}
          {chosen.length === 1 && <button className="tool" aria-label="Its settings" title="Its settings" onClick={() => onOpen(chosen[0])}>⚙</button>}
          {open && (
            <>
              <div className="menu-catcher" onClick={() => setOpen(false)} />
              <div className="filter-panel view-choices">
                <div className="sub">{view.type === "tree" ? "Trees shown together" : view.type === "network" ? "Network types shown together" : "Groups shown together"}</div>
                <div className="sub"><button className="link" onClick={() => onChange(allOfView(data, world, view.type))}>Show all</button></div>
                {list.map((c) => (
                  <div key={c.key} className="view-choice">
                    <label className="choice"><input type="checkbox" checked={chosen.includes(c.key)} onChange={() => toggle(c.key)} /> {c.name}</label>
                    <button className="link" aria-label="Open" onClick={() => onOpen(c.key)}>⚙</button>
                  </div>
                ))}
              </div>
            </>
          )}
        </span>
      )}
    </span>
  );
}

// The Events view's picker: the view type, the events shown (each with a route), and whether the whole of
// their networks shows or only the places on their routes.
function EventsPicker({ data, world, view, onChange }: { data: AppData; world: string; view: DiagramView; onChange: (v: Partial<DiagramView>) => void }) {
  const [open, setOpen] = useState(false);
  const events = journeysIn(data.items, world);
  const networks = linkKindsOf(data.items, world, "none");
  const groups = groupsIn(data.items, world);
  const summary = view.events.length === 0 ? "choose…" : view.events.length === 1 ? events.find((e) => e.key === view.events[0])?.name ?? "1" : `${view.events.length} events`;
  const flip = (key: string) => onChange({ events: view.events.includes(key) ? view.events.filter((k) => k !== key) : [...view.events, key] });
  return (
    <span className="tree-picker">
      <select value={view.type} onChange={(e) => onChange({ type: e.target.value as ViewType })}>
        <option value="tree">Tree</option>
        {networks.length > 0 && <option value="network">Network</option>}
        {groups.length > 0 && <option value="group">Group</option>}
        <option value="loose">Loose</option>
        <option value="events">Events</option>
      </select>
      <span className="areas-menu">
        <button className="tool" onClick={() => setOpen(!open)}>{summary} ▾</button>
        {open && (
          <>
            <div className="menu-catcher" onClick={() => setOpen(false)} />
            <div className="filter-panel view-choices">
              <div className="sub">Events shown together</div>
              <div className="sub"><button className="link" onClick={() => onChange({ events: events.map((e) => e.key) })}>Show all</button></div>
              {events.map((e) => (
                <div key={e.key} className="view-choice">
                  <label className="choice"><input type="checkbox" checked={view.events.includes(e.key)} onChange={() => flip(e.key)} /> {e.name}</label>
                </div>
              ))}
            </div>
          </>
        )}
      </span>
      <select className="events-whole" aria-label="How much of the network" value={view.whole ? "whole" : "routes"} onChange={(e) => onChange({ whole: e.target.value === "whole" })}>
        <option value="routes">Only the routes</option>
        <option value="whole">The whole network</option>
      </select>
    </span>
  );
}
