// The item card's sections about what it holds, what it's in, and what it's connected to (owner, 30 Nov):
//   - Container: what it is as a container (None, Tree, Group, Link container: one only), then its kind
//     (a tree container can hold in several trees), then what it holds, with search-and-tick to add.
//     Choosing a type or kind that the things it holds don't fit asks first, then takes them out. A
//     kind can be made new from here (its Kinds card), and is set once named.
//   - Where it sits: the trees it's in (where, Move, Take out) and Add to a tree (one tree, then where);
//     the groups it's in (what it brings, Leave) and Add to a group.
//   - Networks: its connectors by network type; Add to network (one type, then tick the items to
//     connect it to, several at once).
// Only the controls for what's chosen show. Long lists are searched, not scrolled (big worlds).
// Design: design/world-structure.md §3–4. Core: src/world/containers.ts, places.ts, groups.ts, links.ts.
import { crossedAs, sizeOf } from "../../../world/crossings";
import { useState, type ReactNode } from "react";
import type { Item, Link, Thing } from "../../../items/items";
import { linkKindsIn, linksIn, thingsIn } from "../../../world/world";
import { Locked } from "./card-edit";
import { childrenOf, isInScope, pathOf, removeFromScope, setParent } from "../../../world/places";
import { containerOf, CONTAINER_WORDS, heldUnder, setContainer, type ContainerType } from "../../../world/containers";
import { addToGroup, regroup, broughtByGroupIn, broughtNow, broughtOptions, collapseNestedGroup, effectiveMembers, excludeFromGroup, groupKindsFor, groupsIn, groupsWithMember, membersOf, removeFromGroup, setBrings, type Brings, type Membership } from "../../../world/groups";
import { groupSelected, moveSelectedInto } from "../../../world/bulk";
import { addLinksTo, alongLinks, canBePartOf, fieldSummary, joinPairs, linkStoodFor, linkTitle, linksFrom, offersFor, partOfMisfit, plainLinks, removeLink, removePartOf } from "../../../world/links";
import { cloneLinkKind, directionOf, iconOf, linkKindsOf, refusal, takesText } from "../../../world/kinds";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { SwipeRow } from "../../swipe";
import { CardFold } from "./card-fold";
import { BringsPopup, needsBringsChoice } from "./brings-popup";
import { SplitPopup } from "./split-popup";
import { GroupLookFields, type StoredLook } from "./group-look";
import { whenMade } from "./pending";
import { useRemembered } from "./remembered";
import { AlongIt, hasSitters, PositionLines, SitOnForm } from "./position-parts";
import { fieldsAlong } from "../../../world/positions";
import { itemName } from "../../../world/lookups";

type Save = (items: Item[]) => Promise<void>;
type Part = { data: AppData; nav: Nav; thing: Thing; editing: boolean; save: Save };
type Display = "links" | "thumbs";
type Choice = { key: string; name: string; note?: string };

const SORT_OF = { tree: "one parent", group: "several parents", links: "links" } as const;
const NEW = "(new)";

// --- Pickers: a search box over a list (owner, 30 Nov: "big worlds will be a problem") -------------

const SHOWN = 40; // at most this many rows; type to narrow the rest

// One thing from a list: the list, searched once it's long.
function PickOne({ choices, onPick, empty }: { choices: Choice[]; onPick: (key: string) => void; empty: string }) {
  const [text, setText] = useState("");
  const q = text.trim().toLowerCase();
  const shown = choices.filter((c) => !q || c.name.toLowerCase().includes(q));
  return (
    <div className="pick">
      {choices.length > 12 && <input className="filter" placeholder="Type to narrow the list" value={text} onChange={(e) => setText(e.target.value)} />}
      <select className="tree-select" value="" onChange={(e) => e.target.value && onPick(e.target.value)}>
        <option value="">{empty}</option>
        {shown.map((c) => <option key={c.key} value={c.key}>{c.name}{c.note ? ` (${c.note})` : ""}</option>)}
      </select>
    </div>
  );
}

// Several from a list: search, tick, then one button.
function PickMany({ choices, action, onDone, onCancel }: { choices: Choice[]; action: string; onDone: (keys: string[]) => void; onCancel: () => void }) {
  const [text, setText] = useState("");
  const [ticked, setTicked] = useState<string[]>([]);
  const q = text.trim().toLowerCase();
  const matches = choices.filter((c) => !q || c.name.toLowerCase().includes(q));
  const toggle = (key: string) => setTicked(ticked.includes(key) ? ticked.filter((k) => k !== key) : [...ticked, key]);
  return (
    <div className="pick pick-many">
      <input className="filter" placeholder="Search" value={text} onChange={(e) => setText(e.target.value)} />
      {choices.length === 0 && <p className="sub">Nothing to add: nothing else fits.</p>}
      <ul className="plain">
        {matches.slice(0, SHOWN).map((c) => (
          <li key={c.key}>
            <label className="choice"><input type="checkbox" checked={ticked.includes(c.key)} onChange={() => toggle(c.key)} /> {c.name}{c.note && <span className="sub"> · {c.note}</span>}</label>
          </li>
        ))}
      </ul>
      {matches.length > SHOWN && <p className="sub">{matches.length - SHOWN} more: type to narrow.</p>}
      <div className="buttons">
        <button className="primary" disabled={ticked.length === 0} onClick={() => onDone(ticked)}>{action}{ticked.length ? ` ${ticked.length}` : ""}</button>
        <button onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

// The items in a list: a tappable chain (links) or rows (thumbnails), each optionally with a note and a
// swipe action.
function ItemsShown({ data, nav, things, display, note, action }: { data: AppData; nav: Nav; things: Thing[]; display: Display; note?: (t: Thing) => string; action?: { label: string; run: (t: Thing) => void } }) {
  if (things.length === 0) return null;
  if (display === "links") {
    return (
      <p className="link-list">
        {things.map((t, n) => (
          <span key={t.key}>
            {n > 0 && ", "}
            <button className="link" onClick={() => nav.open({ name: "place", key: t.key })}>{t.name}</button>
            {note?.(t) && <span className="sub"> ({note(t)})</span>}
          </span>
        ))}
      </p>
    );
  }
  return (
    <ul className="list">
      {things.map((t) => {
        const row = (
          <button onClick={() => nav.open({ name: "place", key: t.key })}>
            <span className="title">{iconOf(data.items, t)} {t.name}</span>
            {(note?.(t) || t.summary) && <span className="sub">{[note?.(t), t.summary].filter(Boolean).join(" · ")}</span>}
          </button>
        );
        return <li key={t.key}>{action ? <SwipeRow action={action.label} onAction={() => action.run(t)}>{row}</SwipeRow> : row}</li>;
      })}
    </ul>
  );
}

export function Breadcrumb({ nav, path, label }: { nav: Nav; path: Thing[]; label?: string }) {
  if (path.length === 0) return null;
  return (
    <div className="breadcrumb">
      {label ? `${label}: ` : "in "}
      {path.map((t, n) => (
        <span key={t.key}>
          {n > 0 && " › "}
          <button className="link" onClick={() => nav.open({ name: "place", key: t.key })}>{t.name}</button>
        </span>
      ))}
    </div>
  );
}

// "Links" or "Thumbnails" for the lists of items on the card (one setting for every card).
function useDisplay(): [Display, ReactNode] {
  const [display, setDisplay] = useRemembered<Display>("item-display", "thumbs");
  return [
    display,
    <nav key="display" className="segments small display-switch">
      <button className={display === "links" ? "on" : ""} onClick={() => setDisplay("links")}>Links</button>
      <button className={display === "thumbs" ? "on" : ""} onClick={() => setDisplay("thumbs")}>Thumbnails</button>
    </nav>,
  ];
}

// --- Container ------------------------------------------------------------------------------------

// A new group starts as the world's group kind, when there's only one.
export function firstGroupKind(items: Item[], world: string): string[] {
  const kinds = linkKindsOf(items, world, "several parents");
  return kinds.length === 1 ? [kinds[0].key] : [];
}

// On a new item's card, before it's named: its type and kind, kept with it until it's saved. A new kind
// needs the item named first (its card then has + New … kind).
export function DraftContainer({ data, thing, change }: { data: AppData; thing: Thing; change: (patch: Partial<Thing>) => void }) {
  const world = thing.world;
  const now = thing.container ?? { type: "none" as const, kinds: [] };
  const kinds = now.type === "none" ? [] : linkKindsOf(data.items, world, SORT_OF[now.type]).filter((k) => !refusal(data.items, world, k.key, "to", thing.key));
  const set = (type: ContainerType, chosen: string[]) => change({ container: type === "none" ? undefined : { type, kinds: chosen } });
  return (
    <CardFold card="item" id="container" title="Container">
      <div className="field">
        <span className="label">Type</span>
        <select value={now.type} onChange={(e) => set(e.target.value as ContainerType, [])}>
          {(["none", "tree", "group", "links"] as const).map((t) => <option key={t} value={t}>{CONTAINER_WORDS[t]}</option>)}
        </select>
      </div>
      {now.type !== "none" && (
        <div className="field">
          <span className="label">{now.type === "tree" ? "Tree" : "Kind"}</span>
          <select value={now.kinds[0] ?? ""} onChange={(e) => set(now.type, e.target.value ? [e.target.value] : [])}>
            <option value="">Choose…</option>
            {kinds.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
          </select>
        </div>
      )}
      {now.type !== "none" && <p className="sub">{kinds.length === 0 ? "No kind of this sort yet: name it, then + New … kind under Container." : "Name it to save it; then add what it holds here."}</p>}
    </CardFold>
  );
}

export function ContainerSection({ data, nav, thing, editing, save }: Part) {
  const [display, displaySwitch] = useDisplay();
  const world = thing.world;
  const now = containerOf(data.items, world, thing.key);
  const held = heldUnder(data.items, world, thing.key);
  const count = held.reduce((n, h) => n + h.links.length, 0);
  if (!editing && now.type === "none") return null;
  const word = (type: ContainerType) => CONTAINER_WORDS[type].toLowerCase();
  // The kinds of that sort that would take it as the container.
  const kindsFor = (type: Exclude<ContainerType, "none">) => linkKindsOf(data.items, world, SORT_OF[type]).filter((k) => !refusal(data.items, world, k.key, "to", thing.key));
  const kindName = (key: string) => linkKindsOf(data.items, world).find((k) => k.key === key)?.name ?? key;
  // What a change would take out: everything held but what's kept.
  const outBy = (keep: string[]) => held.filter((h) => !keep.includes(h.kind)).reduce((n, h) => n + h.links.length, 0);
  const asked = (n: number, change: string) => n === 0 || confirm(`${thing.name} holds ${n} as ${now.type === "group" ? "a group" : `a ${word(now.type)} container`}. Take ${n === 1 ? "it" : "them"} out and ${change}?`);
  const newKind = (type: Exclude<ContainerType, "none">) =>
    nav.open({ name: "new-kind", world, what: SORT_OF[type], token: whenMade((items, key) => setContainer(items, world, thing.key, { type, kinds: type === "tree" ? [...now.kinds, key] : [key] })) });

  const setType = async (type: ContainerType) => {
    if (type === now.type) return;
    if (!asked(count, type === "none" ? "make it a plain item" : `make it a ${word(type)} container`)) return;
    const only = type === "none" ? [] : kindsFor(type);
    await save(setContainer(data.items, world, thing.key, { type, kinds: only.length === 1 ? [only[0].key] : [] }));
  };
  const setKind = async (key: string) => {
    if (now.type === "none" || !key) return;
    if (key === NEW) return newKind(now.type);
    if (!asked(outBy([key]), `hold by "${kindName(key)}" instead`)) return;
    await save(setContainer(data.items, world, thing.key, { type: now.type, kinds: [key] }));
  };
  const addTree = async (key: string) => (key === NEW ? newKind("tree") : save(setContainer(data.items, world, thing.key, { type: "tree", kinds: [...now.kinds, key] })));
  const dropTree = async (key: string) => {
    if (!asked(outBy(now.kinds.filter((k) => k !== key)), `stop it holding in "${kindName(key)}"`)) return;
    await save(setContainer(data.items, world, thing.key, { type: "tree", kinds: now.kinds.filter((k) => k !== key) }));
  };
  const title = now.type === "none" ? "Container" : `Container · ${CONTAINER_WORDS[now.type]}${count ? ` · holds ${count}` : ""}`;

  return (
    <CardFold card="item" id="container" title={title}>
      {editing && (
        <div className="field">
          <span className="label">Type</span>
          <select value={now.type} onChange={(e) => setType(e.target.value as ContainerType)}>
            {(["none", "tree", "group", "links"] as const).map((t) => <option key={t} value={t}>{CONTAINER_WORDS[t]}</option>)}
          </select>
        </div>
      )}
      {now.type === "none" && <p className="sub">A plain item: it holds nothing. Choose a type to make it a container.</p>}
      {now.type === "tree" && (
        <>
          {/* Links / Thumbnails next to the lists it changes (owner, 1 Dec). */}
          {count > 0 && displaySwitch}
          {now.kinds.map((k) => <TreeHolds key={k} data={data} nav={nav} thing={thing} editing={editing} save={save} display={display} tree={k} onDrop={() => dropTree(k)} />)}
          {editing && now.kinds.length === 0 && <p className="sub">Choose a tree it holds in.</p>}
          {editing && (
            <PickOne
              choices={[...kindsFor("tree").filter((k) => !now.kinds.includes(k.key)).map((k) => ({ key: k.key, name: k.name })), { key: NEW, name: "+ New tree kind…" }]}
              onPick={addTree}
              empty={now.kinds.length ? "Hold in another tree…" : "Which tree…"}
            />
          )}
        </>
      )}

      {(now.type === "group" || now.type === "links") && (
        <>
          {editing && (
            <div className="field">
              <span className="label">Kind</span>
              <select value={now.kinds[0] ?? ""} onChange={(e) => setKind(e.target.value)}>
                <option value="">Choose…</option>
                {kindsFor(now.type).map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
                <option value={NEW}>+ New {now.type === "group" ? "group" : "link container"} kind…</option>
              </select>
            </div>
          )}
          {/* Its kind, which opens the kind's card, and what it takes (owner, 1 Dec: one line, no repeats). */}
          {now.kinds[0] && (
            <p className="sub">
              {!editing && <>By <button className="link" onClick={() => nav.open({ name: "link-kind", key: now.kinds[0] })}>{kindName(now.kinds[0])}</button> · </>}
              {now.type === "group" ? `Takes ${takesText(data.items, world, now.kinds[0], "from")}` : ""}
            </p>
          )}
          {count > 0 && displaySwitch}
          {now.type === "group" && now.kinds[0] && <GroupHolds data={data} nav={nav} thing={thing} editing={editing} save={save} display={display} kind={now.kinds[0]} />}
          {now.type === "links" && <LinksHolds data={data} nav={nav} thing={thing} editing={editing} save={save} />}
        </>
      )}
    </CardFold>
  );
}

// What it holds in one tree: its children; editing, create one inside, or tick items to move in.
function TreeHolds({ data, nav, thing, editing, save, display, tree, onDrop }: Part & { display: Display; tree: string; onDrop: () => void }) {
  const [adding, setAdding] = useState(false);
  const world = thing.world;
  const kind = linkKindsOf(data.items, world).find((k) => k.key === tree);
  const children = childrenOf(data.items, world, thing.key, tree);
  const holds = kind?.reverseName || "holds";
  const above = new Set(pathOf(data.items, world, thing.key, tree).map((t) => t.key));
  const choices = thingsIn(data.items, world)
    .filter((t) => !above.has(t.key) && !children.some((c) => c.key === t.key) && !refusal(data.items, world, tree, "from", t.key))
    .map((t) => ({ key: t.key, name: t.name, note: pathOf(data.items, world, t.key, tree).slice(0, -1).map((p) => p.name).join(" › ") || undefined }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const moveIn = async (keys: string[]) => {
    const result = moveSelectedInto(data.items, world, keys, thing.key, tree);
    if (result.done) await save(result.items);
    if (result.problems.length) alert(`Not moved:\n${result.problems.join("\n")}`);
    setAdding(false);
  };
  return (
    <div className="holds-block">
      <div className="sub field-group">
        In "{kind?.name ?? tree}", {holds} ({children.length}) · takes {takesText(data.items, world, tree, "from")}
        {editing && <> · <button className="link" onClick={onDrop}>stop holding in this tree</button></>}
      </div>
      <ItemsShown data={data} nav={nav} things={children} display={display}
        note={(c) => (childrenOf(data.items, world, c.key, tree).length ? `${childrenOf(data.items, world, c.key, tree).length} inside` : "")}
        action={{ label: "Take out", run: (c) => save(setParent(data.items, world, c.key, null, tree).items) }} />
      {editing && !adding && (
        <div className="buttons">
          <button onClick={() => setAdding(true)}>Add items</button>
          {/* Made through its own card, then put inside this one (owner, 28 Nov). */}
          <button onClick={() => nav.open({ name: "new-item", world, kind: usualKindInside(data.items, world, thing.key, tree) || undefined, title: `A new item inside ${thing.name}`, token: whenMade((items, key) => setParent(items, world, key, thing.key, tree).items) })}>+ Create one inside</button>
        </div>
      )}
      {editing && adding && <PickMany choices={choices} action="Move in" onDone={moveIn} onCancel={() => setAdding(false)} />}
    </div>
  );
}

// Its members: those in alone, then each member that brings more, with what it brings; editing, tick
// items to add (asked what each brings, if it holds things).
function GroupHolds({ data, nav, thing, editing, save, display, kind }: Part & { display: Display; kind: string }) {
  const [adding, setAdding] = useState(false);
  const [bringing, setBringing] = useState<string[] | null>(null);
  const [splitting, setSplitting] = useState<{ nested: Membership; out: string[] } | null>(null);
  const world = thing.world;
  const members = effectiveMembers(data.items, world, thing.key);
  const direct = membersOf(data.items, world, thing.key);
  const excluded = thingsIn(data.items, world).filter((t) => (thing.excludedMembers ?? []).includes(t.key));
  const treesOf = linkKindsOf(data.items, world, "one parent").map((k) => ({ key: k.key, name: k.name }));
  const bringers = direct.filter((d) => d.link.brings);
  const alone = members.filter((m) => !m.via && !bringers.some((b) => b.thing.key === m.thing.key));
  const broughtBy = (key: string) => effectiveMembers(data.items, world, thing.key, key).map((m) => m.thing);
  const choices = thingsIn(data.items, world)
    .filter((t) => t.key !== thing.key && !direct.some((d) => d.thing.key === t.key) && !refusal(data.items, world, kind, "from", t.key))
    .map((t) => ({ key: t.key, name: t.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const add = async (keys: string[], scopes: Map<string, Brings> = new Map()) => {
    const result = groupSelected(data.items, world, keys, thing.key, kind, scopes);
    if (result.done) await save(result.items);
    if (result.problems.length) alert(`Not added:\n${result.problems.join("\n")}`);
    setAdding(false);
    setBringing(null);
  };
  const chosen = (keys: string[]) => (needsBringsChoice(data.items, world, keys) ? setBringing(keys) : add(keys));
  // Taking a member out: its own membership goes; brought in by a member, it's left out; brought in by a
  // group in this group, that group is split (owner, 30 Nov).
  const takeOut = (t: Thing) => {
    const m = members.find((x) => x.thing.key === t.key);
    if (!m) return;
    if (m.link && !m.via) return save(removeFromGroup(data.items, world, t.key, m.link.linkKind, thing.key));
    const nested = broughtByGroupIn(data.items, world, thing.key, t.key);
    if (nested) {
      const collapsed = collapseNestedGroup(data.items, world, thing.key, nested, [t.key]);
      return collapsed ? save(collapsed) : setSplitting({ nested, out: [t.key] });
    }
    return save(excludeFromGroup(data.items, thing.key, t.key, true));
  };
  return (
    <div className="holds-block">
      <div className="sub field-group">Members ({members.length})</div>
      <ItemsShown data={data} nav={nav} things={alone.map((m) => m.thing)} display={display} action={{ label: "Take out", run: takeOut }} />
      {bringers.map((b) =>
        display === "links" ? (
          // As links (owner, 1 Dec): "Averland [in (copy)] > Grenzstadt, Heideck".
          <p key={b.thing.key} className="link-list">
            <button className="link" onClick={() => nav.open({ name: "place", key: b.thing.key })}>{b.thing.name}</button>{" "}
            <span className="sub">[{broughtWord(b.link, treesOf)}]</span> &gt;{" "}
            {broughtBy(b.thing.key).map((t, n) => (
              <span key={t.key}>{n > 0 && ", "}<button className="link" onClick={() => nav.open({ name: "place", key: t.key })}>{t.name}</button></span>
            ))}
            {broughtBy(b.thing.key).length === 0 && <span className="sub">nothing yet</span>}
          </p>
        ) : (
          <div key={b.thing.key} className="brought-block">
            <div className="sub">{b.thing.name}{scopeWords(b.link, treesOf)} ({broughtBy(b.thing.key).length})</div>
            <ItemsShown data={data} nav={nav} things={[b.thing, ...broughtBy(b.thing.key)]} display={display} action={{ label: "Take out", run: takeOut }} />
          </div>
        ),
      )}
      {excluded.length > 0 && (
        <p className="sub">
          Left out: {excluded.map((t, n) => (
            <span key={t.key}>{n > 0 && ", "}{t.name} <button className="link" onClick={() => save(excludeFromGroup(data.items, thing.key, t.key, false))}>put back</button></span>
          ))}
        </p>
      )}
      {editing && !adding && <div className="buttons"><button onClick={() => setAdding(true)}>Add members</button></div>}
      {editing && adding && <PickMany choices={choices} action="Add" onDone={chosen} onCancel={() => setAdding(false)} />}
      {bringing && <BringsPopup data={data} world={world} keys={bringing} group={thing.key} kinds={[kind]} onAdd={(scopes) => add(bringing, scopes)} onClose={() => setBringing(null)} />}
      {splitting && <SplitPopup data={data} world={world} group={thing.key} {...splitting} apply={save} onClose={() => setSplitting(null)} />}
    </div>
  );
}

// The kind most of what it holds in a tree has, so a new one starts the same (blank if none).
function usualKindInside(items: Item[], world: string, parent: string, tree: string): string {
  const count = new Map<string, number>();
  for (const c of childrenOf(items, world, parent, tree)) for (const k of c.kinds) count.set(k, (count.get(k) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

// What a membership brings, in brackets: the trees it brings contents from, or "members".
function broughtWord(link: Link | null, treesOf: { key: string; name: string }[]): string {
  if (link?.brings === "members") return "members";
  return (link?.broughtFrom ?? []).map((k) => treesOf.find((t) => t.key === k)?.name ?? "?").join(", ");
}

// "with everything inside it in 'in'" / "with its members", for a membership that brings more.
function scopeWords(link: Link | null, treesOf: { key: string; name: string }[]): string {
  if (!link?.brings) return "";
  if (link.brings === "members") return " with its members";
  return ` with everything inside it in ${(link.broughtFrom ?? []).map((k) => `"${treesOf.find((t) => t.key === k)?.name ?? "?"}"`).join(" and ")}`;
}

// A link container (owner, 27 Nov): the links that are part of it, end to end (Along it), and where it's
// read from; editing, tick links to add.
function LinksHolds({ data, nav, thing, editing, save }: Part) {
  const [adding, setAdding] = useState(false);
  const world = thing.world;
  const along = alongLinks(data.items, world, thing.key);
  const parts = along.pieces.flatMap((p) => p.runs.flatMap((r) => r.links));
  const name = (key: string) => itemName(data.items, key);
  const ends = along.pieces.flatMap((p) => p.runs.flatMap((r) => [r.points[0], r.points[r.points.length - 1]]));
  const points = [...new Set(along.pieces.flatMap((p) => p.runs.flatMap((r) => r.points)))];
  // With fields measured along it, or items sitting on it: Along it with values (one piece only).
  const measured = along.pieces.length === 1 && (fieldsAlong(data.items, world, thing.key).length > 0 || hasSitters(data.items, world, thing.key));
  const choices = plainLinks(data.items, world)
    .filter((l) => !l.partOf?.includes(thing.key) && l.asThing !== thing.key && canBePartOf(data.items, world, l.key, thing.key) !== "no")
    .map((l) => ({ key: l.key, name: linkTitle(data.items, l), note: partOfMisfit(data.items, world, l.key, thing.key) ? "⚠ doesn't fit" : undefined }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const addLinks = async (keys: string[]) => {
    const result = addLinksTo(data.items, keys, thing.key);
    if (result.done) await save(result.items);
    if (result.problems.length) alert(`Not added:\n${result.problems.join("\n")}`);
    setAdding(false);
  };
  return (
    <div className="holds-block">
      {along.pieces.length > 1 && <p className="sub warn">⚠ In {along.pieces.length} pieces: nothing joins them. Add the missing link, or leave it if there really is a break.</p>}
      {measured && <AlongIt data={data} nav={nav} whole={thing.key} editing={editing} save={save} />}
      {parts.length > 0 && !measured && <div className="sub field-group">Along it</div>}
      {!measured && along.pieces.map((piece, n) => (
        <div key={n} className="along-piece">
          {along.pieces.length > 1 && <div className="sub field-group">Piece {n + 1}</div>}
          {piece.runs.map((run, r) => (
            <p key={r} className="link-list">
              {r > 0 && <span className="sub">branch: </span>}
              {run.points.map((k, p) => (
                <span key={`${k}${p}`}>
                  {p > 0 && " → "}
                  <button className="link" onClick={() => nav.open({ name: "place", key: k })}>{name(k)}</button>
                  {along.meets.get(k) && <span className="sub"> (meets {along.meets.get(k)!.map((t) => t.name).join(", ")})</span>}
                </span>
              ))}
            </p>
          ))}
        </div>
      ))}
      {!measured && editing && parts.length > 0 && along.pieces.length === 1 && <AlongIt data={data} nav={nav} whole={thing.key} editing={editing} save={save} />}
      {editing && parts.length > 0 && (
        <label className="stack">
          <span className="sub">Reads from</span>
          <select value={thing.startsAt && points.includes(thing.startsAt) ? thing.startsAt : ""} onChange={(e) => save(data.items.map((i) => (i.key === thing.key ? { ...thing, startsAt: e.target.value || undefined } : i)))}>
            <option value="">(an end, by name)</option>
            {[...new Set([...ends, ...points])].map((k) => <option key={k} value={k}>{name(k)}{ends.includes(k) ? "" : " (partway)"}</option>)}
          </select>
        </label>
      )}
      <div className="sub field-group">Made of links ({parts.length})</div>
      <ul className="list">
        {parts.map((l) => (
          <li key={l.key}>
            <SwipeRow action="Take out" onAction={() => save(removePartOf(data.items, l.key, thing.key))}>
              <button onClick={() => nav.open({ name: "link", key: l.key })}>
                <span className="title">{linkTitle(data.items, l)}{partOfMisfit(data.items, world, l.key, thing.key) ? " ⚠" : ""}</span>
                {(l.fields?.length || l.start || l.end) && <span className="sub">{[fieldSummary(data.items, l), dates(l)].filter(Boolean).join(" · ")}</span>}
              </button>
            </SwipeRow>
          </li>
        ))}
      </ul>
      {editing && !adding && <div className="buttons"><button onClick={() => setAdding(true)}>Add links</button></div>}
      {editing && adding && <PickMany choices={choices} action="Add" onDone={addLinks} onCancel={() => setAdding(false)} />}
    </div>
  );
}

// --- Where it sits: the trees and groups it's in -------------------------------------------------

export function WhereItSits({ data, nav, thing, editing, save }: Part) {
  const [display, displaySwitch] = useDisplay();
  const [tree, setTree] = useState(""); // Add to a tree: the tree chosen, waiting for where
  const world = thing.world;
  const trees = linkKindsOf(data.items, world, "one parent");
  const inTrees = trees.filter((k) => isInScope(data.items, world, thing.key, k.key));
  const more = trees.filter((k) => !inTrees.includes(k) && !refusal(data.items, world, k.key, "from", thing.key));
  const stood = linkStoodFor(data.items, thing.key);
  return (
    <CardFold card="item" id="where" title="Where it sits">
      {displaySwitch}
      {stood && <p className="sub">Stands for the link <button className="link" onClick={() => nav.open({ name: "link", key: stood.key })}>{linkTitle(data.items, stood)}</button>.</p>}
      {stood && <AlongIt data={data} nav={nav} whole={thing.key} editing={editing} save={save} />}
      {inTrees.map((k) => <InTree key={k.key} data={data} nav={nav} thing={thing} editing={editing} save={save} display={display} tree={k.key} />)}
      {inTrees.length === 0 && <p className="sub">In no tree.</p>}
      {editing && more.length > 0 && !tree && <PickOne choices={more.map((k) => ({ key: k.key, name: k.name }))} onPick={setTree} empty="Add to a tree…" />}
      {editing && tree && <WhereIn data={data} thing={thing} tree={tree} save={save} onDone={() => setTree("")} />}
      <InGroups data={data} nav={nav} thing={thing} editing={editing} save={save} display={display} />
    </CardFold>
  );
}

// With a size, which network type a journey passing through crosses it as (owner, 13 Dec: "Nodes could also
// be given a network type option when they get given a size … overridden by item card"). Shown for an item
// a connector reaches; blank: as its item template says.
function CrossedAsField({ data, thing, editing, save }: Pick<Part, "data" | "thing" | "editing" | "save">) {
  const networks = linkKindsIn(data.items, thing.world).filter((k) => k.hierarchy === "none");
  const reached = linksIn(data.items, thing.world).some((l) => (l.from === thing.key || l.to === thing.key) && networks.some((k) => k.key === l.linkKind));
  if (!reached) return null;
  const name = (k: string | undefined) => networks.find((x) => x.key === k)?.name ?? "?";
  const now = crossedAs(data.items, undefined, thing.key);
  const above = crossedAs(data.items.map((i) => (i.key === thing.key && i.kind === "thing" ? { ...i, crossedAs: undefined } : i)) as Item[], undefined, thing.key);
  const size = sizeOf(data.items, thing.key, now.networkType);
  const as = (x: { networkType?: string }) => (x.networkType ? name(x.networkType) : "the journey's own settings");
  return (
    <div className="holds-block">
      <div className="sub field-group">With a size</div>
      <p className="sub">{size ? `${size.field} ${size.value}: a journey passing through crosses it, edge to edge, as ${as(now)}.` : "No size: a point (give it a length, distance or miles, and a journey passing through crosses it)."}</p>
      <Locked editing={editing}>
        <div className="field">
          <span className="label">Crossed as</span>
          <select value={thing.crossedAs ?? ""} onChange={(e) => save(data.items.map((i) => (i.key === thing.key && i.kind === "thing" ? (e.target.value ? { ...i, crossedAs: e.target.value } : (({ crossedAs: _, ...rest }) => rest)(i)) : i)) as Item[])}>
            <option value="">{`(as its item template says: ${as(above)})`}</option>
            {networks.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
          </select>
        </div>
      </Locked>
    </div>
  );
}

// Where it is in one tree; editing, Move (then where) or Take out.
function InTree({ data, nav, thing, editing, save, display, tree }: Part & { display: Display; tree: string }) {
  const [moving, setMoving] = useState(false);
  const world = thing.world;
  const name = linkKindsOf(data.items, world).find((k) => k.key === tree)?.name ?? tree;
  const path = pathOf(data.items, world, thing.key, tree).slice(0, -1);
  const takeOut = async () => {
    const held = childrenOf(data.items, world, thing.key, tree).length;
    if (held && !confirm(`Take ${thing.name} out of "${name}"? The ${held} it holds there stay, at the top.`)) return;
    await save(removeFromScope(setParent(data.items, world, thing.key, null, tree).items, world, thing.key, tree));
  };
  return (
    <div className="holds-block">
      <div className="sub field-group">"{name}"</div>
      {path.length === 0 ? <p className="sub">At the top of the tree.</p> : display === "links" ? <Breadcrumb nav={nav} path={path} /> : <ItemsShown data={data} nav={nav} things={path} display="thumbs" />}
      {editing && !moving && (
        <div className="buttons">
          <button onClick={() => setMoving(true)}>Move</button>
          <button onClick={takeOut}>Take out of this tree</button>
        </div>
      )}
      {editing && moving && <WhereIn data={data} thing={thing} tree={tree} save={save} onDone={() => setMoving(false)} />}
    </div>
  );
}

// Where in a tree it goes: the top, or a container that tree takes (not itself or what it holds).
function WhereIn({ data, thing, tree, save, onDone }: { data: AppData; thing: Thing; tree: string; save: Save; onDone: () => void }) {
  const world = thing.world;
  const below = new Set(childrenOf(data.items, world, thing.key, tree).map((t) => t.key));
  const inside = (key: string) => pathOf(data.items, world, key, tree).some((p) => p.key === thing.key);
  const spots: Choice[] = [
    { key: "(top)", name: "(at the top of the tree)" },
    ...thingsIn(data.items, world)
      .filter((t) => t.key !== thing.key && !below.has(t.key) && !inside(t.key) && !refusal(data.items, world, tree, "to", t.key))
      .map((t) => ({ key: t.key, name: pathOf(data.items, world, t.key, tree).map((p) => p.name).join(" › ") }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  ];
  const place = async (key: string) => {
    const result = setParent(data.items, world, thing.key, key === "(top)" ? null : key, tree);
    if (result.problem) return alert(result.problem);
    await save(result.items);
    onDone();
  };
  return (
    <>
      <PickOne choices={spots} onPick={place} empty="Where in it…" />
      <button className="link" onClick={onDone}>Cancel</button>
    </>
  );
}

// The groups it's in, with what it brings to each; editing, Add to a group (then what it brings).
function InGroups({ data, nav, thing, editing, save, display }: Part & { display: Display }) {
  const [group, setGroup] = useState(""); // chosen, waiting for what it brings
  const world = thing.world;
  const inGroups = groupsWithMember(data.items, world, thing.key);
  const treesOf = linkKindsOf(data.items, world, "one parent").map((k) => ({ key: k.key, name: k.name }));
  const options = broughtOptions(data.items, world, thing.key, treesOf);
  const choices = groupsIn(data.items, world)
    .filter((g) => g.key !== thing.key && !inGroups.some((x) => x.group.key === g.key) && groupKindsFor(data.items, world, [thing.key], g.key).length > 0)
    .map((g) => ({ key: g.key, name: g.name }));
  if (!editing && inGroups.length === 0) return null;
  const join = async (key: string, scope?: Brings) => {
    const kind = groupKindsFor(data.items, world, [thing.key], key)[0];
    if (!kind) return;
    const result = addToGroup(data.items, world, thing.key, kind.key, key, scope);
    if (result.problem) return alert(result.problem);
    await save(result.items);
    setGroup("");
  };
  const leave = async (g: Thing, via: Thing | null) => {
    if (via) return save(excludeFromGroup(data.items, g.key, thing.key, true)); // brought in: left out of that group
    const link = membersOf(data.items, world, g.key).find((m) => m.thing.key === thing.key);
    if (link) await save(removeFromGroup(data.items, world, thing.key, link.linkKind.key, g.key));
  };
  return (
    <div className="holds-block">
      <div className="sub field-group">Groups it's in ({inGroups.length})</div>
      <ItemsShown data={data} nav={nav} things={inGroups.map((g) => g.group)} display={display}
        note={(g) => { const via = inGroups.find((x) => x.group.key === g.key)?.via; return via ? `via ${via.name}` : ""; }}
        action={{ label: "Leave", run: (g) => leave(g, inGroups.find((x) => x.group.key === g.key)?.via ?? null) }} />
      {options.length > 0 && inGroups.filter((g) => !g.via).map((g) => <BringsRow key={g.group.key} data={data} member={thing.key} group={g.group} options={options} save={save} />)}
      {editing && !group && choices.length > 0 && <PickOne choices={choices} onPick={(k) => (options.length ? setGroup(k) : join(k))} empty="Add to a group…" />}
      {editing && group && (
        <div className="scope-choice">
          <span className="sub">Into {thingsIn(data.items, world).find((t) => t.key === group)?.name}, it brings:</span>
          <span className="chips">
            <button onClick={() => join(group)}>itself alone</button>
            {options.map((o) => <button key={o.label} onClick={() => join(group, o.scope)}>{o.label}</button>)}
          </span>
          <button className="link" onClick={() => setGroup("")}>Cancel</button>
        </div>
      )}
    </div>
  );
}

// What a member brings into one group it's in, changed here: alone, everything inside it in a tree
// (one or several), or its members.
function BringsRow({ data, member, group, options, save }: { data: AppData; member: string; group: Thing; options: { scope: Brings; label: string }[]; save: Save }) {
  const world = group.world;
  const link = membersOf(data.items, world, group.key).find((m) => m.thing.key === member);
  if (!link) return null;
  const now = broughtNow(data.items, world, member, link.linkKind.key, group.key);
  const set = (scope: Brings | undefined) => save(setBrings(data.items, world, member, link.linkKind.key, group.key, scope));
  const treesNow = now?.brings === "contents" ? now.trees : [];
  const toggleTree = (tree: string) => {
    const next = treesNow.includes(tree) ? treesNow.filter((t) => t !== tree) : [...treesNow, tree];
    set(next.length ? { brings: "contents", trees: next } : undefined);
  };
  return (
    <div className="scope-choice">
      <span className="sub">Into {group.name} it brings:</span>
      <span className="chips">
        <button className={!now ? "on" : ""} onClick={() => set(undefined)}>itself alone</button>
        {options.map((o) =>
          o.scope.brings === "members" ? (
            <button key={o.label} className={now?.brings === "members" ? "on" : ""} onClick={() => set({ brings: "members" })}>{o.label}</button>
          ) : (
            <button key={o.label} className={treesNow.includes(o.scope.trees[0]) ? "on" : ""} onClick={() => toggleTree((o.scope as { trees: string[] }).trees[0])}>{o.label}</button>
          ),
        )}
      </span>
    </div>
  );
}

// --- Networks: its connectors, by network type -----------------------------------------------------

export function NetworksSection({ data, nav, thing, editing, save }: Part) {
  const [type, setType] = useState(""); // Add to network: the type chosen, waiting for what to connect
  const world = thing.world;
  const types = linkKindsOf(data.items, world, "none");
  const rows = linksFrom(data.items, world, thing.key);
  if (!editing && rows.length === 0) return null;
  const name = (key: string) => itemName(data.items, key);
  // Types one of whose ends would take it.
  const usable = types.filter((k) => !refusal(data.items, world, k.key, "from", thing.key) || !refusal(data.items, world, k.key, "to", thing.key));
  const chosen = types.find((k) => k.key === type);
  const choices: Choice[] = !chosen ? [] : thingsIn(data.items, world)
    .filter((t) => t.key !== thing.key && !rows.some((r) => r.link.linkKind === chosen.key && r.other === t.key))
    .filter((t) => offersFor(data.items, world, [[thing.key, t.key]], true).some((o) => o.kind.key === chosen.key && o.canPick))
    .map((t) => ({ key: t.key, name: t.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const connect = async (keys: string[]) => {
    const result = joinPairs(data.items, world, keys.map((k) => [thing.key, k] as [string, string]), type);
    if (result.links.length) await save(result.items);
    if (result.problems.length) alert(`Not connected:\n${result.problems.join("\n")}`);
    setType("");
  };
  return (
    <CardFold card="item" id="networks" title={`Networks${rows.length ? ` · ${rows.length}` : ""}`}>
      {types.filter((k) => rows.some((r) => r.link.linkKind === k.key)).map((k) => (
        <div key={k.key} className="holds-block">
          <div className="sub field-group">{k.name}</div>
          <ul className="list">
            {rows.filter((r) => r.link.linkKind === k.key).map((r) => (
              <li key={r.link.key}>
                <SwipeRow action="Remove" onAction={() => save(removeLink(data.items, r.link.key))}>
                  <button onClick={() => nav.open({ name: "link", key: r.link.key })}>
                    <span className="title"><span className="link-word">{r.word}</span> {name(r.other)}</span>
                    {r.link.measuredFrom !== undefined && r.outward ? <PositionLines data={data} link={r.link} /> : (r.link.fields?.length || r.link.start || r.link.end) && <span className="sub">{[fieldSummary(data.items, r.link, thing.key), dates(r.link)].filter(Boolean).join(" · ")}</span>}
                  </button>
                </SwipeRow>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {rows.length === 0 && <p className="sub">On no network yet.</p>}
      <CrossedAsField data={data} thing={thing} editing={editing} save={save} />
      {editing && !type && <SitOnForm data={data} thing={thing} save={save} />}
      {editing && !type && usable.length > 0 && <PickOne choices={usable.map((k) => ({ key: k.key, name: k.name }))} onPick={setType} empty="Add to network…" />}
      {editing && chosen && (
        <>
          <div className="sub field-group">{chosen.name}: {directionOf(data.items, chosen.key) === "both ways" ? "both ways" : "one way"}{chosen.fields?.length ? ` · carries ${chosen.fields.map((f) => f.name).join(", ")} (set on each link's card)` : ""}</div>
          <PickMany choices={choices} action="Connect" onDone={connect} onCancel={() => setType("")} />
        </>
      )}
    </CardFold>
  );
}

// A link's dates as written: "2502–2512", "from 2502", "until 2512".
export function dates(link: Link): string {
  if (link.start && link.end) return `${link.start}–${link.end}`;
  if (link.start) return `from ${link.start}`;
  if (link.end) return `until ${link.end}`;
  return "";
}

// --- Formatting: how the item is drawn (owner, 1 Dec: "all the formatting settings together in one
// section, item and diagram, delineated") ---------------------------------------------------------
// A group's frame settings come from its group kind (the template). Edit tries changes here only, as
// a preview: Cancel, or leaving the card, drops them. Save as new template makes a copy of the group
// kind with them and moves this group onto it, after asking (owner: "I don't want the grouping to
// change unless you explicitly agree").

export function FormattingSection({ data, nav, thing, editing, save, change }: Part & { change: (patch: Partial<Thing>) => void }) {
  const [trying, setTrying] = useState<StoredLook | undefined | null>(null); // null: not editing the frame
  const world = thing.world;
  const holds = containerOf(data.items, world, thing.key);
  const kind = holds.type === "group" ? linkKindsOf(data.items, world).find((k) => k.key === holds.kinds[0]) : undefined;
  if (!editing && !thing.colour && !kind) return null;
  const saveAsTemplate = async () => {
    if (!kind) return;
    const name = prompt(`A new group kind with these settings; ${thing.name} moves onto it (its members stay). Its name:`, `${kind.name} (${thing.name})`);
    if (!name) return;
    const copy = cloneLinkKind(data.items, world, kind.key, name);
    if (copy.problem || !copy.key) return alert(copy.problem);
    const withLook = copy.items.map((i) => (i.kind === "link-kind" && i.key === copy.key ? { ...i, groupLook: trying ?? undefined } : i));
    await save(regroup(withLook, world, thing.key, copy.key));
    setTrying(null);
  };
  return (
    <CardFold card="item" id="formatting" title="Formatting">
      <div className="sub field-group">Item</div>
      {editing ? (
        <label className="colour-row">
          <span className="sub">Outline colour</span>
          <input type="color" value={thing.colour ?? "#8a6d3b"} onChange={(e) => change({ colour: e.target.value })} />
          {thing.colour && <button className="link" onClick={() => change({ colour: undefined })}>Use the default</button>}
        </label>
      ) : (
        <div className="field"><span className="label">Outline colour</span><span>{thing.colour ?? "the default"}</span></div>
      )}
      {kind && (
        <>
          {/* Its frame: its group kind's settings, shown; Edit tries changes, kept only by Save as new template. */}
          <div className="sub field-group">
            Diagram, from <button className="link" onClick={() => nav.open({ name: "link-kind", key: kind.key })}>{kind.name}</button>
            {trying === null && <> · <button className="link" onClick={() => setTrying(kind.groupLook)}>Edit</button></>}
          </div>
          {trying === null ? (
            <LookValues look={kind.groupLook} />
          ) : (
            <>
              <p className="sub">Not kept unless you save them as a new template.</p>
              <GroupLookFields value={trying} onChange={setTrying} />
              <div className="buttons">
                <button className="primary" onClick={saveAsTemplate}>Save as new template</button>
                <button onClick={() => setTrying(null)}>Cancel</button>
              </div>
            </>
          )}
        </>
      )}
    </CardFold>
  );
}

// A group kind's frame settings, as label and value.
function LookValues({ look }: { look: StoredLook | undefined }) {
  const rows: [string, string][] = [
    ["Members from a tree", look?.broughtTrees === "as items" ? "As items" : "As trees"],
    ["Ring an item's copies", look?.repeatLines === false ? "No" : "Yes"],
    ["Highlight groups", look?.nestedLines === false ? "No" : "Yes"],
    ["Border", `${look?.borderLine ?? "dashed"}, ${look?.borderColour ?? "the default colour"}`],
  ];
  return <>{rows.map(([label, value]) => <div key={label} className="field"><span className="label">{label}</span><span>{value}</span></div>)}</>;
}
