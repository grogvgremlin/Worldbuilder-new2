// A board of groups, for every Kinds list (owner, 11 Dec, item templates: "a quick way of creating a
// group of templates of the same sort … drag and drop them into those groups"; 12 Dec: "ensure that
// inheriting is represented in the group (i.e. the indenting). Also a drop down to choose which groups to
// display"; features, packages, events and models get "the board view as well … start with the same
// viewing templates that we currently have").
// Boxes: All (the whole list, flavours indented under their parents), then each group, also indented by
// the parents in it. Drag from All into a group to add (a parent asks about its flavours); from one group
// to another to move; from a group back to All to take it out. Tap to open its card. Dragging is by
// pointer, not the browser's drag and drop (which iOS Safari doesn't give a web page): with a mouse at
// once; with a finger, hold a moment first, so a swipe still scrolls the page.
// What a board holds and where its groups are kept comes from its caller (BoardSource): item templates
// (template-board.tsx), feature types, and the boards of board-groups.ts.

import { useEffect, useRef, useState } from "react";
import type { Item } from "../../../items/items";
import { MultiPick } from "./multi-pick";
import { useRemembered } from "./remembered";
import { KindLead } from "./icon-look";
import type { IconLook } from "../../../items/items";

export const ALL = "__all__";
const HOLD_MS = 300;

export type BoardEntry = { key: string; name: string; icon?: string; look?: Omit<IconLook, "symbol">; parent?: string; tucked?: boolean; note?: string };
type BoardBox = { key: string; name: string; kinds: string[] };

export type BoardSource = {
  id: string; // what's remembered (which groups are shown) is kept under it
  entries: BoardEntry[]; // in tree order: a flavour after its parent
  groups: BoardBox[];
  allName: string; // "All templates"
  groupWord?: string; // "group" or "type"
  // Each change takes the items to change and gives them back changed.
  addGroup: (items: Item[], name: string) => { items: Item[]; problem?: string };
  renameGroup?: (items: Item[], group: string, name: string) => Item[];
  removeGroup?: (items: Item[], group: string) => Item[];
  openGroup?: (group: string) => void; // a group that has a card of its own (a feature type)
  addTo: (items: Item[], group: string, keys: string[]) => Item[];
  removeFrom: (items: Item[], group: string, key: string) => Item[];
  open: (key: string) => void;
  onNew?: (key: string) => void; // "+": a new one of it (an item of a template)
  tuck?: (items: Item[], key: string, tucked: boolean) => Item[];
  showTucked?: boolean;
  hint?: string;
};

type Drag = { kind: string; from: string; x: number; y: number; moved: boolean; armed: boolean; pointer: number; touch: boolean };

export function Board({ source: s, items, save }: { source: BoardSource; items: Item[]; save: (items: Item[]) => Promise<unknown> }) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [tuckMode, setTuckMode] = useState(false);
  // Which boxes show: hidden ones are remembered, so a new group shows.
  const [hidden, setHidden] = useRemembered<string[]>(`board-hidden|${s.id}`, []);
  // Folded boxes (owner, 12 Dec: "Be able to collapse them"): only the heading shows; still a place to drop.
  const [folded, setFolded] = useRemembered<string[]>(`board-folded|${s.id}`, []);
  const fold = (key: string) => setFolded(folded.includes(key) ? folded.filter((k) => k !== key) : [...folded, key]);
  const dragRef = useRef<Drag | null>(null);
  useEffect(() => {
    const stop = (e: TouchEvent) => dragRef.current?.armed && e.preventDefault(); // a finger dragging: no scroll
    document.addEventListener("touchmove", stop, { passive: false });
    return () => document.removeEventListener("touchmove", stop);
  }, []);
  const byKey = new Map(s.entries.map((e) => [e.key, e]));
  const shown = (e: BoardEntry) => s.showTucked || tuckMode || !e.tucked;
  const inAGroup = new Set(s.groups.flatMap((g) => g.kinds));
  const nameOf = (key: string) => byKey.get(key)?.name ?? key;
  const word = s.groupWord ?? "group";

  // Its parents, nearest first (a loop stops).
  const parentsOf = (key: string): string[] => {
    const out: string[] = [];
    for (let p = byKey.get(key)?.parent; p && byKey.has(p) && !out.includes(p) && p !== key; p = byKey.get(p)?.parent) out.push(p);
    return out;
  };
  // Indented by the parents shown in the same box (owner, 12 Dec).
  const depthIn = (key: string, box: Set<string> | null) => parentsOf(key).filter((p) => (!box || box.has(p)) && shown(byKey.get(p)!)).length;
  const below = (key: string) => s.entries.filter((e) => parentsOf(e.key).includes(key));

  const boardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!drag?.moved) return;
    const scroller = scrollParent(boardRef.current);
    const tick = setInterval(() => {
      const d = dragRef.current;
      if (!d?.moved) return;
      const edge = 120; // clear of the app's header and tab bar
      const by = d.y < edge ? -14 : d.y > window.innerHeight - edge ? 14 : 0;
      if (!by) return;
      scroller.scrollBy(0, by);
      setOver(boxAt(d.x, d.y));
    }, 30);
    return () => clearInterval(tick);
  }, [drag?.moved]);

  const boxAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest("[data-group]") as HTMLElement | null)?.dataset.group ?? null;

  const drop = async (d: Drag, to: string | null) => {
    if (!to || to === d.from) return;
    if (to === ALL) return d.from !== ALL && save(s.removeFrom(items, d.from, d.kind));
    const target = s.groups.find((g) => g.key === to);
    const more = below(d.kind).filter((k) => !target?.kinds.includes(k.key));
    const also = more.length && confirm(`Add ${nameOf(d.kind)}'s flavours to ${target?.name} too (${more.map((k) => k.name).join(", ")})?`) ? more.map((k) => k.key) : [];
    const start = d.from === ALL ? items : s.removeFrom(items, d.from, d.kind); // a move: out, then in
    return save(s.addTo(start, to, [d.kind, ...also]));
  };

  const tap = (key: string) => (tuckMode && s.tuck ? save(s.tuck(items, key, !byKey.get(key)?.tucked)) : s.open(key));

  const onDown = (e: React.PointerEvent, kind: string, from: string) => {
    if (e.button !== 0) return;
    const mouse = e.pointerType === "mouse";
    if (mouse) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const d = { kind, from, x: e.clientX, y: e.clientY, moved: false, armed: mouse, pointer: e.pointerId, touch: !mouse };
    dragRef.current = d;
    setDrag(d);
    if (!mouse) setTimeout(() => {
      const now = dragRef.current;
      if (now && now.pointer === d.pointer && !now.moved) {
        // Ready (owner, 12 Dec: "not clear when it's ready" on a phone): outlined, and its thumbnail lifts.
        dragRef.current = { ...now, armed: true };
        setDrag(dragRef.current);
        navigator.vibrate?.(15);
      }
    }, HOLD_MS);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || d.pointer !== e.pointerId) return;
    const far = Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8;
    if (!d.armed) return far ? (dragRef.current = null, setDrag(null)) : undefined; // a finger moving first: a scroll
    const moved = d.moved || far;
    if (!moved) return;
    dragRef.current = { ...d, x: e.clientX, y: e.clientY, moved };
    setDrag(dragRef.current);
    setOver(boxAt(e.clientX, e.clientY));
  };
  const onUp = async (e: React.PointerEvent) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    setOver(null);
    if (!d || d.pointer !== e.pointerId) return;
    if (!d.moved) return tap(d.kind);
    await drop(d, boxAt(e.clientX, e.clientY));
  };

  const chip = (k: BoardEntry, from: string, depth: number) => (
    <div
      key={`${from}|${k.key}`}
      className={"board-chip" + (k.tucked ? " tucked" : "") + (drag?.armed && drag.kind === k.key && drag.from === from ? " lifted" : "") + (from === ALL && !inAGroup.has(k.key) ? " ungrouped" : "")}
      style={depth ? { marginLeft: `${depth * 0.9}em` } : undefined}
      onPointerDown={(e) => onDown(e, k.key, from)}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => (dragRef.current = null, setDrag(null), setOver(null))}
    >
      {depth > 0 && <span className="sub board-chip-arrow">↳</span>}
      <KindLead icon={k.icon} look={k.look} />
      <span className="board-chip-name">{k.name}{k.note && <span className="sub"> · {k.note}</span>}</span>
      {k.tucked && <span className="sub"> · tucked</span>}
      {s.onNew && !tuckMode && (
        <button className="link board-chip-x" aria-label={`New ${k.name}`} title={`New ${k.name}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => s.onNew!(k.key)}>+</button>
      )}
      {from !== ALL && !tuckMode && (
        <button className="link board-chip-x" aria-label={`Take ${k.name} out of the ${word}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => save(s.removeFrom(items, from, k.key))}>✕</button>
      )}
    </div>
  );

  const newGroup = async () => {
    const name = prompt(`The new ${word}'s name`);
    if (!name) return;
    const done = s.addGroup(items, name);
    if (done.problem) return alert(done.problem);
    await save(done.items);
  };

  const boxes = [{ key: ALL, name: s.allName }, ...s.groups];
  const showing = (key: string) => !hidden.includes(key);
  const shownEntries = s.entries.filter(shown);

  return (
    <div className={"template-board" + (drag?.armed && drag.moved ? " dragging" : "")} ref={boardRef}>
      <p className="sub">{s.hint ?? `Drag one into a ${word} (one can be in several); between ${word}s to move it; back to ${s.allName} to take it out. Tap one to open it.`}</p>
      <div className="buttons board-head">
        <MultiPick options={boxes.map((b) => ({ key: b.key, name: b.name }))} chosen={boxes.map((b) => b.key).filter(showing)} set={(keys) => setHidden(boxes.map((b) => b.key).filter((k) => !keys.includes(k)))} all={`Every ${word}`} none={`(no ${word}s shown)`} label="Show" />
        <button onClick={newGroup}>+ New {word}</button>
        {s.tuck && <label className="choice"><input type="checkbox" checked={tuckMode} onChange={() => setTuckMode(!tuckMode)} /> Choose which to tuck away (tap to tuck or bring back)</label>}
      </div>
      <div className="board-boxes">
        {showing(ALL) && (
          <section className={"board-box board-all" + (over === ALL ? " over" : "") + (folded.includes(ALL) ? " folded" : "")} data-group={ALL}>
            <h4><FoldButton open={!folded.includes(ALL)} onClick={() => fold(ALL)} />{s.allName} <span className="sub">({s.entries.length}{inAGroup.size < s.entries.length ? `, ${s.entries.filter((e) => !inAGroup.has(e.key)).length} in no ${word}` : ""})</span></h4>
            {!folded.includes(ALL) && shownEntries.map((e) => chip(e, ALL, depthIn(e.key, null)))}
            {!folded.includes(ALL) && s.entries.length === 0 && <p className="sub">None yet.</p>}
          </section>
        )}
        {s.groups.filter((g) => showing(g.key)).map((g) => {
          const members = new Set(g.kinds);
          // In list order, so a flavour comes under its parent.
          const inside = shownEntries.filter((e) => members.has(e.key));
          return (
            <section key={g.key} className={"board-box" + (over === g.key ? " over" : "") + (folded.includes(g.key) ? " folded" : "")} data-group={g.key}>
              <h4>
                <FoldButton open={!folded.includes(g.key)} onClick={() => fold(g.key)} />{g.name} <span className="sub">({g.kinds.length})</span>
                <span className="board-box-actions">
                  {s.openGroup && <button className="link" onClick={() => s.openGroup!(g.key)}>Open</button>}
                  {s.renameGroup && <button className="link" onClick={async () => { const name = prompt(`Rename the ${word}`, g.name); if (name) await save(s.renameGroup!(items, g.key, name)); }}>Rename</button>}
                  {s.removeGroup && <button className="link" onClick={() => confirm(`Remove the ${word} ${g.name}? What's in it stays as it is.`) && save(s.removeGroup!(items, g.key))}>Remove</button>}
                </span>
              </h4>
              {!folded.includes(g.key) && g.kinds.length === 0 && <p className="sub">Empty: drag here.</p>}
              {!folded.includes(g.key) && inside.map((e) => chip(e, g.key, depthIn(e.key, members)))}
            </section>
          );
        })}
      </div>
      {/* The thumbnail that moves with the drag: from the moment it's ready on a finger, above it so it shows. */}
      {drag?.armed && (drag.moved || drag.touch) && byKey.get(drag.kind) && (
        <DragThumb x={drag.x} y={drag.y} touch={drag.touch} icon={<KindLead icon={byKey.get(drag.kind)!.icon} look={byKey.get(drag.kind)!.look} />} name={nameOf(drag.kind)} />
      )}
    </div>
  );
}

function FoldButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  return <button className="link board-fold" aria-label={open ? "Fold" : "Unfold"} aria-expanded={open} onClick={onClick}>{open ? "▾" : "▸"}</button>;
}

// What's being dragged, as a small card under (mouse) or above (finger) the pointer: the same on boards
// and diagrams (owner, 12 Dec: "Apply this to diagrams as well").
export function DragThumb({ x, y, touch, icon, name }: { x: number; y: number; touch: boolean; icon?: React.ReactNode; name: string }) {
  return (
    <div className={"drag-thumb" + (touch ? " finger" : "")} style={touch ? { left: x, top: y - 56 } : { left: x + 12, top: y + 12 }}>
      {icon}<span>{name}</span>
    </div>
  );
}

export function scrollParent(el: HTMLElement | null): { scrollBy: (x: number, y: number) => void } {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return window;
}
