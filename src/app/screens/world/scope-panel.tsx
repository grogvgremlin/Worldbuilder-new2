// The Diagram's Out of scope panel (owner, 28 Nov): what the tree or network shown would take but
// isn't in it, at the side, ready to be brought in.
//   - grouped by kind, flavours under their kind, each group folding (Fold all / Open all);
//   - tap to select (several at once), double-tap to open the item;
//   - drag a row (and everything selected with it) onto the diagram, no tap first (owner, 6 Dec: "that
//     should only be needed for several at once"): with a mouse at once; on a touch screen after a short
//     hold, so a quick swipe still scrolls the list; or at once by its handle. On a box, inside it (a tree) or
//     connected to it (a network); elsewhere, in scope at the top (a tree) or into the workspace (a
//     network). A box dragged onto this panel goes out of scope;
//   - a branch isolated (owner, 6 Dec): the rest of its tree listed first, under "In this tree"; brought
//     in, one moves from where it was into the branch;
//   - or select and tap Bring in, which puts them at the top (a tree), in the workspace (a network), or
//     in the group chosen beside it (groups: owner, 30 Nov "Bring in at the top for groups makes no sense").
// Design: design/world-structure.md §3, §5 (views on the same structure). Core: places.ts (a tree's
// scope), network.ts (a network's).
import { useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { Thing } from "../../../items/items";
import { kindTree } from "../../../world/kinds";
import { iconOf } from "../../../world/kinds";
import type { AppData } from "../../app-data";
import { useFoldAll } from "./fold-all";
import { DOUBLE_TAP_MS } from "./gestures";

const HOLD_MS = 350; // on a touch screen, a row held this long is picked up to drag

// On a group view: the groups Bring in can put them in, and which.
export type IntoChoice = { groups: { key: string; name: string }[]; value: string | null; onChange: (key: string) => void };

// "Bring 2 in" with where they go: at the top, the workspace, or a group (chosen if several are shown).
export function BringInButton({ count, network, into, onClick }: { count: number; network: boolean; into?: IntoChoice; onClick: () => void }) {
  const group = into?.groups.find((g) => g.key === into.value);
  return (
    <>
      {into && into.groups.length > 1 && (
        <select value={into.value ?? ""} onChange={(e) => into.onChange(e.target.value)} aria-label="Into which group">
          {into.groups.map((g) => <option key={g.key} value={g.key}>into {g.name}</option>)}
        </select>
      )}
      <button className="primary" onClick={onClick}>{into ? `Bring ${count} into ${group?.name ?? "a group"}` : `Bring ${count} in${network ? " (workspace)" : " (at the top)"}`}</button>
    </>
  );
}

export function ScopePanel({ data, world, things, inTree = [], network, into, selected, onSelect, onOpen, onBringIn, onCarry }: {
  data: AppData;
  world: string;
  things: Thing[];
  inTree?: Thing[]; // a branch isolated: the rest of its tree
  network: boolean;
  into?: IntoChoice;
  selected: string[];
  onSelect: (keys: string[]) => void;
  onOpen: (key: string) => void;
  onBringIn: (keys: string[]) => void;
  onCarry: (keys: string[], e: ReactPointerEvent, holdMs?: number) => void; // a drag begins (after a hold, on touch)
}) {
  const folds = useFoldAll();
  const lastTap = useRef<{ key: string; time: number } | null>(null);
  // Each item under its first kind; kinds in the world's order, flavours after their kind.
  const groups = kindTree(data.items, world)
    .map(({ kind, depth }) => ({ id: kind.key, title: `${kind.icon ?? ""} ${kind.name}`, depth, list: things.filter((t) => t.kinds[0] === kind.key) }))
    .concat([{ id: "none", title: "No item template", depth: 0, list: things.filter((t) => t.kinds.length === 0) }])
    .filter((g) => g.list.length > 0);
  const tap = (key: string) => {
    const before = lastTap.current;
    if (before && before.key === key && Date.now() - before.time < DOUBLE_TAP_MS) {
      lastTap.current = null;
      return onOpen(key);
    }
    lastTap.current = { key, time: Date.now() };
    onSelect(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);
  };
  const chosen = selected.filter((k) => things.some((t) => t.key === k) || inTree.some((t) => t.key === k));
  const row = (t: Thing) => (
    <li key={t.key}>
      <div className="scope-line">
        <button className={"area-row scope-row" + (selected.includes(t.key) ? " on" : "")} onClick={() => tap(t.key)} onPointerDown={(e) => onCarry(selected.includes(t.key) ? chosen : [t.key], e, e.pointerType === "mouse" ? 0 : HOLD_MS)}>
          {iconOf(data.items, t)} {t.name}
        </button>
        {/* A handle to drag by, so the list still scrolls on a phone. */}
        <span className="drag-handle" aria-label="Drag onto the diagram" onPointerDown={(e) => onCarry(selected.includes(t.key) ? chosen : [t.key], e)}>⠿</span>
      </div>
    </li>
  );
  return (
    <aside className="area-list scope-panel">
      <div className="sub menu-heading">Out of scope ({things.length + inTree.length}) · drag onto the diagram, or select and Bring in</div>
      <div className="sub">{folds.controls}</div>
      <PickBar shown={chosen.length > 0} picked={chosen} onOpen={onOpen} onClear={() => onSelect([])}>
        <BringInButton count={chosen.length} network={network} into={into} onClick={() => onBringIn(chosen)} />
      </PickBar>
      {inTree.length > 0 && (
        <details key={`in-tree|${folds.epoch}`} open={folds.openFor(true)}>
          <summary className="sub menu-heading">In this tree, outside the branch ({inTree.length})</summary>
          <ul className="plain">{inTree.map(row)}</ul>
        </details>
      )}
      {things.length === 0 && inTree.length === 0 && <p className="sub">Nothing: everything it would take is in scope. Drag a box here to take it out.</p>}
      {groups.map((g) => (
        <details key={`${g.id}|${folds.epoch}`} open={folds.openFor(true)} style={{ marginLeft: g.depth * 10 }}>
          <summary className="sub menu-heading">{g.title} ({g.list.length})</summary>
          <ul className="plain">{g.list.map(row)}</ul>
        </details>
      ))}
    </aside>
  );
}

// The buttons for what's picked in one list (owner, 6 Dec: "can't open an item by double tap or
// click"): their room is kept while nothing is picked, so a first tap doesn't move the rows down under
// the second; Open when one is picked.
export function PickBar({ shown, picked, onOpen, onClear, children }: { shown: boolean; picked: string[]; onOpen: (key: string) => void; onClear: () => void; children: ReactNode }) {
  return (
    <div className={"buttons pick-bar" + (shown ? "" : " idle")} aria-hidden={!shown}>
      <button className={picked.length === 1 ? "" : "slot"} onClick={() => picked.length === 1 && onOpen(picked[0])}>Open</button>
      {children}
      <button onClick={onClear}>Clear</button>
    </div>
  );
}
