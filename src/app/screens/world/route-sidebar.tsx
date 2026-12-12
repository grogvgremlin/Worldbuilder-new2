// The route laid out beside a local diagram (owner, 12 Dec: "laying an already constructed route out in a
// sidebar and being able to drag new items in and drag and drop the order"): the places in order; drag one
// up or down (or ↑ ↓), ✕ to take it off; a box dragged here from the diagram (or tapped) joins the end.
// Used by TreeDiagram's local mode (EventDiagramScreen).
import { useState } from "react";
import type { AppData } from "../../app-data";
import { thingsIn } from "../../../world/world";

export function RouteSidebar({ data, world, places, set, use }: { data: AppData; world: string; places: string[]; set: (places: string[]) => void; use: () => void }) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const nameOf = (key: string) => thingsIn(data.items, world).find((t) => t.key === key)?.name ?? key;
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= places.length) return;
    const next = [...places];
    const [p] = next.splice(from, 1);
    next.splice(to, 0, p);
    set(next);
  };
  return (
    <aside className="route-sidebar">
      <h3>The route ({places.length})</h3>
      <p className="sub">Drag boxes here from the diagram, or tap them in order. Drag a place to change the order.</p>
      <ol className="route-sidebar-list">
        {places.map((key, n) => (
          <li key={`${key}|${n}`} draggable className={[dragging === n ? "dragging" : "", over === n && dragging !== n ? "drop-here" : ""].join(" ")}
            onDragStart={(e) => (setDragging(n), e.dataTransfer.setData("text/plain", String(n)))}
            onDragOver={(e) => (e.preventDefault(), setOver(n))}
            onDragLeave={() => setOver((o) => (o === n ? null : o))}
            onDrop={(e) => (e.preventDefault(), dragging !== null && move(dragging, n), setDragging(null), setOver(null))}
            onDragEnd={() => (setDragging(null), setOver(null))}>
            <span className="drag-grip" aria-hidden>⠿</span><span className="route-sidebar-name">{n + 1}. {nameOf(key)}</span>
            <span className="order-arrows">
              <button className="link" aria-label={`Move ${nameOf(key)} up`} disabled={n === 0} onClick={() => move(n, n - 1)}>↑</button>
              <button className="link" aria-label={`Move ${nameOf(key)} down`} disabled={n === places.length - 1} onClick={() => move(n, n + 1)}>↓</button>
              <button className="link" aria-label={`Take ${nameOf(key)} off the route`} onClick={() => set(places.filter((_, i) => i !== n))}>✕</button>
            </span>
          </li>
        ))}
      </ol>
      {places.length === 0 && <p className="sub route-sidebar-empty">Nothing yet.</p>}
      <div className="buttons"><button className="primary" disabled={places.length < 2} onClick={use}>Use as the route</button></div>
    </aside>
  );
}
