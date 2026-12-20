// What an event's journey shows (spec/research/propagation-first-principles.md §9): where he is now, the
// evolution, how it adds up, a stretch broken down by unit of time, the route as a strip, and the dot.
// Moved out of EventScreens.tsx (clean-up, 12 Dec), word for word.

import { Fragment, useState } from "react";
import type { Journey } from "../../../items/items";
import { JourneyGraph } from "./journey-graph-view";
import { useRemembered } from "./remembered";
import { IconMark } from "./icon-look";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { carriedAtTime, legBreakdown, MAX_ROWS, type Block, type JourneyResult, type Leg } from "../../../world/journeys";
import { sliceWords } from "../../../world/slices";
import { timeWords, positionAt } from "../../../world/journey-reading";
import { OpenName, SourceWords } from "./journey-settings";
import { plain } from "../../../world/formula";
import { CardFold } from "./card-fold";
import { FlagIcon } from "./misfit-list";
import { amountName, outputOf } from "../../../world/journey-models";
import { Segments } from "./segments";

// --- What it shows (§9): where he is now, the evolution, how it adds up ---------------------------------

export function JourneyResults({ data, nav, result, nameOf, dot }: { data: AppData; nav: Nav; result: JourneyResult; nameOf: (key: string | undefined) => string; dot?: Journey["dot"] }) {
  // A flag opens what it's about (owner, 9 Dec: "be able to go to a connector with error"): the
  // connector of its stretch; a gap, the place it stops at.
  const flagLink = (leg: number | undefined) => {
    if (leg === undefined) return null;
    const l = result.legs[leg];
    if (!l) return null;
    return l.link ? <button className="link" onClick={() => nav.open({ name: "link", key: l.link!.key })}>Open the connector</button> : <button className="link" onClick={() => nav.open({ name: "place", key: l.from })}>Open {nameOf(l.from)}</button>;
  };
  const lastKnown = result.end ?? [...result.arrivals].reverse().find((a) => a.time !== undefined)?.time ?? 0;
  const top = Math.max(1, Math.ceil(lastKnown + (result.end === undefined ? 1 : 0)));
  const [time, setTime] = useState(0);
  const t = Math.min(time, top);
  const at = positionAt(data.items, result, t);
  const flags = result.flags;
  // Running totals (owner, 11 Dec): as left from each stretch's start and as reached at its end.
  // A column per running total, by its model (named by its model too where two carry the same name).
  const carriedCols = result.carried.plan.map((p) => ({ key: p.key, label: result.carried.plan.filter((x) => x.name === p.name).length > 1 ? `${p.name} (${p.model.name})` : p.name }));
  const nowCarried = carriedAtTime(result, t);
  const num = (v: number | undefined) => (v === undefined ? "?" : plain(Math.round(v * 100) / 100));
  const carriedAt = (index: number) => result.carried.at.find((a) => a.index === index);
  const [openLegs, setOpenLegs] = useState<number[]>([]);
  const [addsUpAs, setAddsUpAs] = useRemembered<"table" | "graph">("adds-up-as", "table");
  const flipLeg = (n: number) => setOpenLegs(openLegs.includes(n) ? openLegs.filter((x) => x !== n) : [...openLegs, n]);

  return (
    <>
      {flags.some((f) => f.level !== "info") && (
        <ul className="plain journey-flags">
          {flags.filter((f) => f.level !== "info").map((f, n) => <li key={n}><FlagIcon level={f.level} /> {f.why} {flagLink(f.leg)}</li>)}
        </ul>
      )}
      {result.legs.length > 0 && (
        <section className="journey-now">
          <div className="journey-time">
            {/* Shown to 2 places (owner, 12 Dec); "any" step, so the browser never offers "nearest valid values". */}
            <span className="label">Time {(Math.round(t * 100) / 100).toFixed(result.whole ? 0 : 2)}</span>
            <input type="range" min={0} max={top} step={result.whole ? 1 : "any"} value={t} onChange={(e) => setTime(Number(e.target.value))} aria-label="Time since setting off" />
          </div>
          <p className="journey-where"><b>{at.text}</b></p>
          {nowCarried && <p className="sub journey-carried">{carriedCols.map((c) => `${c.label} ${num(nowCarried[c.key])}`).join(" · ")}</p>}
          <RouteStrip result={result} t={t} nameOf={nameOf} dot={dot} />
          <p className="sub">{result.end !== undefined ? `Started ${nameOf(result.arrivals[0]?.place)}, at time 0 · arrives ${nameOf(result.arrivals[result.arrivals.length - 1]?.place)}, ${timeWords(result, result.end)}.` : "The arrival isn't known: see the flags."}</p>
          {result.ranges && <p className="sub journey-ranges">Within its ranges, {result.ranges.rule === "needed" ? "no faster than it needs" : "as fast as it can"}{result.ranges.rule === "needed" ? ` (paces ${result.ranges.paces.map((p) => `${Math.round(p * 100)}%`).join(", ")})` : ""} · all fastest: arrives {result.ranges.compare.fastest !== undefined ? plain(result.ranges.compare.fastest) : "never"} · all slowest: arrives {result.ranges.compare.slowest !== undefined ? plain(result.ranges.compare.slowest) : "never"}</p>}
        </section>
      )}
      {result.legs.length > 0 && (
        <CardFold card="event" id="journey-adds-up" title="How it adds up" startOpen>
          <Segments label="Show as" value={addsUpAs} options={[["table", "Table"], ["graph", "Graph"]]} onChange={setAddsUpAs} />
          {addsUpAs === "graph" ? <JourneyGraph result={result} t={t} /> : (
          <div className="grid-wrap">
            <table className="grid journey-table">
              <thead><tr><th>Stretch, and how</th><th>Wait</th><th>Takes</th><th>Arrives</th>{carriedCols.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
              <tbody>
                {result.legs.map((leg) => (
                  <Fragment key={leg.index}>
                  <tr>
                    <td className="journey-how">
                      <b>{leg.crossing ? <>Across {nameOf(leg.crossing)}</> : <>{nameOf(leg.from)} – {nameOf(leg.to)}</>}</b>{leg.length !== undefined ? <span className="sub"> · {plain(leg.length)}</span> : null}
                      <div>{leg.model ? <OpenName nav={nav} screen="model" item={leg.model} /> : "—"}</div>
                      {leg.track?.length ? <button className="link breakdown-toggle" aria-expanded={openLegs.includes(leg.index)} onClick={() => flipLeg(leg.index)}>{openLegs.includes(leg.index) ? "▾" : "▸"} Breakdown</button> : null}
                    </td>
                    <td>{leg.wait ? <>{plain(leg.wait)}{result.nodes[leg.index]?.how === "worked out" ? <div className="sub">{result.nodes[leg.index].model?.name}: {result.nodes[leg.index].rateText}</div> : null}{result.nodes[leg.index]?.until?.waited ? <div className="sub">until {result.nodes[leg.index].until!.words}</div> : null}{[result.nodes[leg.index]?.block, leg.block].map((b, k) => (b ? <div key={k} className="sub">{blockWords(b)}</div> : null))}</> : [result.nodes[leg.index]?.block, leg.block].map((b, k) => (b ? <div key={k} className="sub">{blockWords(b)}</div> : null))}</td>
                    <td>{leg.start !== undefined && leg.end !== undefined ? plain(leg.end - leg.start) : "?"}</td>
                    <td>{leg.end !== undefined ? timeWords(result, leg.end) : "?"}</td>
                    {carriedCols.map(({ key: n }) => <td key={n}>{num(carriedAt(leg.index)?.left?.[n])} → {num(carriedAt(leg.index + 1)?.arrived?.[n])}</td>)}
                  </tr>
                  {openLegs.includes(leg.index) && (
                    <tr className="breakdown-row"><td colSpan={4 + carriedCols.length}><LegBreakdown nav={nav} leg={leg} carriedCols={carriedCols} nameOf={nameOf} /></td></tr>
                  )}
                  </Fragment>
                ))}
                <tr className="sub-row"><td>Total</td><td>{plain(result.legs.reduce((s, l) => s + l.wait, 0) + (result.endBlock?.until.waited ?? 0)) || ""}{result.endBlock ? <div className="sub">at the end: {blockWords(result.endBlock)}</div> : null}</td><td>{result.end !== undefined ? plain(result.end) : "?"}</td><td>{result.end !== undefined ? timeWords(result, result.end) : "?"}</td>{carriedCols.map(({ key: n }) => <td key={n}>{num(result.carried.end?.[n])}</td>)}</tr>
              </tbody>
            </table>
          </div>
          )}
          {flags.some((f) => f.level === "info") && (
            <ul className="plain sub">{flags.filter((f) => f.level === "info").map((f, n) => <li key={n}><FlagIcon level="info" /> {f.why} {flagLink(f.leg)}</li>)}</ul>
          )}
        </CardFold>
      )}
    </>
  );
}

// One stretch broken down (owner, 12 Dec: "pop into a breakdown of an individual calc … Add the stuff
// underneath the summary as it's the same stuff"): the formula with its values, where each value came from,
// then a row on setting off, at the end of each whole unit of time, and on arriving.
function LegBreakdown({ nav, leg, carriedCols, nameOf }: { nav: Nav; leg: Leg; carriedCols: { key: string; label: string }[]; nameOf: (key: string | undefined) => string }) {
  const [every, setEvery] = useState<"unit" | "slice">("unit");
  const rows = legBreakdown(leg, every);
  // Every name the formula read, in each row (owner, 12 Dec: "all the inputs … as well as the result").
  const names = [...new Set(rows.flatMap((r) => Object.keys(r.env ?? {})))].filter((n) => n !== "t" && n !== "length");
  const extraCarried = carriedCols.filter((c) => !names.includes(c.label));
  const slices = leg.track ? leg.track.length - 1 : 0;
  const n2 = (v: number | undefined) => (v === undefined ? "?" : plain(Math.round(v * 100) / 100));
  const of = amountName(leg.model);
  const perWord = leg.model?.measure === "places" ? "per unit (each leg one)" : of && of !== "length" ? `${of} per unit` : "per unit";
  return (
    <div className="leg-breakdown">
      {leg.model && <p><b>{leg.model.name}</b>: {leg.rateText}</p>}
      {leg.inputs.length > 0 && <ul className="plain sub">{leg.inputs.map((v) => <li key={v.input}>{v.input} {plain(v.value)}: <SourceWords nav={nav} v={v} nameOf={(k) => nameOf(k)} /></li>)}</ul>}
      {rows.length > 0 && (
        <>
        <Segments value={every} options={[["unit", "Each unit of time"], ["slice", `Each slice (${slices}${slices > MAX_ROWS ? `: the first ${MAX_ROWS}` : ""})`]]} onChange={setEvery} />
        <div className="breakdown-scroll">
        <table className="grid breakdown-table">
          <thead><tr><th>Time</th><th>Along{leg.length !== undefined ? ` (of ${plain(leg.length)})` : ""}</th><th>{every === "unit" ? "This unit" : "This slice"}</th>{names.map((n) => <th key={n}>{n}</th>)}<th>= {leg.model ? outputOf(leg.model) : "speed"} ({perWord})</th>{extraCarried.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{n2(r.t)}{i === 0 ? " (sets off)" : i === rows.length - 1 && leg.end !== undefined ? " (arrives)" : ""}</td>
                <td>{r.along !== undefined ? n2(r.along) : `${Math.round(r.done * 100)}%`}</td>
                <td>{r.gone !== undefined ? n2(r.gone) : ""}</td>
                {names.map((n) => <td key={n}>{n2(r.env?.[n])}</td>)}
                <td><b>{n2(r.speed)}</b></td>
                {extraCarried.map((c) => <td key={c.key}>{n2(r.carried[c.key])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        </>
      )}
      <p className="sub">Worked out in slices of {leg.slicing ? sliceWords(leg.slicing) : "1/256 of a unit of time"}{leg.slicing?.from === "event" ? " (set on this event)" : leg.slicing?.from === "model" ? ` (set on ${leg.model?.name})` : " (the default: set it on the event's models, or on the model's card)"}. Each row is as it was at that moment: what the formula read, and what it gave.</p>
    </div>
  );
}

// The route drawn as a line, its places spaced by when he reaches them (the evolution, §9): solid up
// to where he is, dashed after, a dot where he is. Places past a gap are spaced evenly.
function RouteStrip({ result, t, nameOf, dot }: { result: JourneyResult; t: number; nameOf: (key: string | undefined) => string; dot?: Journey["dot"] }) {
  const W = 400;
  const pad = 16;
  const known = result.arrivals.map((a) => a.time);
  const end = result.end ?? Math.max(1, ...known.filter((x): x is number => x !== undefined)) * 1.25;
  const xs: number[] = [];
  known.forEach((time, n) => {
    if (time !== undefined) xs.push(pad + ((W - 2 * pad) * time) / (end || 1));
    else {
      const prev = xs[n - 1] ?? pad;
      const left = known.length - n;
      xs.push(prev + (W - pad - prev) / left);
    }
  });
  const at = positionAt([], result, t);
  let dotX = xs[0];
  if (at.state === "arrived") dotX = xs[xs.length - 1];
  else if (at.leg !== undefined && at.state === "on the way") {
    // Placed by time on the line (the line is spaced by time), so the dot moves as the slider does.
    const leg = result.legs[at.leg];
    const share = leg.start !== undefined && leg.end !== undefined ? (t - leg.start) / Math.max(1e-9, leg.end - leg.start) : 0;
    dotX = xs[at.leg] + (xs[at.leg + 1] - xs[at.leg]) * share;
  } else if (at.at) dotX = xs[result.arrivals.findIndex((a) => a.place === at.at)] ?? xs[0];
  else if (at.state === "unknown" && at.leg !== undefined) dotX = xs[at.leg];
  return (
    <svg className="route-strip" viewBox={`0 0 ${W} 70`} role="img" aria-label="The route, spaced by time">
      {result.legs.map((leg, n) => (
        <line key={n} x1={xs[n]} x2={xs[n + 1]} y1={35} y2={35} className={leg.end === undefined ? "unknown" : (leg.end ?? 0) <= t ? "done" : "ahead"} />
      ))}
      {xs.map((x, n) => (
        <g key={n}>
          <circle cx={x} cy={35} r={5} className="route-stop" />
          <text x={x} y={n % 2 ? 62 : 18} textAnchor={n === 0 ? "start" : n === xs.length - 1 ? "end" : "middle"}>{nameOf(result.arrivals[n]?.place)}</text>
        </g>
      ))}
      <JourneyDot x={dotX} y={35} dot={dot} />
    </svg>
  );
}

// The dot showing where it is, drawn with the one icon look (owner, 12 Dec); a circle unless shaped.
export function JourneyDot({ x, y, dot, r = 8 }: { x: number; y: number; dot?: Journey["dot"]; r?: number }) {
  return <IconMark x={x} y={y} look={dot} r={r} fallback="circle" className="journey-dot" />;
}

// A feature closed where the traveller came to it (owner, 20 Dec): "Town gate closed until t is at least 4.5".
function blockWords(b: Block): string {
  return `${b.features.join(", ")} closed${b.until.met ? ` until ${b.until.words}` : ""}`;
}
