// Drag to reorder a list (owner's parked list, 1 Dec: "drag-and-drop ordering of kinds and link kinds
// (arrows work now)"). Each row carries a handle (⠿): press it and drag, with a finger or a mouse, and
// the row lands where it's let go among its own list (its siblings: flavours stay under their parent).
// The handle takes the pointer at once (touch-action: none), so a drag from it never scrolls the page;
// anywhere else on the row still scrolls, taps and swipes as before. Pointer events, not the browser's
// drag and drop, which iOS Safari doesn't give a web page (as board.tsx).
// Rows are found by `data-order-key`; the row under the pointer is outlined above or below where it
// would land.
import { useEffect, useRef, useState } from "react";
import { scrollParent } from "./board";

type Drag = { key: string; siblings: string[]; pointer: number; el: HTMLElement; y: number; over?: { key: string; after: boolean } };

// `onDrop(key, to)`: `to` is the row's index among its siblings once moved.
export function useDragOrder(onDrop: (key: string, to: number) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const ref = useRef<Drag | null>(null);
  const set = (d: Drag | null) => ((ref.current = d), setDrag(d));
  const held = !!drag;

  // Near the top or bottom of the screen the page scrolls on its own, as on the board (a long list).
  useEffect(() => {
    if (!held) return;
    const tick = setInterval(() => {
      const d = ref.current;
      if (!d) return;
      const edge = 120; // clear of the app's header and tab bar
      const by = d.y < edge ? -14 : d.y > window.innerHeight - edge ? 14 : 0;
      if (!by) return;
      scrollParent(d.el).scrollBy(0, by);
      const over = overAt(d, d.y);
      if (over?.key !== d.over?.key || over?.after !== d.over?.after) set({ ...d, over });
    }, 30);
    return () => clearInterval(tick);
  }, [held]);

  // The sibling row nearest the pointer, and which half of it.
  const overAt = (d: Drag, y: number): Drag["over"] => {
    let best: { key: string; after: boolean; gap: number } | undefined;
    for (const el of document.querySelectorAll<HTMLElement>("[data-order-key]")) {
      const key = el.dataset.orderKey!;
      if (!d.siblings.includes(key)) continue;
      const box = el.getBoundingClientRect();
      const mid = box.top + box.height / 2;
      const gap = y < box.top ? box.top - y : y > box.bottom ? y - box.bottom : 0;
      if (!best || gap < best.gap) best = { key, after: y > mid, gap };
    }
    return best && { key: best.key, after: best.after };
  };

  // Where it lands: its index among the siblings, once taken out and put back.
  const landing = (d: Drag): number | undefined => {
    if (!d.over) return undefined;
    const rest = d.siblings.filter((k) => k !== d.key);
    const at = rest.indexOf(d.over.key);
    if (at < 0) return d.siblings.indexOf(d.key); // over itself: stays
    return at + (d.over.after ? 1 : 0);
  };

  const handle = (key: string, siblings: string[]) => ({
    className: "drag-handle",
    "aria-label": "Drag to reorder",
    title: "Drag to reorder",
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      set({ key, siblings, pointer: e.pointerId, el: e.currentTarget as HTMLElement, y: e.clientY });
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = ref.current;
      if (!d || d.pointer !== e.pointerId) return;
      const over = overAt(d, e.clientY);
      ref.current = { ...d, y: e.clientY };
      if (over?.key !== d.over?.key || over?.after !== d.over?.after) set({ ...ref.current, over });
    },
    onPointerUp: (e: React.PointerEvent) => {
      const d = ref.current;
      set(null);
      if (!d || d.pointer !== e.pointerId) return;
      const to = landing(d);
      if (to !== undefined && to !== d.siblings.indexOf(d.key)) onDrop(d.key, to);
    },
    onPointerCancel: () => set(null),
  });

  // A row's look while dragging: the one held, and where it would land.
  const rowClass = (key: string): string => {
    if (!drag) return "";
    if (drag.key === key) return " drag-held";
    if (drag.over?.key === key) return drag.over.after ? " drop-after" : " drop-before";
    return "";
  };

  return { handle, rowClass };
}

// The handle itself.
export function DragHandle(props: ReturnType<ReturnType<typeof useDragOrder>["handle"]>) {
  return <span role="button" {...props}>⠿</span>;
}
