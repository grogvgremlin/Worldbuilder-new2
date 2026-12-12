// One icon editor for everything with an icon (owner, 12 Dec: "Slider dot icon should be the same
// functionality as item, group, connector, model, etc. template & card icon. Eg. Shape, fill colour,
// border and colour; simple prestored icons (eg the pins, fortress, crowns); upload your own (still to
// be done). Again, single pop up"). IconMark draws it; IconField shows it and opens IconPopup.
import { useState } from "react";
import type { IconLook } from "../../../items/items";

type Shape = NonNullable<IconLook["shape"]>;
const SHAPES: { shape: Shape; name: string }[] = [
  { shape: "none", name: "None" }, { shape: "circle", name: "Circle" }, { shape: "square", name: "Square" },
  { shape: "diamond", name: "Diamond" }, { shape: "shield", name: "Shield" }, { shape: "pin", name: "Pin" },
  { shape: "triangle", name: "Triangle" }, { shape: "hexagon", name: "Hexagon" },
];

// The stored icons, in groups: picked with one tap; anything else can be typed.
export const STORED_ICONS: { group: string; icons: string[] }[] = [
  { group: "Pins and marks", icons: ["📍", "📌", "★", "●", "◆", "▲", "■", "✚", "✖", "⚑"] },
  { group: "Places", icons: ["🏰", "🏯", "🏛️", "⛪", "🏠", "🏘️", "🗼", "⛺", "🛖", "⚓"] },
  { group: "Rule and war", icons: ["👑", "⚔️", "🛡️", "🏹", "🗡️", "⚜️", "🚩", "☠️"] },
  { group: "Land and water", icons: ["⛰️", "🌲", "🌊", "🏝️", "🌾", "🕳️", "🔥", "❄️"] },
  { group: "People and travel", icons: ["👤", "👥", "🧙", "🐎", "⛵", "🛒", "🐉", "👁️"] },
];

// The shape's outline round (cx, cy), r across, as an SVG path.
function shapePath(shape: Shape, cx: number, cy: number, r: number): string | undefined {
  switch (shape) {
    case "square": return `M${cx - r},${cy - r}h${2 * r}v${2 * r}h${-2 * r}z`;
    case "diamond": return `M${cx},${cy - r * 1.25}L${cx + r * 1.25},${cy}L${cx},${cy + r * 1.25}L${cx - r * 1.25},${cy}z`;
    case "shield": return `M${cx - r},${cy - r}h${2 * r}v${r * 0.8}C${cx + r},${cy + r * 0.6} ${cx + r * 0.4},${cy + r} ${cx},${cy + r * 1.3}C${cx - r * 0.4},${cy + r} ${cx - r},${cy + r * 0.6} ${cx - r},${cy - r * 0.2}z`;
    case "pin": return `M${cx},${cy + r * 1.6}C${cx - r * 0.5},${cy + r * 0.8} ${cx - r},${cy + r * 0.4} ${cx - r},${cy - r * 0.1}A${r},${r} 0 1 1 ${cx + r},${cy - r * 0.1}C${cx + r},${cy + r * 0.4} ${cx + r * 0.5},${cy + r * 0.8} ${cx},${cy + r * 1.6}z`;
    // Owner, 12 Dec: "the circle dot becomes a triangle dot". Centred on its middle, a little larger to match.
    case "triangle": return `M${cx},${cy - r * 1.35}L${cx + r * 1.25},${cy + r * 0.85}L${cx - r * 1.25},${cy + r * 0.85}z`;
    case "hexagon": return `M${cx - r * 1.1},${cy}L${cx - r * 0.55},${cy - r * 0.95}L${cx + r * 0.55},${cy - r * 0.95}L${cx + r * 1.1},${cy}L${cx + r * 0.55},${cy + r * 0.95}L${cx - r * 0.55},${cy + r * 0.95}z`;
    default: return undefined;
  }
}

// The icon as SVG at (x, y). `fallback` is the shape when none is set (the journey dot: a circle).
export function IconMark({ x, y, look, r = 8, fallback = "none", fill = "#f2c200", className }: {
  x: number; y: number; look: IconLook | undefined; r?: number; fallback?: Shape; fill?: string; className?: string;
}) {
  const shape = look?.shape ?? fallback;
  const symbol = look?.symbol?.trim();
  const size = symbol && shape !== "none" ? r * 1.4 : r;
  const width = look?.line === "none" ? 0 : look?.line === "thick" ? 3 : 1.5;
  const paint = { fill: look?.colour ?? fill, stroke: look?.border ?? "var(--ink)", strokeWidth: width };
  return (
    <g className={className ?? "icon-mark"}>
      {shape === "circle" && <circle cx={x} cy={y} r={size} style={paint} />}
      {shape !== "circle" && shape !== "none" && <path d={shapePath(shape, x, y, size)} style={paint} />}
      {symbol && <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={shape === "none" ? r * 2 : size * 1.1} className="icon-mark-symbol">{symbol}</text>}
    </g>
  );
}

// A small picture of the icon, for a field or a list.
export function IconPreview({ look, size = 30, fallback, fill }: { look: IconLook | undefined; size?: number; fallback?: Shape; fill?: string }) {
  return (
    <svg className="icon-preview" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <IconMark x={size / 2} y={size / 2 - (look?.shape === "pin" ? size * 0.15 : look?.shape === "shield" ? size * 0.05 : 0)} r={size * 0.24} look={look} fallback={fallback} fill={fill} />
    </svg>
  );
}

// Keeps only what's set, so "as it was" is nothing stored.
function tidy(look: IconLook): IconLook | undefined {
  const kept = Object.fromEntries(Object.entries(look).filter(([, v]) => v !== undefined && v !== "")) as IconLook;
  return Object.keys(kept).length ? kept : undefined;
}

// The one pop-up: a preview, the stored icons, a typed symbol, the shape, fill and border.
export function IconPopup({ title, look, set, onClose, fallback, inherited }: {
  title: string; look: IconLook | undefined; set: (look: IconLook | undefined) => void; onClose: () => void;
  fallback?: Shape; inherited?: IconLook; // what shows when nothing is set here (an item's template)
}) {
  const now = look ?? {};
  const patch = (p: Partial<IconLook>) => set(tidy({ ...now, ...p }));
  const shown = { ...inherited, ...now };
  return (
    <div className="popup-back" onClick={onClose}>
      <div className="popup icon-popup" onClick={(e) => e.stopPropagation()}>
        <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
        <h2>{title}</h2>
        <div className="icon-popup-preview"><IconPreview look={shown} size={64} fallback={fallback} /></div>
        {inherited && !look && <p className="sub">From its template: change anything to give it its own.</p>}

        <div className="sub field-group">Icon</div>
        {STORED_ICONS.map((g) => (
          <div key={g.group} className="icon-grid">
            <span className="sub">{g.group}</span>
            <div>
              {g.icons.map((icon) => (
                <button key={icon} className={shown.symbol === icon ? "on" : ""} aria-label={icon} onClick={() => patch({ symbol: shown.symbol === icon ? undefined : icon })}>{icon}</button>
              ))}
            </div>
          </div>
        ))}
        <div className="field">
          <span className="label">Or type one</span>
          <input className="field-box" maxLength={4} value={now.symbol ?? ""} placeholder={inherited?.symbol ?? "a letter or emoji"} aria-label="A symbol" onChange={(e) => patch({ symbol: e.target.value || undefined })} />
        </div>
        <div className="field">
          <span className="label">Your own picture</span>
          <span className="sub">Upload: still to come.</span>
        </div>

        <div className="sub field-group">Shape</div>
        <nav className="segments small icon-shapes">
          {SHAPES.map((s) => (
            <button key={s.shape} className={(shown.shape ?? fallback ?? "none") === s.shape ? "on" : ""} onClick={() => patch({ shape: s.shape === (fallback ?? "none") ? undefined : s.shape })}>
              <IconPreview look={{ shape: s.shape, colour: shown.colour, border: shown.border }} size={22} fallback="none" />{s.name}
            </button>
          ))}
        </nav>
        <label className="colour-row">
          <span className="sub">Fill</span>
          <input type="color" value={now.colour ?? inherited?.colour ?? "#f2c200"} onChange={(e) => patch({ colour: e.target.value })} />
          {now.colour && <button className="link" onClick={() => patch({ colour: undefined })}>Use the default</button>}
        </label>
        <label className="colour-row">
          <span className="sub">Border</span>
          <input type="color" value={now.border ?? inherited?.border ?? "#2b2623"} onChange={(e) => patch({ border: e.target.value })} />
          {now.border && <button className="link" onClick={() => patch({ border: undefined })}>Use the default</button>}
        </label>
        <div className="field">
          <span className="label">Border line</span>
          <select value={now.line ?? ""} onChange={(e) => patch({ line: (e.target.value || undefined) as IconLook["line"] })}>
            <option value="">Thin (the default)</option>
            <option value="thick">Thick</option>
            <option value="none">None</option>
          </select>
        </div>
        <div className="buttons">
          {look && <button onClick={() => set(undefined)}>{inherited ? "As its template" : "As it was"}</button>}
          <button onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

// A field showing the icon; tap it (when editing) for the pop-up.
export function IconField({ label, title, look, set, editing, fallback, inherited, fill, className }: {
  label?: string; title: string; look: IconLook | undefined; set: (look: IconLook | undefined) => void; editing: boolean;
  fallback?: Shape; inherited?: IconLook; fill?: string; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const shown = { ...inherited, ...look };
  const picture = <IconPreview look={shown} fallback={fallback} fill={fill} />;
  const body = editing
    ? <button className="icon-button" aria-label={`${title}: change`} onClick={() => setOpen(true)}>{picture}</button>
    : picture;
  return (
    <>
      {label ? <div className={`field icon-field ${className ?? ""}`}><span className="label">{label}</span>{body}{look && editing && <span className="sub">◆</span>}</div> : <span className={`icon-field ${className ?? ""}`}>{body}</span>}
      {open && <IconPopup title={title} look={look} set={set} onClose={() => setOpen(false)} fallback={fallback} inherited={inherited} />}
    </>
  );
}

// An item's or template's icon kept as two fields (the symbol in `icon`, the mark in `look`), as one.
export function joinLook(icon: string | undefined, look: Omit<IconLook, "symbol"> | undefined): IconLook | undefined {
  return tidy({ ...look, symbol: icon });
}
export function splitLook(look: IconLook | undefined): { icon: string | undefined; look: Omit<IconLook, "symbol"> | undefined } {
  const { symbol, ...rest } = look ?? {};
  return { icon: symbol || undefined, look: tidy(rest) };
}

// A template's icon at the head of a list row: the symbol alone, or drawn on its shape when it has one.
export function KindLead({ icon, look }: { icon: string | undefined; look: Omit<IconLook, "symbol"> | undefined }) {
  if (!look?.shape || look.shape === "none") return <span className="kind-lead">{icon ?? "•"}</span>;
  return <span className="kind-lead"><IconPreview look={joinLook(icon, look)} size={22} /></span>;
}
