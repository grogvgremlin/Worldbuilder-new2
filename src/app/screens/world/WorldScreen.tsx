// World → the open world: the Diagram (the central tool) and Kinds (the world's settings), plus the
// screens for a new kind and a new item. Items and Maps were taken out on 30 Nov (owner: "will come
// back to them later"); Find in the World bar reaches any item.
// Design: design/world-structure.md §1 (one kind of node: a thing, here a "world item": owner,
// 25 Nov), §2 (kinds as world content), §3 (several trees: "different views are different link
// kinds"), §4 (containment; groups as area things); spec/session-20-notes-3.md §0.1.
import { useState, type ReactNode } from "react";
import type { Item, LinkKind, Thing, ThingKind } from "../../../items/items";
import { LinkKindScreen, ThingKindScreen } from "./KindScreens";
import { settle } from "./pending";
import { linkKindsIn, linksIn, newKey, removeThingKind, thingKindsIn, thingsIn, worldOf } from "../../../world/world";
import { SwipeRow } from "../../swipe";
import { childrenOf } from "../../../world/places";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { useRemembered } from "./remembered";
import { useFoldAll } from "./fold-all";
import { TreeDiagram } from "./TreeDiagram";
import { linkKindStyle } from "../../../world/links";
import { worldTab } from "./Trail";
import { inOrder, moveInOrder, removeLinkKind, type Misfit } from "../../../world/kinds";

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
    </section>
  );
}

export type Part = { data: AppData; nav: Nav; world: string; save: (items: Item[]) => Promise<void> };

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

// The kind most of an item's contents have, so a new one starts the same (blank if none).
export function usualKindInside(items: Item[], world: string, parent: string): string {
  const count = new Map<string, number>();
  for (const c of childrenOf(items, world, parent)) for (const k of c.kinds) count.set(k, (count.get(k) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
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
