// Kinds → Item templates → Board (owner, 11 Dec): "a quick way of creating a group of templates of the
// same sort to broadly categorise them, and to be able to drag and drop them into those groups. Groups
// on a diagram like view would be helpful - the current set up isn't great when you've got a lot of
// templates. templates may be part of more than 1 group and parents should ask if their children should
// be added"; tucked templates (generic parents) left out unless asked.
// Boxes: All templates (the tree, flavours indented), then each group. Drag a template from All into a
// group to add it (a parent asks about its flavours); from one group to another to move it; from a group
// back to All to take it out. Tap to open its card. Dragging is by pointer, not the browser's drag and
// drop (which iOS Safari doesn't give a web page): with a mouse at once; with a finger, hold a moment
// first, so a swipe still scrolls the page.
// Core: src/world/kind-groups.ts.

import { useEffect, useRef, useState } from "react";
import type { Item, ThingKind } from "../../../items/items";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { kindLine, kindTree } from "../../../world/kinds";
import { addKindGroup, addToKindGroup, flavoursInOrder, kindGroupsOf, moveToKindGroup, removeFromKindGroup, removeKindGroup, renameKindGroup, setTucked } from "../../../world/kind-groups";

const ALL = "__all__";
type Drag = { kind: string; from: string; x: number; y: number; moved: boolean; armed: boolean; pointer: number };
const HOLD_MS = 300;

export function TemplateBoard({ data, nav, world, save, showTucked }: { data: AppData; nav: Nav; world: string; save: (items: Item[]) => Promise<unknown>; showTucked: boolean }) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [tuckMode, setTuckMode] = useState(false);
  const dragRef = useRef<Drag | null>(null);
  // While a finger drags, the page mustn't scroll under it.
  useEffect(() => {
    const stop = (e: TouchEvent) => dragRef.current?.armed && e.preventDefault();
    document.addEventListener("touchmove", stop, { passive: false });
    return () => document.removeEventListener("touchmove", stop);
  }, []);
  const tree = kindTree(data.items, world);
  const byKey = new Map(tree.map((t) => [t.kind.key, t.kind]));
  const groups = kindGroupsOf(data.items, world);
  const shown = (k: ThingKind) => showTucked || tuckMode || !k.tucked;
  const inAGroup = new Set(groups.flatMap((g) => g.kinds));
  const nameOf = (key: string) => byKey.get(key)?.name ?? key;

  // Near the top or bottom edge while dragging, the page scrolls (a group may be off screen).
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

  // Which box is under a point: its data-group.
  const boxAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest("[data-group]") as HTMLElement | null)?.dataset.group ?? null;

  const drop = async (d: Drag, to: string | null) => {
    if (!to || to === d.from) return;
    if (to === ALL) return d.from !== ALL && save(removeFromKindGroup(data.items, world, d.from, d.kind));
    const target = groups.find((g) => g.key === to);
    const below = flavoursInOrder(data.items, world, d.kind).filter((k) => !target?.kinds.includes(k.key));
    const more = below.length && confirm(`Add ${nameOf(d.kind)}'s flavours to ${target?.name} too (${below.map((k) => k.name).join(", ")})?`) ? below.map((k) => k.key) : [];
    if (d.from === ALL) return save(addToKindGroup(data.items, world, to, [d.kind, ...more]));
    return save(moveToKindGroup(data.items, world, d.from, to, d.kind, more));
  };

  const tap = (kind: string) => (tuckMode ? save(setTucked(data.items, kind, !byKey.get(kind)?.tucked)) : nav.open({ name: "thing-kind", key: kind }));

  const onDown = (e: React.PointerEvent, kind: string, from: string) => {
    if (e.button !== 0) return;
    const mouse = e.pointerType === "mouse";
    if (mouse) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const d = { kind, from, x: e.clientX, y: e.clientY, moved: false, armed: mouse, pointer: e.pointerId };
    dragRef.current = d;
    setDrag(d);
    if (!mouse) setTimeout(() => {
      const now = dragRef.current;
      if (now && now.pointer === d.pointer && !now.moved) (dragRef.current = { ...now, armed: true }, setDrag(dragRef.current));
    }, HOLD_MS);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || d.pointer !== e.pointerId) return;
    const far = Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8;
    // A finger moving before the hold: a scroll, not a drag.
    if (!d.armed) return far ? (dragRef.current = null, setDrag(null)) : undefined;
    const moved = d.moved || far;
    const next = { ...d, x: e.clientX, y: e.clientY, moved };
    if (!moved) return;
    dragRef.current = next;
    setDrag(next);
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

  const chip = (k: ThingKind, from: string, depth = 0) => (
    <div
      key={`${from}|${k.key}`}
      className={"board-chip" + (k.tucked ? " tucked" : "") + (drag?.armed && drag.kind === k.key && drag.from === from ? " lifted" : "") + (from === ALL && !inAGroup.has(k.key) ? " ungrouped" : "")}
      style={depth ? { marginLeft: `${depth * 0.9}em` } : undefined}
      onPointerDown={(e) => onDown(e, k.key, from)}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => (dragRef.current = null, setDrag(null), setOver(null))}
    >
      <span className="kind-lead">{k.icon ?? "•"}</span>
      <span className="board-chip-name">{k.name}</span>
      {k.tucked && <span className="sub"> · tucked</span>}
      {!tuckMode && (
        <button className="link board-chip-x" aria-label={`New ${k.name}`} title={`New ${k.name}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => nav.open({ name: "new-item", world, kind: k.key, title: `A new ${k.name}` })}>+</button>
      )}
      {from !== ALL && !tuckMode && (
        <button className="link board-chip-x" aria-label={`Take ${k.name} out of the group`} onPointerDown={(e) => e.stopPropagation()} onClick={() => save(removeFromKindGroup(data.items, world, from, k.key))}>✕</button>
      )}
    </div>
  );

  const newGroup = async () => {
    const name = prompt("The new group's name (e.g. Settlements)");
    if (!name) return;
    const done = addKindGroup(data.items, world, name);
    if (done.problem) return alert(done.problem);
    await save(done.items);
  };

  return (
    <div className="template-board" ref={boardRef}>
      <p className="sub">Drag a template into a group (a template can be in several); between groups to move it; back to All templates to take it out. Tap one to open it.</p>
      <div className="buttons">
        <button onClick={newGroup}>+ New group</button>
        <label className="choice"><input type="checkbox" checked={tuckMode} onChange={() => setTuckMode(!tuckMode)} /> Choose which to tuck away (tap to tuck or bring back)</label>
      </div>
      <div className="board-boxes">
        <section className={"board-box board-all" + (over === ALL ? " over" : "")} data-group={ALL}>
          <h4>All templates <span className="sub">({tree.length}{inAGroup.size < tree.length ? `, ${tree.length - inAGroup.size} in no group` : ""})</span></h4>
          {/* Indented by the parents shown: a tucked parent's flavours move up under the next one shown. */}
          {tree.filter((t) => shown(t.kind)).map((t) => chip(t.kind, ALL, kindLine(data.items, world, t.kind.key).slice(1).filter(shown).length))}
        </section>
        {groups.map((g) => (
          <section key={g.key} className={"board-box" + (over === g.key ? " over" : "")} data-group={g.key}>
            <h4>
              {g.name} <span className="sub">({g.kinds.length})</span>
              <span className="board-box-actions">
                <button className="link" onClick={async () => { const name = prompt("Rename the group", g.name); if (name) await save(renameKindGroup(data.items, world, g.key, name)); }}>Rename</button>
                <button className="link" onClick={() => confirm(`Remove the group ${g.name}? Its templates stay as they are.`) && save(removeKindGroup(data.items, world, g.key))}>Remove</button>
              </span>
            </h4>
            {g.kinds.length === 0 && <p className="sub">Empty: drag templates here.</p>}
            {g.kinds.map((key) => byKey.get(key)).filter((k): k is ThingKind => !!k && shown(k)).map((k) => chip(k, g.key))}
          </section>
        ))}
      </div>
      {drag?.moved && <div className="board-ghost" style={{ left: drag.x + 8, top: drag.y + 8 }}>{nameOf(drag.kind)}</div>}
    </div>
  );
}

// The element that scrolls the board: the nearest parent that scrolls, else the page.
function scrollParent(el: HTMLElement | null): { scrollBy: (x: number, y: number) => void } {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return window;
}
