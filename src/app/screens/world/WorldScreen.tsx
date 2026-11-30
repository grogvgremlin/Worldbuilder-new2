// World → the open world: its items (as a tree, or in groups), a tree diagram, its maps, its kinds.
// Design: design/world-structure.md §1 (one kind of node: a thing, here a "world item": owner,
// 25 Nov), §2 (kinds as world content), §3 (several trees: "different views are different link
// kinds"), §4 (containment; groups as area things), §5 (maps); spec/session-20-notes-3.md §0.1
// (structure first on the phone, a canvas as another view).
import { useState, type ReactNode } from "react";
import type { Item, LinkKind, Thing, ThingKind } from "../../../items/items";
import { LinkKindScreen, ThingKindScreen } from "./KindScreens";
import { settle } from "./pending";
import { linkKindsIn, linksIn, mapsIn, newKey, removeThing, removeThingKind, thingKindsIn, thingsIn, worldOf } from "../../../world/world";
import { SwipeRow } from "../../swipe";
import { childrenOf, firstTree, isContainer, looseItems, outOfScope, removeFromScope, pathOf, setParent, topPlaces, treeKinds, treeWarnings } from "../../../world/places";
import { iconOf, newMap } from "../../../world/maps";
import { addToGroup, effectiveMembers, groupLinkKinds, groupsIn, isOnlyAGroup, membersOf, newGroupLinkKind } from "../../../world/groups";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { recall, recalled, rememberAll, useRemembered } from "./remembered";
import { useFoldAll } from "./fold-all";
import { ScopePicks } from "./scope-picks";
import type { Brings } from "../../../world/groups";
import { groupKindFor } from "../../../world/bulk";
import { TreeDiagram } from "./TreeDiagram";
import { containerKindsFor, fieldSummary, linkContainerKinds, linkKindsInOrder, linkKindStyle, linkTitle, plainLinks, removeLink } from "../../../world/links";
import { linkContainersIn } from "./link-lines";
import { networkKinds } from "../../../world/network";
import { TreePicker, useChosenTree } from "./tree-picker";
import { hasKind, inOrder, itemsWithMisfits, kindTree, misfitLinks, moveInOrder, refusal, removeLinkKind, setFlavourOf, type Misfit } from "../../../world/kinds";

type Tab = "items" | "diagram" | "maps" | "kinds";

export function WorldScreen({ data, nav, worldKey }: { data: AppData; nav: Nav; worldKey: string }) {
  // Which section is open: chosen in the World bar (src/app/screens/world/Trail.tsx), read here.
  const tab = recall<Tab>(`${worldKey}|tab`, "items");
  const [, setChanged] = useState(0);
  const world = worldOf(data.items, worldKey);
  if (!world) return <p className="hint">This world isn't on the device any more.</p>;
  const save = async (items: Item[]) => (await data.setItems(items), setChanged((n) => n + 1));

  return (
    <section>
      <h1>{world.name}</h1>
      {world.description && <p className="sub">{world.description}</p>}
      {tab === "items" && <Items data={data} nav={nav} world={worldKey} save={save} />}
      {tab === "diagram" && <TreeDiagram data={data} nav={nav} world={worldKey} save={save} />}
      {tab === "maps" && <Maps data={data} nav={nav} world={worldKey} save={save} />}
      {tab === "kinds" && <Kinds data={data} nav={nav} world={worldKey} save={save} />}
    </section>
  );
}

export type Part = { data: AppData; nav: Nav; world: string; save: (items: Item[]) => Promise<void> };

// --- Items (owner, 27 Nov: "the items tab is the one in most need of clean up"): choose what to show
// (a type), then which one, then the list. Types: all items (by kind), trees, groups, link
// containers, connections, loose items, and links that don't fit (when there are any). Finding by
// name works across everything.

type ItemsView = "all" | "trees" | "groups" | "linkContainers" | "connections" | "loose" | "misfits";
type Shape = "all" | "containers" | "base";
const ANY = ""; // "which one": every kind of that type

function Items({ data, nav, world, save }: Part) {
  const [stored, setView] = useRemembered<string>(`${world}|items-view`, "trees");
  // Views stored by the earlier build: "tree" and "links".
  const view: ItemsView = stored === "tree" ? "trees" : stored === "links" ? "connections" : (stored as ItemsView);
  const [epoch, setEpoch] = useState(0); // bumped by Fold all / Open all: the tree redraws
  const [tree, setTree] = useChosenTree(data, world);
  // Which one, per type (groups, link containers, connections): one remembered map, as the type changes.
  const [whichBy, setWhichBy] = useRemembered<Record<string, string>>(`${world}|items-which`, {});
  const which = whichBy[view] ?? ANY;
  const setWhich = (key: string) => setWhichBy({ ...whichBy, [view]: key });
  const [shape, setShape] = useRemembered<Shape>(`${world}|shape`, "all");
  const [text, setText] = useState("");
  const [kind, setKind] = useState<string | null>(null);
  const kinds = kindTree(data.items, world);
  const warnings = treeWarnings(data.items, world, tree);
  const misfits = misfitLinks(data.items, world);
  const searching = text.trim() !== "";
  const allItems = thingsIn(data.items, world)
    .filter((t) => (kind ? hasKind(data.items, world, t.kinds, kind) : true)) // a kind's flavours count
    .filter((t) => shape === "all" || (shape === "containers") === isContainer(data.items, world, t.key))
    .sort((a, b) => a.name.localeCompare(b.name));
  const matches = thingsIn(data.items, world).filter((t) => matchesText(t, text)).sort((a, b) => a.name.localeCompare(b.name));
  const worldName = worldOf(data.items, world)?.name ?? "";
  const row = (t: Thing) => (
    <li key={t.key}>
      <SwipeRow action="Remove" onAction={() => removeItem(data, save, t)}>
        <PlaceRow data={data} thing={t} withPath onOpen={() => nav.open({ name: "place", key: t.key })} />
      </SwipeRow>
    </li>
  );
  const types: { id: ItemsView; label: string; show: boolean }[] = [
    { id: "all", label: "All items", show: true },
    { id: "trees", label: "Trees", show: true },
    { id: "groups", label: "Groups", show: true },
    { id: "linkContainers", label: "Link containers", show: linkContainerKinds(data.items, world).length > 0 || linkContainersIn(data.items, world).length > 0 },
    { id: "connections", label: `Connectors (${plainLinks(data.items, world).length})`, show: true },
    { id: "loose", label: `Unplaced (${looseItems(data.items, world).length})`, show: true },
    { id: "misfits", label: `⚠ Doesn't fit (${misfits.length})`, show: misfits.length > 0 },
  ];
  const pick = (choices: { key: string; name: string }[], anyLabel: string) => (
    <select className="tree-select which" value={which} onChange={(e) => setWhich(e.target.value)}>
      <option value={ANY}>{anyLabel}</option>
      {choices.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
    </select>
  );

  return (
    <>
      {/* Create goes through the item's card (owner, 28 Nov). */}
      <div className="buttons">
        {view === "groups" && !searching ? (
          <button className="primary" onClick={() => nav.open({ name: "new-item", world, kind: groupKindFor(data.items, world), title: "A new group: add its members on its card" })}>+ New group</button>
        ) : (
          <button className="primary" onClick={() => nav.open({ name: "new-item", world })}>+ New item</button>
        )}
      </div>
      <input className="filter" placeholder="Find an item (name, other names, summary, tags)" value={text} onChange={(e) => setText(e.target.value)} />
      {searching ? (
        <ul className="list">{matches.map(row)}</ul>
      ) : (
        <>
          {/* The type first, then which one (owner, 27 Nov). */}
          <nav className="segments small shape-row items-types">
            {types.filter((t) => t.show).map((t) => <button key={t.id} className={view === t.id ? "on" : ""} onClick={() => setView(t.id)}>{t.label}</button>)}
          </nav>
          {view === "all" && (
            <>
              <select className="tree-select which" value={shape} onChange={(e) => setShape(e.target.value as Shape)}>
                <option value="all">Every item, by kind</option>
                <option value="containers">Containers (hold something)</option>
                <option value="base">Base items (hold nothing)</option>
              </select>
              {kinds.length > 1 && (
                <div className="chips kind-row">
                  <span className="sub">Kind:</span>
                  {kinds.map(({ kind: k, depth }) => (
                    <button key={k.key} className={kind === k.key ? "on" : ""} onClick={() => setKind(kind === k.key ? null : k.key)}>{depth > 0 ? "↳ " : ""}{k.icon} {k.name}</button>
                  ))}
                </div>
              )}
              {kind ? <ul className="list">{allItems.map(row)}</ul> : <ByKind data={data} world={world} things={allItems} row={row} />}
            </>
          )}
          {view === "trees" && (
            <>
              <TreePicker data={data} world={world} tree={tree} onChoose={setTree} always onOpen={(key) => nav.open({ name: "link-kind", key })} />
              {warnings.length > 0 && <ul className="plain problems">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
              {tree && <HiddenNote data={data} nav={nav} world={world} tree={tree} />}
              <p className="sub">
                <span className="fold-all">
                  <button className="link" onClick={() => (rememberAll(`${world}|open|${tree}|`, false), setEpoch((n) => n + 1))}>Fold all</button> ·{" "}
                  <button className="link" onClick={() => (rememberAll(`${world}|open|${tree}|`, true), setEpoch((n) => n + 1))}>Open all</button>
                </span>
              </p>
              <ul className="list tree" key={epoch}>
                <li className="tree-root">{worldName}</li>
                {topPlaces(data.items, world, tree)
                  .filter((t) => !isOnlyAGroup(data.items, world, t.key))
                  .map((t) => <Branch key={t.key} data={data} nav={nav} world={world} tree={tree} thing={t} depth={1} save={save} />)}
              </ul>
            </>
          )}
          {view === "groups" && (
            <>
              {groupLinkKinds(data.items, world).length > 1 && pick(groupLinkKinds(data.items, world), "Every group")}
              <Groups data={data} nav={nav} world={world} save={save} only={which || undefined} />
            </>
          )}
          {view === "linkContainers" && (
            <>
              {linkContainerKinds(data.items, world).length > 1 && pick(linkContainerKinds(data.items, world), "Every link container")}
              <LinkContainersList data={data} nav={nav} world={world} only={which || undefined} row={row} />
            </>
          )}
          {view === "connections" && (
            <>
              {networkKinds(data.items, world).length > 1 && pick(networkKinds(data.items, world), "Every network type")}
              <LinksList data={data} nav={nav} world={world} save={save} only={which || undefined} />
            </>
          )}
          {view === "loose" && (
            <>
              <p className="sub">Unplaced: in no tree and no group, neither inside anything nor holding anything.</p>
              <ul className="list">{looseItems(data.items, world).map(row)}</ul>
            </>
          )}
          {view === "misfits" && <MisfitList data={data} nav={nav} misfits={misfits} save={save} />}
          {misfits.length > 0 && view !== "misfits" && (
            <p className="problems-line">⚠ {misfits.length} link{misfits.length === 1 ? " doesn't" : "s don't"} fit what its kind takes · <button className="link" onClick={() => setView("misfits")}>Show</button></p>
          )}
        </>
      )}
      {thingsIn(data.items, world).length === 0 && <p className="hint">No items yet. Add one with + New item above, or double-tap a map or the diagram.</p>}
    </>
  );
}

// Items → Link containers: the items that hold links (all, or of one link container kind), each with
// how many links; tap to open (its card has Made of links and Along it).
function LinkContainersList({ data, nav, world, only, row }: { data: AppData; nav: Nav; world: string; only?: string; row: (t: Thing) => ReactNode }) {
  const holding = linkContainersIn(data.items, world).filter((t) => !only || linksIn(data.items, world).some((l) => l.partOf?.includes(t.key) && containerKindsFor(data.items, world, l.linkKind, t.key).some((k) => k.key === only)));
  if (holding.length === 0) return <p className="sub">No link containers yet. On a link's card, Part of puts it in one (or makes a new one).</p>;
  return <ul className="list">{holding.map(row)}</ul>;
}

// Items → Links (owner, 27 Nov: "still don't see links in items anywhere"): every connection, a folding
// section per link kind in the world's order. Tap a link to open its card; swipe left to remove it.
function LinksList({ data, nav, world, save, only }: { data: AppData; nav: Nav; world: string; save: (items: Item[]) => Promise<void>; only?: string }) {
  const folds = useFoldAll();
  const kinds = linkKindsInOrder(data.items, world).filter((k) => k.hierarchy === "none" && (!only || k.key === only));
  const links = plainLinks(data.items, world);
  if (kinds.length === 0) return <p className="sub">No network types yet: add one under Kinds → Network types.</p>;
  if (links.length === 0) return <p className="sub">No connectors yet. Select two items on a map or the Diagram and Connect, or use Connect to… on an item's card.</p>;
  return (
    <>
      <p className="sub">{folds.controls}</p>
      {kinds.map((k) => {
        const these = links.filter((l) => l.linkKind === k.key).sort((a, b) => linkTitle(data.items, a).localeCompare(linkTitle(data.items, b)));
        if (these.length === 0) return null;
        return (
          <details key={`${k.key}|${folds.epoch}`} className="menu-section" open={folds.openFor(true)}>
            <summary className="sub menu-heading">{k.name} ({these.length})</summary>
            <ul className="list">
              {these.map((l) => (
                <li key={l.key}>
                  <SwipeRow action="Remove" onAction={() => save(removeLink(data.items, l.key))}>
                    <button onClick={() => nav.open({ name: "link", key: l.key })}>
                      <span className="title">{linkTitle(data.items, l)}</span>
                      {(l.fields?.length || l.start || l.end || l.note) && <span className="sub">{[fieldSummary(data.items, l), [l.start, l.end].filter(Boolean).join("–"), l.note].filter(Boolean).join(" · ")}</span>}
                    </button>
                  </SwipeRow>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </>
  );
}

// Links that don't fit what their link kind takes (owner, 26 Nov: kept, but always flagged, strict or
// warn): each with why, its two ends to open, and swipe to remove the link.
export function MisfitList({ data, nav, misfits, save }: { data: AppData; nav: Nav; misfits: Misfit[]; save: (items: Item[]) => Promise<void> }) {
  const nameOf = (key: string) => data.items.find((i) => i.key === key)?.name ?? key;
  if (misfits.length === 0) return <p className="sub">Every link fits what its link kind takes.</p>;
  return (
    <>
      <p className="sub">Made before a rule changed, or under a link kind that only warns. Change the rule (the link kind's page), move the items, or swipe a link away.</p>
      <ul className="list">
        {misfits.map((m) => (
          <li key={m.link.key}>
            <SwipeRow action="Remove link" onAction={() => save(data.items.filter((i) => i.key !== m.link.key))}>
              <div className="misfit-row">
                <span>
                  <button className="link" onClick={() => nav.open({ name: "place", key: m.link.from })}>{nameOf(m.link.from)}</button>{" "}
                  <button className="link sub" onClick={() => nav.open({ name: "link-kind", key: m.link.linkKind })}>{nameOf(m.link.linkKind)}</button>{" "}
                  <button className="link" onClick={() => nav.open({ name: "place", key: m.link.to })}>{nameOf(m.link.to)}</button>
                </span>
                <span className="sub warn">{m.why}</span>
              </div>
            </SwipeRow>
          </li>
        ))}
      </ul>
    </>
  );
}

// How many loose items a tree hides, with the way to show them again (the link kind's page).
export function HiddenNote({ data, nav, world, tree }: { data: AppData; nav: Nav; world: string; tree: string }) {
  // Out of scope (owner, 28 Nov: was "loose"): what this tree would take but isn't in it.
  const out = outOfScope(data.items, world, tree).length;
  if (out === 0) return null;
  return <p className="sub">{out} item{out === 1 ? "" : "s"} out of this tree's scope · the Diagram's <b>Out of scope</b> panel brings them in.</p>;
}

// Containers split (owner, 26 Nov): those holding something in each tree, by tree, then groups.
function Containers({ data, world, row }: { data: AppData; world: string; row: (t: Thing) => ReactNode }) {
  const folds = useFoldAll();
  const sections = [
    ...treeKinds(data.items, world).map((k) => ({ id: k.key, title: `In the tree "${k.name}"`, list: thingsIn(data.items, world).filter((t) => childrenOf(data.items, world, t.key, k.key).length > 0) })),
    { id: "groups", title: "Groups", list: groupsIn(data.items, world) },
    // Link containers hold the links that are part of them (owner, 27 Nov).
    { id: "link-containers", title: "Made of links", list: thingsIn(data.items, world).filter((t) => linksIn(data.items, world).some((l) => !!l.partOf?.includes(t.key))) },
  ].filter((sec) => sec.id !== "link-containers" || sec.list.length > 0);
  return (
    <>
      <p className="sub">Containers hold something: in a tree (one at a time), as a group (many at once), or made of links (the links that are part of it). {folds.controls}</p>
      {sections.map((sec) => (
        <details key={`${sec.id}|${folds.epoch}`} className="fold" open={folds.openFor(true)}>
          <summary>{sec.title} ({sec.list.length})</summary>
          <ul className="list">{[...sec.list].sort((a, b) => a.name.localeCompare(b.name)).map(row)}</ul>
        </details>
      ))}
    </>
  );
}

// Every item, by kind and flavour (the tree picker's "All", owner, 26 Nov).
function ByKind({ data, world, things, row }: { data: AppData; world: string; things: Thing[]; row: (t: Thing) => ReactNode }) {
  const folds = useFoldAll();
  const sections = [
    ...kindTree(data.items, world).map(({ kind, depth }) => ({ id: kind.key, title: `${"↳ ".repeat(depth ? 1 : 0)}${kind.icon ?? ""} ${kind.name}`, depth, list: things.filter((t) => t.kinds.includes(kind.key)) })),
    { id: "none", title: "⚠ No kind: give each one a kind", depth: 0, list: things.filter((t) => t.kinds.length === 0) },
  ].filter((sec) => sec.list.length > 0);
  return (
    <>
      <p className="sub">{folds.controls}</p>
      {sections.map((sec) => (
        <details key={`${sec.id}|${folds.epoch}`} className="fold" open={folds.openFor(true)} style={{ marginLeft: sec.depth * 14 }}>
          <summary>{sec.title} ({sec.list.length})</summary>
          <ul className="list">{[...sec.list].sort((a, b) => a.name.localeCompare(b.name)).map(row)}</ul>
        </details>
      ))}
    </>
  );
}

// A form folded away at the top of a list until wanted (owner, 26 Nov: "the new item set-up
// collapsing at the top"). Remembers being open while the app is open.
function Fold({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useRemembered(`fold|${title}`, false);
  return (
    <details className="fold" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>{title}</summary>
      {children}
    </details>
  );
}

// --- Groups: items in several groups at once (area things, world-structure §4) --------------------

function Groups({ data, nav, world, save, only }: Part & { only?: string }) {
  const [epoch, setEpoch] = useState(0); // bumped by Fold all / Open all
  const kinds = groupLinkKinds(data.items, world);
  if (kinds.length === 0) {
    const add = () => save([...data.items, newGroupLinkKind(data.items, world, `${world}.link-kind.in-area`)]);
    return (
      <div className="hint">
        <p>This world has no link kind for groups yet: an item can sit in many groups at once (a valley, a plague zone, a town split by a border), beside the one container it's in.</p>
        <button className="primary" onClick={add}>Add "in area"</button>
      </div>
    );
  }
  const groups = groupsIn(data.items, world).filter((g) => !only || membersOf(data.items, world, g.key).some((m) => m.linkKind.key === only));
  return (
    <>
      {groups.length === 0 && <p className="hint">No groups yet. A group is an item others are "{kinds[0].name}": make one with + New group above.</p>}
      {groups.length > 0 && (
        <p className="sub">
          <span className="fold-all">
            <button className="link" onClick={() => (rememberAll(`${world}|gopen|`, false), setEpoch((n) => n + 1))}>Fold all</button> ·{" "}
            <button className="link" onClick={() => (rememberAll(`${world}|gopen|`, true), setEpoch((n) => n + 1))}>Open all</button>
          </span>
        </p>
      )}
      <ul className="list tree" key={epoch}>
        {groups.map((g) => <GroupBranch key={g.key} data={data} nav={nav} world={world} group={g} />)}
      </ul>
    </>
  );
}

function GroupBranch({ data, nav, world, group }: { data: AppData; nav: Nav; world: string; group: Thing }) {
  const [open, setOpen] = useRemembered(`${world}|gopen|${group.key}`, recalled(`${world}|gopen|${group.key}`, `${world}|gopen|`, false));
  const members = effectiveMembers(data.items, world, group.key); // brought-in members too (owner, 26 Nov)
  return (
    <>
      <li className="branch">
        <button className="twisty" aria-label={open ? "Fold" : "Unfold"} onClick={() => setOpen(!open)}>{open ? "▾" : "▸"}</button>
        <button onClick={() => nav.open({ name: "place", key: group.key })}>
          <span className="title">{iconOf(data.items, group)} {group.name}</span>
          <span className="sub">{[`${members.length} in it`, group.summary].filter(Boolean).join(" · ")}</span>
        </button>
      </li>
      {open &&
        members.map((m) => (
          <li key={m.thing.key} className="branch" style={{ paddingLeft: 18 }}>
            <span className="twisty" />
            <PlaceRow data={data} thing={m.thing} withPath={!m.via} via={m.via?.name} onOpen={() => nav.open({ name: "place", key: m.thing.key })} />
          </li>
        ))}
    </>
  );
}

// A new group: its name, then the items in it, ticked from a list.
function NewGroup({ data, world, save, onMade }: { data: AppData; world: string; save: (items: Item[]) => Promise<void>; onMade: (key: string) => void }) {
  const [name, setName] = useState("");
  const [find, setFind] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [scopes, setScopes] = useState(new Map<string, Brings>()); // what each container or group brings
  const linkKind = groupLinkKinds(data.items, world)[0];
  const kinds = thingKindsIn(data.items, world);
  const places = thingsIn(data.items, world).filter((t) => matchesText(t, find)).sort((a, b) => a.name.localeCompare(b.name));
  const make = async () => {
    if (!name.trim()) return;
    const key = newKey(data.items, world, "thing", name);
    const kind = groupKindFor(data.items, world, linkKind.key); // one the group's link kind takes (owner, 26 Nov)
    let items: Item[] = [...data.items, { key, kind: "thing", world, name: name.trim(), kinds: kind ? [kind] : kinds[0] ? [kinds[0].key] : [], fields: [] }]; // every item has a kind
    for (const member of picked) items = addToGroup(items, world, member, linkKind.key, key, scopes.get(member)).items;
    await save(items);
    setName("");
    setPicked([]);
    onMade(key);
  };
  const toggle = (key: string) => setPicked(picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key]);
  return (
    <div className="form">
      <h2>New group</h2>
      <input className="filter" placeholder="Name (e.g. Aver valley)" value={name} onChange={(e) => setName(e.target.value)} />
      <input className="filter" placeholder="Find items to put in it" value={find} onChange={(e) => setFind(e.target.value)} />
      <div className="pick-list">
        {places.map((t) => (
          <label key={t.key} className="choice">
            <input type="checkbox" checked={picked.includes(t.key)} onChange={() => toggle(t.key)} /> {t.name}
            <span className="sub"> {pathOf(data.items, world, t.key).slice(0, -1).map((p) => p.name).join(" › ")}</span>
          </label>
        ))}
      </div>
      <ScopePicks data={data} world={world} keys={picked} scopes={scopes} onChange={setScopes} />
      <div className="buttons">
        <button className="primary" disabled={!name.trim()} onClick={make}>Add group{picked.length ? ` of ${picked.length}` : ""}</button>
      </div>
    </div>
  );
}

function matchesText(thing: Thing, text: string): boolean {
  const q = text.trim().toLowerCase();
  if (!q) return true;
  const words = [thing.name, thing.summary ?? "", ...(thing.otherNames ?? []).map((n) => n.name), ...(thing.tags ?? [])];
  return words.some((w) => w.toLowerCase().includes(q));
}

// An item and, unfolded, what it holds in this tree. The first level starts open.
function Branch({ data, nav, world, tree, thing, depth, save }: { data: AppData; nav: Nav; world: string; tree: string | undefined; thing: Thing; depth: number; save: (items: Item[]) => Promise<void> }) {
  const children = childrenOf(data.items, world, thing.key, tree);
  const [open, setOpen] = useRemembered(`${world}|open|${tree}|${thing.key}`, recalled(`${world}|open|${tree}|${thing.key}`, `${world}|open|${tree}|`, depth < 2));
  return (
    <>
      <li className="branch" style={{ paddingLeft: depth * 16 }}>
        {children.length > 0 ? (
          <button className="twisty" aria-label={open ? "Fold" : "Unfold"} onClick={() => setOpen(!open)}>{open ? "▾" : "▸"}</button>
        ) : (
          <span className="twisty" />
        )}
        {/* Loose at the top of a tree (nothing above, nothing inside): swipe hides it from this tree. */}
        {depth === 1 && children.length === 0 && tree ? (
          <SwipeRow action="Out of scope" onAction={() => save(removeFromScope(data.items, world, thing.key, tree))}>
            <PlaceRow data={data} thing={thing} count={0} tree={tree} onOpen={() => nav.open({ name: "place", key: thing.key })} />
          </SwipeRow>
        ) : (
          <SwipeRow action="Remove" onAction={() => removeItem(data, save, thing)}>
            <PlaceRow data={data} thing={thing} count={children.length} tree={tree} onOpen={() => nav.open({ name: "place", key: thing.key })} />
          </SwipeRow>
        )}
      </li>
      {open && children.map((c) => <Branch key={c.key} data={data} nav={nav} world={world} tree={tree} thing={c} depth={depth + 1} save={save} />)}
    </>
  );
}

function PlaceRow({ data, thing, withPath, count, onOpen, tree, via }: { data: AppData; thing: Thing; withPath?: boolean; count?: number; onOpen: () => void; tree?: string; via?: string }) {
  const all = thingKindsIn(data.items, thing.world);
  const kinds = all.length > 1 ? all.filter((k) => thing.kinds.includes(k.key)).map((k) => k.name) : []; // one kind says nothing
  const path = withPath ? pathOf(data.items, thing.world, thing.key).slice(0, -1).map((t) => t.name).join(" › ") : "";
  const sub = [via ? `via ${via}` : "", kinds.join(", "), path, count ? `${count} inside` : "", thing.summary ?? ""].filter(Boolean).join(" · ");
  const flagged = itemsWithMisfits(data.items, thing.world, tree).has(thing.key); // in a link that doesn't fit (this tree's, in a tree)
  return (
    <button onClick={onOpen}>
      <span className="title">{flagged && <span className="warn" title="In a link that doesn't fit">⚠ </span>}{iconOf(data.items, thing)} {thing.name}</span>
      {sub && <span className="sub">{sub}</span>}
    </button>
  );
}

// Name, kind and where it is (in the main tree); everything else on its page.
export function NewPlace({ data, world, save, onMade, inside, insideTree, autoFocus, noPlacePicker }: { data: AppData; world: string; save: (items: Item[]) => Promise<void>; onMade: (key: string) => void; inside?: string; insideTree?: string; autoFocus?: boolean; noPlacePicker?: boolean }) {
  const kinds = thingKindsIn(data.items, world);
  const [name, setName] = useState("");
  // With one kind (the starter's generic Place), every new item has it; with several, the kind most
  // of its new siblings have.
  // Every item has a kind (owner, 28 Nov): the usual one inside its container, else the first.
  const [kind, setKind] = useState((inside ? usualKindInside(data.items, world, inside) : "") || kinds[0]?.key || "");
  const [parent, setParentKey] = useState(inside ?? "");
  const tree = firstTree(data.items, world) ?? "";
  const places = thingsIn(data.items, world).filter((t) => !refusal(data.items, world, tree, "to", t.key)).sort((a, b) => a.name.localeCompare(b.name));
  const make = async () => {
    if (!name.trim() || !kind) return;
    const key = newKey(data.items, world, "thing", name);
    const thing: Thing = { key, kind: "thing", world, name: name.trim(), kinds: [kind], fields: [] };
    let items: Item[] = [...data.items, thing];
    if (parent) items = setParent(items, world, key, parent, inside ? insideTree : undefined).items; // "inside" a container in its tree
    await save(items);
    setName("");
    onMade(key);
  };
  return (
    <div className="form">
      <h2>{inside ? "Add an item inside" : "New item"}</h2>
      {kinds.length === 0 && <p className="sub warn">Every item has a kind: add a kind of item first (Kinds → Items).</p>}
      <input className="filter" placeholder="Name" autoFocus={autoFocus} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && make()} />
      <div className="row-fields">
        {kinds.length > 1 && (
        <label className="stack">
          <span className="sub">Kind</span>
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {kinds.map((k) => <option key={k.key} value={k.key}>{k.icon} {k.name}</option>)}
          </select>
        </label>
        )}
        {!inside && !noPlacePicker && (
          <label className="stack">
            <span className="sub">In</span>
            <select value={parent} onChange={(e) => setParentKey(e.target.value)}>
              <option value="">(straight in the world)</option>
              {places.map((p) => <option key={p.key} value={p.key}>{pathOf(data.items, world, p.key).map((t) => t.name).join(" › ")}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="buttons">
        <button className="primary" disabled={!name.trim() || !kind} onClick={make}>Add</button>
      </div>
    </div>
  );
}

// The kind most of an item's contents have, so a new one starts the same (blank if none).
export function usualKindInside(items: Item[], world: string, parent: string): string {
  const count = new Map<string, number>();
  for (const c of childrenOf(items, world, parent)) for (const k of c.kinds) count.set(k, (count.get(k) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

// Removes an item after asking (swipe or cross on any list of items). What it held moves up to sit
// straight in the world; its links and pins go.
async function removeItem(data: AppData, save: (items: Item[]) => Promise<void>, thing: Thing) {
  const held = childrenOf(data.items, thing.world, thing.key).length;
  if (!confirm(`Remove ${thing.name}?${held ? ` The ${held} item${held === 1 ? "" : "s"} inside it move up to sit straight in the world.` : ""}`)) return;
  await save(removeThing(data.items, thing.key));
}

// Up and down arrows for a list in the owner's order.
function OrderArrows({ onMove }: { onMove: (by: number) => void }) {
  return (
    <span className="order-arrows">
      <button className="link" aria-label="Up" onClick={() => onMove(-1)}>↑</button>
      <button className="link" aria-label="Down" onClick={() => onMove(1)}>↓</button>
    </span>
  );
}

// --- Maps ----------------------------------------------------------------------------------------

function Maps({ data, nav, world, save }: Part) {
  const [name, setName] = useState("");
  const maps = mapsIn(data.items, world);
  const make = async () => {
    const map = newMap(data.items, world, name || `Map ${maps.length + 1}`);
    await save([...data.items, map]);
    setName("");
    nav.open({ name: "map", key: map.key });
  };
  return (
    <>
      {maps.length === 0 && <p className="hint">No maps yet. A map here is a blank sheet you pin items on; a picture behind it comes with images.</p>}
      <ul className="list">
        {maps.map((m) => (
          <li key={m.key}>
            <SwipeRow action="Remove" onAction={async () => confirm(`Remove the map ${m.name}? Its items stay in the world.`) && (await save(data.items.filter((i) => i.key !== m.key)))}>
              <button onClick={() => nav.open({ name: "map", key: m.key })}>
                <span className="title">🗺️ {m.name}</span>
                <span className="sub">{m.pins.length} pinned</span>
              </button>
            </SwipeRow>
          </li>
        ))}
      </ul>
      <div className="form">
        <h2>New map</h2>
        <input className="filter" placeholder="Name (e.g. Campaign map)" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="buttons"><button className="primary" onClick={make}>Add</button></div>
      </div>
    </>
  );
}

// --- Kinds: kinds of item, kinds of link, and the main tree --------------------------------------

// World → Kinds: the world's settings (owner, 27–28 Nov). Three folding sections, each kind opening its
// card; Add goes straight to a new card, saved once it has a name:
//   - Items: kinds of item, with flavours (each kind's flavours fold under it) and fields;
//   - Network types: what a connector is (joins two items); one way or both;
//   - Containers: trees, groups and link containers, each with its own Add; always one way.
function Kinds({ data, nav, world, save }: Part) {
  const folds = useFoldAll();
  const linkKinds = inOrder(data.items, world, linkKindsIn(data.items, world)); // the owner's display order
  const of = (h: LinkKind["hierarchy"]) => linkKinds.filter((k) => k.hierarchy === h);
  const removeKind = async (key: string, name: string) => {
    const only = thingsIn(data.items, world).filter((t) => t.kinds.length === 1 && t.kinds[0] === key).length;
    if (only) return alert(`${only} item${only === 1 ? " has" : "s have"} no other kind than ${name}: every item needs a kind, so give ${only === 1 ? "it" : "them"} another first.`);
    const count = thingsIn(data.items, world).filter((t) => t.kinds.includes(key)).length;
    if (!confirm(`Remove the kind ${name}?${count ? ` ${count} item${count === 1 ? "" : "s"} lose it; their fields stay as their own.` : ""}`)) return;
    await save(removeThingKind(data.items, key));
  };
  const removeLink = async (key: string, name: string) => {
    const count = linksIn(data.items, world).filter((l) => l.linkKind === key).length;
    if (!confirm(`Remove ${name}?${count ? ` Its ${count} connector${count === 1 ? "" : "s"} go too.` : ""}`)) return;
    await save(removeLinkKind(data.items, world, key));
  };
  const add = (what: NewKindWhat) => nav.open({ name: "new-kind", world, what });
  const section = (id: string, title: string, children: ReactNode) => (
    <details key={`${id}|${folds.epoch}`} className="fold kinds-section" open={folds.openFor(true)}>
      <summary>{title}</summary>
      {children}
    </details>
  );

  return (
    <>
      <p className="sub">The world's settings: its kinds are its own, change them freely. Swipe one left to remove it; ↑ ↓ set the order. {folds.controls}</p>
      {section("items", "Items", (
        <>
          <p className="sub">Kinds of item, each with its fields; a kind can be a flavour of another (set on its card), folding under it here.</p>
          <ItemKindRows data={data} nav={nav} world={world} save={save} parent={undefined} depth={0} onRemove={removeKind} />
          <div className="buttons"><button onClick={() => add("item")}>+ New kind of item</button></div>
        </>
      ))}
      {section("networks", "Network types", (
        <>
          <p className="sub">What a connector is: it joins two items (a road, an alliance, a feud), one way or both. Drawn as lines on maps and the Diagram, with fields; each type can be shown as a network on the Diagram.</p>
          <LinkKindList data={data} nav={nav} world={world} save={save} kinds={of("none")} onRemove={removeLink} />
          <div className="buttons"><button onClick={() => add("none")}>+ New network type</button></div>
        </>
      ))}
      {section("containers", "Containers", (
        <>
          <p className="sub">Hold things, always one way: a tree (one container at a time), a group (many at once), or a link container (an item that holds connectors: a road of its stretches, a border).</p>
          <div className="sub field-group">Trees · shown in this order: the first is used wherever no tree is chosen</div>
          <LinkKindList data={data} nav={nav} world={world} save={save} kinds={of("one parent")} onRemove={removeLink} />
          <div className="buttons"><button onClick={() => add("one parent")}>+ New tree</button></div>
          <div className="sub field-group">Groups</div>
          <LinkKindList data={data} nav={nav} world={world} save={save} kinds={of("several parents")} onRemove={removeLink} />
          <div className="buttons"><button onClick={() => add("several parents")}>+ New group</button></div>
          <div className="sub field-group">Link containers</div>
          <LinkKindList data={data} nav={nav} world={world} save={save} kinds={of("links")} onRemove={removeLink} />
          <div className="buttons"><button onClick={() => add("links")}>+ New link container</button></div>
        </>
      ))}
    </>
  );
}

// Kinds of item in their flavour tree: a kind with flavours has a twisty to fold them (owner, 28 Nov:
// "the flavours … need to be collapsible").
function ItemKindRows({ data, nav, world, save, parent, depth, onRemove }: Part & { parent: string | undefined; depth: number; onRemove: (key: string, name: string) => void }) {
  const all = thingKindsIn(data.items, world);
  const keys = new Set(all.map((k) => k.key));
  const here = inOrder(data.items, world, all.filter((k) => (parent ? k.flavourOf === parent : !k.flavourOf || !keys.has(k.flavourOf))));
  if (here.length === 0) return null;
  return (
    <ul className="list kind-rows">
      {here.map((k) => <ItemKindRow key={k.key} data={data} nav={nav} world={world} save={save} kind={k} siblings={here} depth={depth} onRemove={onRemove} />)}
    </ul>
  );
}

function ItemKindRow({ data, nav, world, save, kind: k, siblings, depth, onRemove }: Part & { kind: ThingKind; siblings: ThingKind[]; depth: number; onRemove: (key: string, name: string) => void }) {
  const [open, setOpen] = useRemembered(`${world}|kind-open|${k.key}`, true);
  const flavours = thingKindsIn(data.items, world).filter((f) => f.flavourOf === k.key);
  return (
    <li>
      <div className="ordered-row" style={{ paddingLeft: depth * 18 }}>
        {flavours.length > 0 ? <button className="twisty" aria-label={open ? "Fold" : "Unfold"} onClick={() => setOpen(!open)}>{open ? "▾" : "▸"}</button> : <span className="twisty-space" />}
        <SwipeRow action="Remove" onAction={() => onRemove(k.key, k.name)}>
          <button onClick={() => nav.open({ name: "thing-kind", key: k.key })}>
            <span className="title"><span className="kind-lead">{k.icon ?? "•"}</span>{depth > 0 ? "↳ " : ""}{k.name}</span>
            <span className="sub">{[flavours.length ? `${flavours.length} flavour${flavours.length === 1 ? "" : "s"}` : "", k.about, k.fields.map((f) => f.name).join(", ")].filter(Boolean).join(" · ") || (depth > 0 ? "its parent's fields" : "no fields yet")}</span>
          </button>
        </SwipeRow>
        <OrderArrows onMove={(by) => save(moveInOrder(data.items, world, siblings, k.key, by))} />
      </div>
      {open && <ItemKindRows data={data} nav={nav} world={world} save={save} parent={k.key} depth={depth + 1} onRemove={onRemove} />}
    </li>
  );
}

// A new kind: its card straight away, held until it has a name (owner, 28 Nov).
export type NewKindWhat = "item" | LinkKind["hierarchy"];

export function NewKindScreen({ data, nav, world, what, token, draft: given }: { data: AppData; nav: Nav; world: string; what: NewKindWhat; token?: string; draft?: Partial<LinkKind> }) {
  if (what === "item") return <ThingKindScreen data={data} nav={nav} token={token} draft={{ key: "", kind: "thing-kind", world, name: "", fields: [] }} />;
  // A draft can come pre-filled (owner, 28 Nov: "pre populate the types"): a network type's ends from
  // the two items it will connect.
  const draft: LinkKind = { key: "", kind: "link-kind", world, name: "", direction: "one-way", hierarchy: what, ...(what === "links" ? { reverseName: "part of", endsDiffer: true } : {}), ...(what === "one parent" ? { inScope: [] } : {}), ...(given ?? {}) };
  return <LinkKindScreen data={data} nav={nav} draft={draft} token={token} />;
}

// A new item (owner, 28 Nov: create goes through the edit card): its name and kind first (every item
// has a kind), nothing saved until it has a name; then its own card, open for editing. What was
// waiting on it (pinned on a map, put inside a box …) runs as it's saved.
// `only`: the kinds the view it's made in takes (owner, 29 Nov), when it doesn't allow any.
export function NewItemScreen({ data, nav, world, kind: preset, token, title, only }: { data: AppData; nav: Nav; world: string; kind?: string; token?: string; title?: string; only?: string[] }) {
  const kinds = thingKindsIn(data.items, world).filter((k) => !only || only.includes(k.key));
  const [name, setName] = useState("");
  const [kind, setKind] = useState(preset && kinds.some((k) => k.key === preset) ? preset : kinds[0]?.key ?? "");
  const create = async () => {
    if (!name.trim() || !kind) return;
    const key = newKey(data.items, world, "thing", name);
    const thing: Thing = { key, kind: "thing", world, name: name.trim(), kinds: [kind], fields: [] };
    await data.setItems(settle(token, [...data.items, thing], key));
    nav.back();
    nav.open({ name: "place", key, edit: true });
  };
  return (
    <article className="card place">
      <p className="sub">{title ?? "A new item"}: nothing is saved until it has a name.</p>
      <div className="place-head">
        <span className="place-icon">{kinds.find((k) => k.key === kind)?.icon ?? "•"}</span>
        <div className="place-title">
          <input className="name-box" autoFocus placeholder="Its name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} />
        </div>
      </div>
      {kinds.length === 0 ? (
        <p className="sub warn">{only ? "This view takes no kind of item yet: set what it takes on its card (⚙), or let it take any kind for new items." : "Every item has a kind: add a kind of item first (Kinds → Items)."}</p>
      ) : (
        <>
          <div className="chips">
            {kinds.map((k) => <button key={k.key} className={kind === k.key ? "on" : ""} onClick={() => setKind(k.key)}>{k.icon} {k.name}</button>)}
          </div>
          {only && <p className="sub">Only the kinds this view takes (its card's setting).</p>}
        </>
      )}
      <div className="buttons">
        <button className="primary" disabled={!name.trim() || !kind} onClick={create}>Create and open its card</button>
        <button onClick={() => nav.back()}>Cancel</button>
      </div>
    </article>
  );
}

// One section's link kinds: tap to open, swipe to remove, ↑ ↓ to order within the section.
function LinkKindList({ data, nav, world, save, kinds, onRemove }: Part & { kinds: LinkKind[]; onRemove: (key: string, name: string) => void }) {
  if (kinds.length === 0) return <p className="sub">None yet.</p>;
  // The same row as a kind of item's (owner, 29 Nov: "inconsistent and messy"): a mark (its line, in
  // its colour), the name, then one line of detail.
  return (
    <ul className="list kind-rows">
      {kinds.map((k) => (
        <li key={k.key} className="ordered-row">
          <span className="twisty-space" />
          <SwipeRow action="Remove" onAction={() => onRemove(k.key, k.name)}>
            <button onClick={() => nav.open({ name: "link-kind", key: k.key })}>
              <span className="title"><span className="kind-lead"><span className={`kind-line ${linkKindStyle(data.items, world, k).line}`} style={{ color: k.hierarchy === "none" ? linkKindStyle(data.items, world, k).colour : k.colour ?? "var(--muted)" }} /></span>{k.name}{k.reverseName ? ` / ${k.reverseName}` : ""}</span>
              <span className="sub">{[k.hierarchy === "none" ? k.direction : "", k.strictness === "warn" ? "warn only" : "", k.about].filter(Boolean).join(" · ") || "no description yet"}</span>
            </button>
          </SwipeRow>
          <OrderArrows onMove={(by) => save(moveInOrder(data.items, world, kinds, k.key, by))} />
        </li>
      ))}
    </ul>
  );
}
