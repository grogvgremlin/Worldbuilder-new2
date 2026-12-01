// Links drawn on the Diagram (owner, 27 Nov):
//   - a line between the two ends, in its link kind's colour and line (or the link's own);
//   - one-way links carry an arrow at the middle, pointing from → to;
//   - several links between the same two items are spread apart, so each can be tapped;
//   - a "Links" set in the shared filter menu and side list: a row per plain link kind.
// Tap a line to select the link; double-tap to open its card. The selection bar for a link: open
// it, swap its ends, remove it.
// Design: design/world-structure.md §3 (topics are display groupings of link kinds, toggled like map
// layers); spec/authoring/authoring-v2.md §1. Core: src/world/links.ts.
import type { Item, Link, Thing } from "../../../items/items";
import { addLinksTo, containersFitting, containLinksIn, holderKindsFor, holdsAll, linkKindStyle, linkStyle, linkTitle, removeLink, swapEnds, type LinkStyle } from "../../../world/links";
import type { Nav } from "../../App";
import { whenMade } from "./pending";
import { thingKindsIn } from "../../../world/world";
import { useState } from "react";
import type { OverlayRow, OverlaySet } from "./overlays";
import type { AppData } from "../../app-data";
import { linkKindsOf } from "../../../world/kinds";

type Point = { x: number; y: number };
export type LinkLine = { link: Link; a: Point; b: Point; style: LinkStyle; via?: boolean; bow?: Point; curve: number };
type Rect = { x: number; y: number; w: number; h: number };
export type EndAt = (thing: string, other: string) => { p: Point; via?: boolean; bow?: Point; rect?: Rect } | null;

// Where the line from a box's middle towards a point leaves the box (owner, 1 Dec: ends move freely
// round the edge rather than snapping to the middle of a side).
function edgePoint(r: Rect, towards: Point): Point {
  const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  const dx = towards.x - c.x;
  const dy = towards.y - c.y;
  if (!dx && !dy) return c;
  const scale = Math.min(dx ? r.w / 2 / Math.abs(dx) : Infinity, dy ? r.h / 2 / Math.abs(dy) : Infinity);
  return { x: c.x + dx * scale, y: c.y + dy * scale };
}
const middle = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

export const LINKS_SET = "links";
export const linkRowId = (linkKind: string) => `link|${linkKind}`;

// The Links set for the filter menu and side list: each plain link kind that has links.
export function linkSet(items: Item[], world: string, on: boolean, isOn: (linkKind: string) => boolean): OverlaySet {
  const used = new Set(items.filter((i): i is Link => i.kind === "link" && i.world === world).map((l) => l.linkKind));
  const rows: OverlayRow[] = linkKindsOf(items, world)
    .filter((k) => k.hierarchy === "none" && used.has(k.key))
    .map((k) => {
      const style = linkKindStyle(items, world, k);
      return { id: linkRowId(k.key), name: k.name, key: k.key, opens: "link-kind", depth: 0, on: on && isOn(k.key), colour: style.colour, line: style.line };
    });
  return { id: LINKS_SET, title: "Connectors", on, rows };
}

// Lines for links whose two ends have a position (`at` gives one, or null), in the link kinds shown.
// `at` is given each end and the other end, so a box can offer the side facing it.
// Each line's ends and shape come from its link kind, or the link's own (owner, 1 Dec): ends anywhere
// on the edge, or the middle of a side; curved (a gentle bow), or straight.
export function linkLines(items: Item[], world: string, links: Link[], at: EndAt): LinkLine[] {
  const out: LinkLine[] = [];
  for (const link of links) {
    const a = at(link.from, link.to);
    const b = at(link.to, link.from);
    if (!a || !b) continue;
    if (a.p.x === b.p.x && a.p.y === b.p.y) continue; // both ends inside one folded box
    const style = linkStyle(items, world, link);
    const edge = style.ends === "edge" && a.rect && b.rect;
    const pa = edge ? edgePoint(a.rect!, middle(b.rect!)) : a.p;
    const pb = edge ? edgePoint(b.rect!, middle(a.rect!)) : b.p;
    const length = Math.hypot(pb.x - pa.x, pb.y - pa.y);
    const curve = style.curve === "curved" ? Math.min(40, length * 0.1) : 0;
    out.push({ link, a: pa, b: pb, style, via: a.via || b.via, bow: edge ? undefined : a.bow ?? b.bow, curve });
  }
  return out;
}

// Each line's curve as drawn: spread from others between the same two items, plus its own bow.
export function lineShapes(lines: LinkLine[], k: number, gap = 10, bulge?: Point): Map<LinkLine, { control: Point; point: Point; tangent: Point }> {
  const pairs = new Map<string, LinkLine[]>();
  for (const l of lines) {
    const id = [l.link.from, l.link.to].sort().join("|");
    pairs.set(id, [...(pairs.get(id) ?? []), l]);
  }
  const out = new Map<LinkLine, { control: Point; point: Point; tangent: Point }>();
  for (const l of lines) {
    const group = pairs.get([l.link.from, l.link.to].sort().join("|"))!;
    // Spread across the pair, measured the same way round for every link in it.
    const flip = l.link.from > l.link.to ? -1 : 1;
    const offset = ((group.indexOf(l) - (group.length - 1) / 2) * gap * flip) / k + (l.curve * flip) / 2;
    out.set(l, bend(l.a, l.b, offset, bulge ?? l.bow));
  }
  return out;
}

// The lines as SVG. `k` is the zoom (lines keep their width on screen); `gap` is the spread between
// links that share their ends; `bulge` bows every line out that way (the Diagram: boxes in one column
// would hide a straight line, so it bows out to the side).
// A place sitting on a stretch, drawn on its line (owner, 1 Dec): at its share of the way from the
// link's from end, or (no share derived) hollow, spread evenly. Tap and double-tap as a box.
// Or, for a world item shown as a thumbnail (owner, 1 Dec), the dot stays and a thin line runs from it
// to a small box at `thumb` (an offset from the dot; tap, double-tap, and drag in Arrange).
export type Mark = { key: string; label: string; share?: number; hollow?: boolean; selected: boolean; thumb?: { x: number; y: number } };
export const THUMB_W = 120;
export const THUMB_H = 30;

// Where each mark on a line is drawn (the same curves as LinkLines), with the line's direction there.
export function markPoints(lines: LinkLine[], marks: Map<string, Mark[]>, k: number, gap = 10, bulge?: Point): { line: LinkLine; mark: Mark; p: Point; normal: Point }[] {
  const shapes = lineShapes(lines, k, gap, bulge);
  return lines.flatMap((l) => {
    const all = marks.get(l.link.key) ?? [];
    if (!all.length) return [];
    const mid = shapes.get(l)!;
    const loose = all.filter((x) => x.share === undefined);
    const length = Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y) || 1;
    const normal = { x: -(l.b.y - l.a.y) / length, y: (l.b.x - l.a.x) / length };
    return all.map((m) => ({ line: l, mark: m, normal, p: onCurve(l.a, mid.control, l.b, m.share ?? (loose.indexOf(m) + 1) / (loose.length + 1)) }));
  });
}

export function LinkLines({ lines, k, picked, gap = 10, bulge }: { lines: LinkLine[]; k: number; picked: string[]; gap?: number; bulge?: Point }) {
  const shapes = lineShapes(lines, k, gap, bulge);
  return (
    <g className="link-lines">
      {lines.map((l) => {
        const mid = shapes.get(l)!;
        const d = `M${l.a.x} ${l.a.y} Q${mid.control.x} ${mid.control.y} ${l.b.x} ${l.b.y}`;
        const dash = l.style.line === "dashed" ? `${8 / k} ${5 / k}` : l.style.line === "dotted" ? `${1.5 / k} ${4 / k}` : undefined;
        const isPicked = picked.includes(l.link.key);
        return (
          <g key={l.link.key} data-link={l.link.key} className={"link-line" + (isPicked ? " picked" : "") + (l.via ? " via" : "")} style={{ color: l.style.colour }}>
            <path className="link-hit" d={d} style={{ strokeWidth: 16 / k }} />
            <path className="link-stroke" d={d} style={{ strokeWidth: (isPicked ? 4 : 2.2) / k, strokeDasharray: dash }} />
            {l.style.arrow && <Arrow at={mid.point} towards={mid.tangent} k={k} />}
          </g>
        );
      })}
    </g>
  );
}

// The places on the lines, drawn above the boxes so a box never hides one: the same curves as LinkLines.
export function SitterMarks({ lines, marks, k, gap = 10, bulge }: { lines: LinkLine[]; marks: Map<string, Mark[]>; k: number; gap?: number; bulge?: Point }) {
  const all = markPoints(lines, marks, k, gap, bulge);
  // Names alternate below and above the line, in order along it, so near ones don't overlap.
  const below = (x: (typeof all)[number]) => all.filter((y) => y.line === x.line).sort((a, b) => a.p.x - b.p.x || a.p.y - b.p.y).indexOf(x) % 2 === 0;
  return (
    <g className="sitter-marks">
      {all.map((x) => {
        const { line, mark: m, p } = x;
        const cls = "sitter-mark" + (m.hollow || m.share === undefined ? " hollow" : "") + (m.selected ? " selected" : "");
        return (
          <g key={`${line.link.key}|${m.key}`} style={{ color: line.style.colour }}>
            {m.thumb && <line className="sitter-leader" x1={p.x} y1={p.y} x2={p.x + m.thumb.x} y2={p.y + m.thumb.y} style={{ strokeWidth: 1 / k }} />}
            <g data-sitter={m.key} className={cls} transform={`translate(${p.x} ${p.y})`}>
              <circle className="sitter-hit" r={14 / k} />
              <circle className="sitter-dot" r={6 / k} />
              {!m.thumb && <text y={(below(x) ? 20 : -11) / k} style={{ fontSize: 11 / k }}>{m.label}</text>}
            </g>
          </g>
        );
      })}
      {/* Thumbnails last, so no dot sits over one. */}
      {all.filter((x) => x.mark.thumb).map(({ line, mark: m, p }) => (
        <g key={`thumb|${line.link.key}|${m.key}`} data-sitter={m.key} data-thumb={m.key} className={"diagram-node sitter-thumb" + (m.selected ? " selected" : "")} style={{ color: line.style.colour }} transform={`translate(${p.x + m.thumb!.x - THUMB_W / 2} ${p.y + m.thumb!.y - THUMB_H / 2})`}>
          <rect width={THUMB_W} height={THUMB_H} rx={7} />
          <text x={8} y={THUMB_H / 2 + 4} style={{ fontSize: 12 }}>{m.label}</text>
        </g>
      ))}
    </g>
  );
}

// A quadratic curve bowed sideways by `offset`: its control point, the point halfway along, and the
// direction there (for the arrow).
function bend(a: Point, b: Point, offset: number, bulge?: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const normal = { x: -dy / length, y: dx / length };
  const out = bulge ? 40 + length * 0.3 + offset * 3 : 0; // links between one pair: each further out
  const side = bulge ? { x: bulge.x * out, y: bulge.y * out } : { x: normal.x * offset * 2, y: normal.y * offset * 2 };
  const control = { x: (a.x + b.x) / 2 + side.x, y: (a.y + b.y) / 2 + side.y };
  const point = { x: 0.25 * a.x + 0.5 * control.x + 0.25 * b.x, y: 0.25 * a.y + 0.5 * control.y + 0.25 * b.y };
  return { control, point, tangent: { x: dx / length, y: dy / length } };
}

// A point on the quadratic curve a → b (control c), t from 0 at a to 1 at b.
function onCurve(a: Point, c: Point, b: Point, t: number): Point {
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
}

function Arrow({ at, towards, k }: { at: Point; towards: Point; k: number }) {
  const size = 7 / k;
  const back = { x: at.x - towards.x * size, y: at.y - towards.y * size };
  const side = { x: -towards.y * size * 0.6, y: towards.x * size * 0.6 };
  const tip = { x: at.x + towards.x * size, y: at.y + towards.y * size };
  return <polygon className="link-arrow" points={`${tip.x},${tip.y} ${back.x + side.x},${back.y + side.y} ${back.x - side.x},${back.y - side.y}`} />;
}

// The selection bar for picked links (owner, 28 Nov: several, as items): one link: its title, Open,
// Swap ends (one way), Remove; several: how many. Either: Link container… (put them in one, or a new
// one) and Clear.
export function LinkBar({ data, world, linkKeys, onOpen, onContainer, apply, onClose }: { data: AppData; world: string; linkKeys: string[]; onOpen: (key: string) => void; onContainer: () => void; apply: (items: Item[]) => Promise<void>; onClose: () => void }) {
  const links = linkKeys.map((k) => data.items.find((i): i is Link => i.kind === "link" && i.key === k)).filter((l): l is Link => !!l);
  if (links.length === 0) return null;
  const one = links.length === 1 ? links[0] : null;
  const oneWay = one && data.items.some((i) => i.kind === "link-kind" && i.key === one.linkKind && i.direction === "one-way");
  return (
    <>
      <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
      <div className="title">{one ? linkTitle(data.items, one) : `${links.length} connectors selected`}</div>
      <div className="selection-buttons">
        {one && <button className="primary" onClick={() => onOpen(one.key)}>Open</button>}
        <button className={one ? "" : "primary"} onClick={onContainer}>Link container…</button>
        {oneWay && (
          <button onClick={async () => {
            const result = swapEnds(data.items, world, one!.key);
            if (result.problem) return alert(result.problem);
            await apply(result.items);
          }}>⇄ Swap ends</button>
        )}
        {one && <button onClick={async () => (await apply(removeLink(data.items, one.key)), onClose())}>Remove</button>}
      </div>
    </>
  );
}

// Put the selected links in a link container (owner, 28 Nov): one they all fit, or a new item of a
// kind, pre-filled with a kind that can hold them; if no link container kind holds them in that kind
// of item yet, one is made to fit ("made of road", held by that kind) and said so.
export function LinkContainerPopup({ data, nav, world, linkKeys, apply, onClose }: { data: AppData; nav: Nav; world: string; linkKeys: string[]; apply: (items: Item[]) => Promise<void>; onClose: () => void }) {
  const kinds = thingKindsIn(data.items, world);
  const linkKinds = [...new Set(linkKeys.map((k) => data.items.find((i): i is Link => i.kind === "link" && i.key === k)?.linkKind).filter((k): k is string => !!k))];
  const holders = [...new Set(linkKinds.flatMap((lk) => holderKindsFor(data.items, world, lk)))];
  const [kind, setKind] = useState(holders[0] ?? kinds[0]?.key ?? "");
  const fitting = containersFitting(data.items, world, linkKeys);
  const run = async (result: { items: Item[]; problems: string[] }) => {
    await apply(result.items);
    if (result.problems.length) alert(`Not done:\n${result.problems.join("\n")}`);
    onClose();
  };
  const willMake = kind && !holdsAll(data.items, world, linkKeys, kind);
  return (
    <div className="popup-back" onClick={onClose}>
      <div className="popup" onClick={(e) => e.stopPropagation()}>
        <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
        <h2>{linkKeys.length} connector{linkKeys.length === 1 ? "" : "s"} into a link container</h2>
        {fitting.length > 0 && (
          <label className="stack">
            <span className="sub">Into one they all fit</span>
            <select value="" onChange={(e) => e.target.value && run(addLinksTo(data.items, linkKeys, e.target.value))}>
              <option value="">Choose…</option>
              {fitting.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
            </select>
          </label>
        )}
        <span className="sub">A new one, made through its card</span>
        <div className="inline-add">
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {kinds.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
          </select>
          <button className="primary" disabled={!kind} onClick={() => {
            const keys = linkKeys;
            onClose();
            nav.open({ name: "new-item", world, kind, title: "A new link container", token: whenMade((items, key) => containLinksIn(items, world, keys, key)) });
          }}>+ New…</button>
        </div>
        {willMake && <p className="sub">No link container kind holds these in a {kinds.find((k) => k.key === kind)?.name} yet: one is made to fit ("made of {linkKinds.map((k) => data.items.find((i) => i.key === k)?.name).join(" and ")}"), to change under Kinds → Containers.</p>}
      </div>
    </div>
  );
}

// --- Link containers (owner, 27 Nov: "I don't see the containers of stretches on the diagram or map …
// this isn't explicitly about roads … it's about link containers") --------------------------------
// A world item made of links (its links are `partOf` it: a road, a river, a border, a trade route,
// whatever the world has) drawn as a wide band in its colour under its links, its name along the
// middle one; a "Made of links" set in the same filter menu and side list, a row per item.

export const LINK_CONTAINERS_SET = "link-containers";
export const containerRowId = (container: string) => `link-container|${container}`;
export const CONTAINER_COLOURS = ["#8a6d3b", "#3b6d8a", "#6d8a3b", "#8a3b6d"];

export type ContainerBand = { container: Thing; colour: string; links: { a: Point; b: Point; control?: Point }[] };

// The world items that links are part of, in name order.
export function linkContainersIn(items: Item[], world: string): Thing[] {
  const wholes = new Set(items.filter((i): i is Link => i.kind === "link" && i.world === world && !!i.partOf).flatMap((l) => l.partOf!));
  return items.filter((i): i is Thing => i.kind === "thing" && wholes.has(i.key)).sort((a, b) => a.name.localeCompare(b.name));
}

export function containerColour(items: Item[], world: string, container: Thing): string {
  return container.colour ?? CONTAINER_COLOURS[Math.max(0, linkContainersIn(items, world).findIndex((r) => r.key === container.key)) % CONTAINER_COLOURS.length];
}

export function linkContainerSet(items: Item[], world: string, on: boolean, isOn: (container: string) => boolean): OverlaySet {
  const rows: OverlayRow[] = linkContainersIn(items, world).map((r) => ({ id: containerRowId(r.key), name: r.name, key: r.key, opens: "place", depth: 0, on: on && isOn(r.key), colour: containerColour(items, world, r), line: "solid" }));
  return { id: LINK_CONTAINERS_SET, title: "Made of links", on, rows };
}

// Bands for the containers shown, from where each link's ends are drawn (`at`); a link with an end
// not drawn is left out.
// A link container's band follows its connectors as they're drawn (owner, 1 Dec: "they map to bands
// which deviate from the roads"): along each drawn line's own curve; a stretch not drawn as a line runs
// straight between its ends.
export function containerBands(items: Item[], world: string, containers: Thing[], at: EndAt, lines: LinkLine[], k = 1, gap = 10): ContainerBand[] {
  const shapes = lineShapes(lines, k, gap);
  return containers.map((container) => ({
    container,
    colour: containerColour(items, world, container),
    links: items
      .filter((i): i is Link => i.kind === "link" && i.world === world && !!i.partOf?.includes(container.key))
      .map((l) => {
        const drawn = lines.find((x) => x.link.key === l.key);
        if (drawn) return { a: drawn.a, b: drawn.b, control: shapes.get(drawn)!.control };
        return { a: at(l.from, l.to)?.p, b: at(l.to, l.from)?.p };
      })
      .filter((s): s is { a: Point; b: Point; control?: Point } => !!s.a && !!s.b),
  })).filter((r) => r.links.length > 0);
}
export function ContainerBands({ bands, k, bulge, picked = [] }: { bands: ContainerBand[]; k: number; bulge?: Point; picked?: string[] }) {
  return (
    <g className="container-bands">
      {bands.map((band) => {
        const middleLink = band.links[Math.floor(band.links.length / 2)];
        const shape = middleLink.control ? { control: middleLink.control } : bend(middleLink.a, middleLink.b, 0, bulge);
        const at = { x: 0.25 * middleLink.a.x + 0.5 * shape.control.x + 0.25 * middleLink.b.x, y: 0.25 * middleLink.a.y + 0.5 * shape.control.y + 0.25 * middleLink.b.y };
        // The name beside the band, not on it (owner, 1 Dec).
        const length = Math.hypot(middleLink.b.x - middleLink.a.x, middleLink.b.y - middleLink.a.y) || 1;
        const side = { x: -(middleLink.b.y - middleLink.a.y) / length, y: (middleLink.b.x - middleLink.a.x) / length };
        const out = side.y > 0 ? -1 : 1; // above the band where it can be
        const label = { x: at.x + side.x * out * (16 / k), y: at.y + side.y * out * (16 / k) };
        const isPicked = picked.includes(band.container.key);
        return (
          <g key={band.container.key} data-container={band.container.key} className={isPicked ? "picked" : ""} style={{ color: band.colour }}>
            {band.links.map((s, n) => {
              const c = s.control ?? bend(s.a, s.b, 0, bulge).control;
              return <path key={n} className="container-band" d={`M${s.a.x} ${s.a.y} Q${c.x} ${c.y} ${s.b.x} ${s.b.y}`} style={{ strokeWidth: (isPicked ? 16 : 12) / k }} />;
            })}
            {/* Its name is the handle: tap selects it, double-tap opens it (its band sits under the connectors). */}
            <rect className="container-name-hit" x={label.x - (band.container.name.length * 3.4 + 8) / k} y={label.y - 11 / k} width={(band.container.name.length * 6.8 + 16) / k} height={16 / k} rx={4 / k} />
            <text className="container-name" x={label.x} y={label.y} style={{ fontSize: 10.5 / k }}>{band.container.name}</text>
          </g>
        );
      })}
    </g>
  );
}
