// Links drawn on the Diagram (owner, 27 Nov):
//   - a line between the two ends, in its link kind's colour and line (or the link's own);
//   - one-way links carry an arrow at the middle, pointing from → to;
//   - several links between the same two items are spread apart, so each can be tapped;
//   - a "Links" set in the shared filter menu and side list: a row per plain link kind.
// Tap a line to select the link; double-tap to open its card. The selection bar for a link: open
// it, swap its ends, remove it.
// Design: design/world-structure.md §3 (topics are display groupings of link kinds, toggled like map
// layers); spec/authoring/authoring-v2.md §1. Core: src/world/links.ts.
import type { ReactNode } from "react";
import type { Item, Link, LinkKind, Thing } from "../../../items/items";
import { addLinksTo, containersFitting, containLinksIn, holdsAll, linkKindStyle, linkStyle, linkTitle, removeLink, swapEnds, type LinkStyle } from "../../../world/links";
import type { Nav } from "../../App";
import { whenMade } from "./pending";
import { linksIn, thingKindsIn, thingsIn } from "../../../world/world";
import { useState } from "react";
import type { OverlayRow, OverlaySet } from "./overlays";
import type { AppData } from "../../app-data";
import { directionOf, hasKind, linkKindTree } from "../../../world/kinds";
import { linkOf, rememberedFor } from "../../../world/lookups";

type Point = { x: number; y: number };
type LinkLine = { link: Link; a: Point; b: Point; style: LinkStyle; via?: boolean; bow?: Point; curve: number };
type Rect = { x: number; y: number; w: number; h: number };
type EndAt = (thing: string, other: string) => { p: Point; via?: boolean; bow?: Point; rect?: Rect } | null;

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
  const rows: OverlayRow[] = linkKindTree(items, world, "none")
    .filter((t) => used.has(t.kind.key))
    .map(({ kind: k, depth }) => {
      const style = linkKindStyle(items, world, k);
      return { id: linkRowId(k.key), name: k.name, key: k.key, opens: "link-kind", depth, on: on && isOn(k.key), colour: style.colour, line: style.line };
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
function lineShapes(lines: LinkLine[], k: number, gap = 10, bulge?: Point): Map<LinkLine, { control: Point; point: Point; tangent: Point }> {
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
    // Pushed further apart where they carry link containers' bands, so the stacks have room (owner, 1 Dec).
    const spread = group.length > 1 && group.some((x) => (x.link.partOf ?? []).length > 0) ? 2.2 : 1;
    const offset = ((group.indexOf(l) - (group.length - 1) / 2) * gap * spread * flip) / k + (l.curve * flip) / 2;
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
// `to`: a range's (owner, 13 Dec: "two dots, start and end, with a body in the middle"), from `share` to `to`
// on this line; `ends`: whether it starts and ends on this line (a dot there), else it runs on past its end.
export type Mark = { key: string; label: string; share?: number; to?: number; ends?: [boolean, boolean]; hollow?: boolean; selected: boolean; thumb?: { x: number; y: number }; beside?: boolean; back?: boolean }; // back: a range running against the line
const THUMB_W = 120;
const THUMB_H = 30;

// Where each mark on a line is drawn (the same curves as LinkLines), with the line's direction there.
export function markPoints(lines: LinkLine[], marks: Map<string, Mark[]>, k: number, gap = 10, bulge?: Point): { line: LinkLine; mark: Mark; p: Point; normal: Point; body?: Point[] }[] {
  const shapes = lineShapes(lines, k, gap, bulge);
  return lines.flatMap((l) => {
    const all = marks.get(l.link.key) ?? [];
    if (!all.length) return [];
    const mid = shapes.get(l)!;
    const loose = all.filter((x) => x.share === undefined);
    const length = Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y) || 1;
    const normal = { x: -(l.b.y - l.a.y) / length, y: (l.b.x - l.a.x) / length };
    // Beside it, not on it (owner, 13 Dec): drawn just off the line; a range on the same side for its whole
    // length, from where it starts (owner, 15 Dec: "include the beside fix"), so on a line drawn against
    // its way, the other side of the line.
    const off = (q: Point, m: Mark): Point => {
      if (!m.beside) return q;
      const s = m.back ? -9 : 9;
      return { x: q.x + (normal.x * s) / k, y: q.y + (normal.y * s) / k };
    };
    return all.map((m) => {
      const p = off(onCurve(l.a, mid.control, l.b, m.share ?? (loose.indexOf(m) + 1) / (loose.length + 1)), m);
      if (m.to === undefined || m.share === undefined) return { line: l, mark: m, normal, p };
      // A range: its body along the curve, from its start to its end on this line.
      const body = Array.from({ length: 17 }, (_, i) => off(onCurve(l.a, mid.control, l.b, m.share! + ((m.to! - m.share!) * i) / 16), m));
      return { line: l, mark: m, normal, p, body };
    });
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
          <g key={`${l.link.key}|${l.link.from}|${l.link.to}`} data-link={l.link.key} className={"link-line" + (isPicked ? " picked" : "") + (l.via ? " via" : "")} style={{ color: l.style.colour }}>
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
        const cls = "sitter-mark" + (m.hollow || m.share === undefined ? " hollow" : "") + (m.selected ? " selected" : "") + (m.beside ? " beside" : "");
        if (x.body) {
          // A range: a dot at each end it has on this line, the body between them, its name in the middle.
          const [s, e] = [x.body[0], x.body[x.body.length - 1]];
          const mid = x.body[Math.floor(x.body.length / 2)];
          return (
            <g key={`${line.link.key}|${m.key}`} style={{ color: line.style.colour }} data-sitter={m.key} className={cls + " sitter-range"}>
              <polyline className="sitter-body-hit" points={x.body.map((q) => `${q.x},${q.y}`).join(" ")} style={{ strokeWidth: 18 / k }} />
              <polyline className="sitter-body" points={x.body.map((q) => `${q.x},${q.y}`).join(" ")} style={{ strokeWidth: 8 / k, ...(m.beside ? { strokeDasharray: `${10 / k} ${6 / k}` } : {}) }} />
              {m.ends?.[0] !== false && <circle className="sitter-dot" cx={s.x} cy={s.y} r={6 / k} />}
              {m.ends?.[1] !== false && <circle className="sitter-dot" cx={e.x} cy={e.y} r={6 / k} />}
              {m.label && !m.thumb && <text x={mid.x} y={mid.y + (below(x) ? 20 : -11) / k} style={{ fontSize: 11 / k }}>{m.label}</text>}
            </g>
          );
        }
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

// Each connector's curve as drawn, by link key: from its `from` end (a) to its `to` end (b), bent by c.
export type Curve = { a: Point; c: Point; b: Point };
export function curvesByLink(lines: LinkLine[], k: number, gap = 10, bulge?: Point): Map<string, Curve> {
  const shapes = lineShapes(lines, k, gap, bulge);
  return new Map(lines.map((l) => [l.link.key, { a: l.a, c: shapes.get(l)!.control, b: l.b }]));
}

// A point on the quadratic curve a → b (control c), t from 0 at a to 1 at b.
export function onCurve(a: Point, c: Point, b: Point, t: number): Point {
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
// `extra`: another button for what's selected (a journey along them: owner, 9 Dec).
export function LinkBar({ data, world, linkKeys, onOpen, onContainer, apply, onClose, extra }: { data: AppData; world: string; linkKeys: string[]; onOpen: (key: string) => void; onContainer: () => void; apply: (items: Item[]) => Promise<void>; onClose: () => void; extra?: ReactNode }) {
  const links = linkKeys.map((k) => linkOf(data.items, k)).filter((l): l is Link => !!l);
  if (links.length === 0) return null;
  const one = links.length === 1 ? links[0] : null;
  const oneWay = one && directionOf(data.items, one.linkKind) === "one-way";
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
        {extra}
      </div>
    </>
  );
}

// Put the selected links in a link container (owner, 28 Nov; reworked 1 Dec: "first thing should be
// choosing existing vs new, then if existing … filter on the type chosen"):
//   - Existing or New first (Existing when one already fits);
//   - Kind: for Existing, the kinds of item that can hold them all; for New, any kind (if no link
//     container kind holds them in it yet, one is made to fit, and said so). It starts on the matching
//     kind of their network type. + New kind… makes one through its card, then comes back here;
//   - Existing: that kind's items that can take them all, searched once the list is long.
let resume: { world: string; links: string[]; kind: string } | null = null;

// Coming back from a new kind's card: the links and the kind to reopen the pop-up with.
export function takeResume(world: string): { links: string[]; kind: string } | null {
  if (!resume || resume.world !== world) return null;
  const r = resume;
  resume = null;
  return r;
}

export function LinkContainerPopup({ data, nav, world, linkKeys, apply, onClose, startKind }: { data: AppData; nav: Nav; world: string; linkKeys: string[]; apply: (items: Item[]) => Promise<void>; onClose: () => void; startKind?: string }) {
  const kinds = thingKindsIn(data.items, world);
  const links = linkKeys.map((k) => linkOf(data.items, k)).filter((l): l is Link => !!l);
  const linkKinds = [...new Set(links.map((l) => l.linkKind))];
  const fitting = containersFitting(data.items, world, linkKeys);
  const holding = kinds.filter((k) => holdsAll(data.items, world, linkKeys, k.key));
  const matching = linkKinds.map((lk) => (data.items.find((i) => i.key === lk) as LinkKind | undefined)?.itemKind).find((k) => !!k);
  const [mode, setMode] = useState<"existing" | "new">(startKind ? "new" : fitting.length ? "existing" : "new");
  const [kind, setKind] = useState(startKind ?? (matching && holding.some((k) => k.key === matching) ? matching : holding[0]?.key ?? kinds[0]?.key ?? ""));
  const [text, setText] = useState("");
  const offered = mode === "existing" ? holding : kinds;
  const shownKind = offered.some((k) => k.key === kind) ? kind : offered[0]?.key ?? "";
  const ofKind = fitting.filter((t) => hasKind(data.items, world, t.kinds, shownKind));
  const q = text.trim().toLowerCase();
  const listed = ofKind.filter((t) => !q || t.name.toLowerCase().includes(q));
  const run = async (result: { items: Item[]; problems: string[] }) => {
    await apply(result.items);
    if (result.problems.length) alert(`Not done:\n${result.problems.join("\n")}`);
    onClose();
  };
  const newKind = () => {
    const keys = linkKeys;
    onClose();
    nav.open({ name: "new-kind", world, what: "item", token: whenMade((items, key) => ((resume = { world, links: keys, kind: key }), items)) });
  };
  const willMake = mode === "new" && shownKind && !holdsAll(data.items, world, linkKeys, shownKind);
  return (
    <div className="popup-back" onClick={onClose}>
      <div className="popup" onClick={(e) => e.stopPropagation()}>
        <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
        <h2>{linkKeys.length} connector{linkKeys.length === 1 ? "" : "s"} into a link container</h2>
        <nav className="segments small">
          <button className={mode === "existing" ? "on" : ""} onClick={() => setMode("existing")}>Existing</button>
          <button className={mode === "new" ? "on" : ""} onClick={() => setMode("new")}>New</button>
        </nav>
        <div className="field">
          <span className="label">Item template</span>
          <select value={shownKind} onChange={(e) => setKind(e.target.value)}>
            {offered.length === 0 && <option value="">(none can hold these yet)</option>}
            {offered.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
          </select>
          <button className="link" onClick={newKind}>+ New item template…</button>
        </div>
        {mode === "existing" ? (
          <>
            {ofKind.length > 12 && <input className="filter" placeholder="Type to narrow the list" value={text} onChange={(e) => setText(e.target.value)} />}
            {ofKind.length === 0 && <p className="sub">No {kinds.find((k) => k.key === shownKind)?.name ?? ""} can take these yet: choose New.</p>}
            <ul className="list">
              {listed.slice(0, 40).map((t) => (
                <li key={t.key}>
                  <button onClick={() => run(addLinksTo(data.items, linkKeys, t.key))}>
                    <span className="title">{t.name}</span>
                    {t.summary && <span className="sub">{t.summary}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <div className="buttons">
              <button className="primary" disabled={!shownKind} onClick={() => {
                const keys = linkKeys;
                onClose();
                nav.open({ name: "new-item", world, kind: shownKind, title: "A new link container", token: whenMade((items, key) => containLinksIn(items, world, keys, key)) });
              }}>+ New {kinds.find((k) => k.key === shownKind)?.name ?? "item"}…</button>
            </div>
            {willMake && <p className="sub">No link container kind holds these in a {kinds.find((k) => k.key === shownKind)?.name} yet: one is made to fit ("made of {linkKinds.map((k) => data.items.find((i) => i.key === k)?.name).join(" and ")}"), to change under Kinds.</p>}
          </>
        )}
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
const CONTAINER_COLOURS = ["#8a6d3b", "#3b6d8a", "#6d8a3b", "#8a3b6d"];

// One container's band along one stretch: the stretch's curve (a → b, control), how far to the side of
// the connector it runs (`offset`; 0 = under it), its half-width, and the middles of the two boxes it
// runs on into (so it always meets each box's edge, even at a corner).
type BandPiece = { a: Point; b: Point; control: Point; offset: number; half: number; into: [Point | null, Point | null] };
type ContainerBand = { container: Thing; colour: string; links: BandPiece[] };

// The world items that links are part of, in name order.
// Remembered per list of items (large worlds, 13 Dec), frozen as shared.
export function linkContainersIn(items: Item[], world: string): Thing[] {
  return rememberedFor(items, `link containers|${world}`, () => {
    const wholes = new Set(linksIn(items, world).filter((l) => !!l.partOf).flatMap((l) => l.partOf!));
    return Object.freeze(thingsIn(items, world).filter((t) => wholes.has(t.key)).sort((a, b) => a.name.localeCompare(b.name))) as Thing[];
  });
}

function containerColour(items: Item[], world: string, container: Thing): string {
  const place = rememberedFor(items, `link container places|${world}`, () => new Map(linkContainersIn(items, world).map((r, n) => [r.key, n])));
  return container.colour ?? CONTAINER_COLOURS[(place.get(container.key) ?? 0) % CONTAINER_COLOURS.length];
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
// Several containers on one stretch (owner, 1 Dec, from a mock-up): the first band runs under the
// connector, the others stack away from it, alternating sides; where connectors share their ends, the
// extra bands go on each connector's outer side, so the gap between the lines stays clear.
const FIRST_HALF = 6;
const NEXT_HALF = 5;
const STEP = 11;

function bandOffset(slot: number, outward: number): number {
  if (slot === 0) return 0;
  if (outward) return outward * (FIRST_HALF + NEXT_HALF + 1 + (slot - 1) * STEP); // all on the outer side
  const side = slot % 2 === 1 ? -1 : 1; // alone: alternate sides
  return side * (FIRST_HALF + NEXT_HALF + 1 + Math.floor((slot - 1) / 2) * STEP);
}

// `spread`: with several trees, a link as drawn in each (its ends named by box: owner, 2 Dec).
export function containerBands(items: Item[], world: string, containers: Thing[], at: EndAt, lines: LinkLine[], k = 1, gap = 10, spread: (links: Link[]) => Link[] = (l) => l): ContainerBand[] {
  const shapes = lineShapes(lines, k, gap);
  const shown = new Set(containers.map((c) => c.key));
  // Which way is "outer" for each drawn line: away from the others between the same two items.
  const pairs = new Map<string, LinkLine[]>();
  for (const l of lines) pairs.set([l.link.from, l.link.to].sort().join("|"), [...(pairs.get([l.link.from, l.link.to].sort().join("|")) ?? []), l]);
  const outwardOf = (l: LinkLine): number => {
    const group = pairs.get([l.link.from, l.link.to].sort().join("|"))!;
    if (group.length < 2) return 0;
    const flip = l.link.from > l.link.to ? -1 : 1;
    const place = group.indexOf(l) - (group.length - 1) / 2;
    return place === 0 ? 0 : Math.sign(place) * flip;
  };
  const middleOf = (r?: { x: number; y: number; w: number; h: number }) => (r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null);
  return containers.map((container) => ({
    container,
    colour: containerColour(items, world, container),
    links: spread(items.filter((i): i is Link => i.kind === "link" && i.world === world && !!i.partOf?.includes(container.key)))
      .map((l): BandPiece | null => {
        const slot = (l.partOf ?? []).filter((c) => shown.has(c)).indexOf(container.key);
        const half = slot === 0 ? FIRST_HALF : NEXT_HALF;
        const ea = at(l.from, l.to);
        const eb = at(l.to, l.from);
        const into: [Point | null, Point | null] = [middleOf(ea?.rect), middleOf(eb?.rect)];
        const drawn = lines.find((x) => x.link.key === l.key && x.link.from === l.from && x.link.to === l.to);
        if (drawn) return { a: drawn.a, b: drawn.b, control: shapes.get(drawn)!.control, offset: bandOffset(slot, outwardOf(drawn)), half, into };
        if (!ea || !eb) return null;
        return { a: ea.p, b: eb.p, control: { x: (ea.p.x + eb.p.x) / 2, y: (ea.p.y + eb.p.y) / 2 }, offset: bandOffset(slot, 0), half, into };
      })
      .filter((s): s is BandPiece => !!s),
  })).filter((r) => r.links.length > 0);
}

// The band's shape: along the curve, to the side by its offset, narrowing and drawing in towards the
// ends (the last 45% each way), never quite to the connector's own end point.
function taper(t: number): number {
  const e = 0.45;
  const s = Math.min(1, t / e, (1 - t) / e);
  return 0.3 + 0.7 * s * s * (3 - 2 * s);
}

function bandOutline(p: BandPiece, k: number): { polygon: string; ends: [Point, Point]; endHalf: number } {
  const left: Point[] = [];
  const right: Point[] = [];
  const ends: Point[] = [];
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const pt = { x: u * u * p.a.x + 2 * u * t * p.control.x + t * t * p.b.x, y: u * u * p.a.y + 2 * u * t * p.control.y + t * t * p.b.y };
    const d = { x: 2 * u * (p.control.x - p.a.x) + 2 * t * (p.b.x - p.control.x), y: 2 * u * (p.control.y - p.a.y) + 2 * t * (p.b.y - p.control.y) };
    const n = Math.hypot(d.x, d.y) || 1;
    const normal = { x: -d.y / n, y: d.x / n };
    const shape = taper(t);
    const o = (p.offset * shape) / k;
    const w = (p.half * (0.55 + 0.45 * shape)) / k;
    left.push({ x: pt.x + normal.x * (o + w), y: pt.y + normal.y * (o + w) });
    right.push({ x: pt.x + normal.x * (o - w), y: pt.y + normal.y * (o - w) });
    if (i === 0 || i === steps) ends.push({ x: pt.x + normal.x * o, y: pt.y + normal.y * o });
  }
  const polygon = [...left, ...right.reverse()].map((q) => `${q.x},${q.y}`).join(" ");
  return { polygon, ends: [ends[0], ends[1]], endHalf: (p.half * 0.55) / k };
}
export function ContainerBands({ bands, k, picked = [] }: { bands: ContainerBand[]; k: number; bulge?: Point; picked?: string[] }) {
  return (
    <g className="container-bands">
      {bands.map((band) => {
        const isPicked = picked.includes(band.container.key);
        // Its name beside its own band, on its outer side, on its longest stretch; spread along the line by
        // where the band stacks, so names on one stretch don't sit on each other.
        const longest = [...band.links].sort((x, y) => Math.hypot(y.b.x - y.a.x, y.b.y - y.a.y) - Math.hypot(x.b.x - x.a.x, x.b.y - x.a.y))[0];
        const slot = Math.round(Math.abs(longest.offset) / STEP) * 2 + (longest.offset < 0 ? 1 : 0);
        const t = [0.5, 0.3, 0.7, 0.2, 0.8][slot % 5];
        const v = 1 - t;
        const mid = { x: v * v * longest.a.x + 2 * v * t * longest.control.x + t * t * longest.b.x, y: v * v * longest.a.y + 2 * v * t * longest.control.y + t * t * longest.b.y };
        const d = { x: 2 * v * (longest.control.x - longest.a.x) + 2 * t * (longest.b.x - longest.control.x), y: 2 * v * (longest.control.y - longest.a.y) + 2 * t * (longest.b.y - longest.control.y) };
        const dn = Math.hypot(d.x, d.y) || 1;
        const normal = { x: -d.y / dn, y: d.x / dn };
        const side = longest.offset !== 0 ? Math.sign(longest.offset) : normal.y > 0 ? -1 : 1;
        const away = (Math.abs(longest.offset) * taper(t) + longest.half + 12) * side;
        const label = { x: mid.x + (normal.x * away) / k, y: mid.y + (normal.y * away) / k + 4 / k };
        return (
          <g key={band.container.key} data-container={band.container.key} className={isPicked ? "picked" : ""} style={{ color: band.colour }}>
            {band.links.map((piece, n) => {
              const shape = bandOutline(isPicked ? { ...piece, half: piece.half + 2 } : piece, k);
              return (
                <g key={n} className="container-band">
                  {/* On into each box, under it, so the band always meets the box's edge (owner, 1 Dec). */}
                  {piece.into.map((inside, e) => inside && <line key={e} x1={shape.ends[e].x} y1={shape.ends[e].y} x2={inside.x} y2={inside.y} style={{ strokeWidth: shape.endHalf * 2 }} />)}
                  <polygon points={shape.polygon} />
                </g>
              );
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
