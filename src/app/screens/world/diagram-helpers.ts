// Small helpers for the Diagram (TreeDiagram.tsx): the view's pan and zoom, points, how far Explode
// spreads a view, the box within reach of a finger, and text clipped to fit. Moved out of TreeDiagram.tsx
// (clean-up, 12 Dec), word for word.

import type { Item } from "../../../items/items";
import type { Outline } from "../../../world/outlines";
import { NODE_W, type Box } from "../../../world/diagram";
import { plainLinks } from "../../../world/links";
import { sittersOnStretch } from "../../../world/positions";

export type View = { k: number; tx: number; ty: number };
export type Point = { x: number; y: number };

// How far Explode spreads a view: enough that each stretch's dots and names fit between its boxes, and
// never less than half again.
export function explodeFactor(items: Item[], world: string, boxes: Box[], sitters: boolean): number {
  const at = new Map(boxes.map((b) => [b.key, b]));
  let factor = 1.6;
  for (const l of plainLinks(items, world)) {
    const a = at.get(l.from);
    const b = at.get(l.to);
    if (!a || !b) continue;
    const have = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    const dots = sitters && (l.partOf?.length || l.asThing || l.along?.length) ? sittersOnStretch(items, world, l).length : 0;
    factor = Math.max(factor, (NODE_W + 40 + dots * 90) / have);
  }
  return Math.min(factor, 5);
}

// Within reach of a finger: the nearest box (or tab) whose edge is within `slack` of the point.
export function nearest(rects: { key: string; x: number; y: number; w: number; h: number }[], p: Point, slack: number): { key: string } | undefined {
  let best: { key: string; d: number } | undefined;
  for (const r of rects) {
    const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
    const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
    const d = Math.hypot(dx, dy);
    if (d <= slack && (!best || d < best.d)) best = { key: r.key, d };
  }
  return best;
}

export const FINGER = 16; // screen px a touch may land off a box and still take it
export const TAB_H = 26; // a group's name tab

export function outlineId(o: Outline): string {
  return `${o.by}|${o.tree ?? ""}|${o.thing.key}`;
}

export function clip(text: string, most: number): string {
  return [...text].length > most ? [...text].slice(0, most - 1).join("") + "…" : text;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function middle(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function clamp(n: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, n));
}
