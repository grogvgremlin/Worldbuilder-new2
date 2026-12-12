// The Graph tab on "How it adds up" (owner, 12 Dec: "a graph tab showing each (toggleable) model/input"):
// one line per name read, the result, how far along and the values carried, against time; tap a name to
// show or hide its line. Which are hidden is remembered on this device. Engine: src/world/journey-graph.ts.
import { useState } from "react";
import type { JourneyResult } from "../../../world/journeys";
import { graphRange, journeyGraph, type GraphSeries } from "../../../world/journey-graph";
import { useRemembered } from "./remembered";

const COLOURS = ["#2a6fdb", "#d1492e", "#2f9e5b", "#8a4fd8", "#d28a12", "#1a9aa8", "#c43c8c", "#6b7a1f", "#7a5230", "#5560a8"];
const W = 600, H = 260, L = 48, R = 12, T = 12, B = 28;

const r2 = (v: number) => String(Math.round(v * 100) / 100);

// Round steps for an axis: about `n` of them.
function ticks(a: number, b: number, n = 5): number[] {
  const raw = (b - a) / n;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

export function JourneyGraph({ result, t }: { result: JourneyResult; t?: number }) {
  const series = journeyGraph(result);
  const [hidden, setHidden] = useRemembered<string[]>("journey-graph-hidden", ["along"]);
  const [own, setOwn] = useState(false); // each line on its own scale
  if (series.length === 0) return <p className="sub">Nothing to draw yet: the journey hasn't been worked out.</p>;
  const colourOf = (s: GraphSeries) => COLOURS[series.indexOf(s) % COLOURS.length];
  const shown = series.filter((s) => !hidden.includes(s.key));
  const all = graphRange(series);
  const shared = graphRange(shown);
  const x = (time: number) => L + ((time - all.t0) / (all.t1 - all.t0)) * (W - L - R);
  const yIn = (range: { v0: number; v1: number }) => (v: number) => T + (1 - (v - range.v0) / (range.v1 - range.v0)) * (H - T - B);
  const flip = (key: string) => setHidden(hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key]);
  return (
    <div className="journey-graph">
      <div className="graph-toggles">
        {series.map((s) => (
          <button key={s.key} className={"graph-toggle" + (hidden.includes(s.key) ? " off" : "")} aria-pressed={!hidden.includes(s.key)} onClick={() => flip(s.key)}>
            <span className="graph-swatch" style={{ background: colourOf(s) }} /> {s.label}
          </button>
        ))}
      </div>
      <label className="tick sub"><input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} /> each line on its own scale (its shape, not its size)</label>
      <svg className="graph-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="How it adds up, against time">
        {ticks(all.t0, all.t1).map((v) => (
          <g key={`x${v}`}>
            <line className="graph-grid" x1={x(v)} x2={x(v)} y1={T} y2={H - B} />
            <text className="graph-axis" x={x(v)} y={H - B + 16} textAnchor="middle">{r2(v)}</text>
          </g>
        ))}
        {!own && ticks(shared.v0, shared.v1).map((v) => (
          <g key={`y${v}`}>
            <line className="graph-grid" x1={L} x2={W - R} y1={yIn(shared)(v)} y2={yIn(shared)(v)} />
            <text className="graph-axis" x={L - 6} y={yIn(shared)(v) + 4} textAnchor="end">{r2(v)}</text>
          </g>
        ))}
        <line className="graph-base" x1={L} x2={W - R} y1={H - B} y2={H - B} />
        {t !== undefined && t >= all.t0 && t <= all.t1 && <line className="graph-now" x1={x(t)} x2={x(t)} y1={T} y2={H - B} />}
        {shown.map((s) => {
          const y = yIn(own ? graphRange([s]) : shared);
          return s.pieces.map((piece, n) => (
            <polyline key={`${s.key}-${n}`} className={"graph-line" + (s.what === "result" ? " result" : "")} stroke={colourOf(s)}
              points={piece.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ")} />
          ));
        })}
      </svg>
      <p className="sub">Time since setting off along the bottom; a gap is a wait at a place. {own ? "Each line fills the height, so their shapes can be compared." : "One scale for every line shown: hide a large one to see the small ones."}</p>
    </div>
  );
}
