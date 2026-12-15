// Modifiers: how a feature's value changes a number (owner, 13 Dec: "replace → add → multiply → limits",
// "Min, max are fine"). Build log "13 Dec: inputs and output modifiers on connectors and nodes" and
// "13 Dec: modifiers at every level, variables on features, persistence, spans".
//
// The value box understands:
//   +n, -n            add (or take away)
//   *n, xn, ×n, /n    multiply (or divide)
//   ^n                raise to a power
//   fix(n)            set it (the basis the rest build on)
//   min(n), max(n)    at most n, at least n (as the formula functions: min(value, n), max(value, n))
//   n                 a plain number: what World → Settings says a plain number does (add, unless set)
// Anything after the number ("12 miles") is ignored, as for any number typed in a field.
//
// The order is fixed by the type of operation (owner, 13 Dec: "for now just take your replace → add →
// multiply → limits → closed"): within one type order doesn't matter (adds and multiplies give the same in
// any order, powers multiply together, the tightest limit wins); for replace, the nearest source wins.
// Within the multiply step, powers come after multiplying. Of the limits, at least (max) is applied before
// at most (min), so where they cross, at most wins. "Closed" is still to be settled.

export type Op = "replace" | "add" | "multiply" | "power" | "min" | "max";
// `per`: flat (once), or per unit of time or of distance (owner, 13 Dec: "The feature values also need to
// have a format of flat or per something else (eg time)"; "Acceleration should be possible"). Whether a
// change lasts follows the value (owner, 15 Dec): a change to a running total changes the total; any other
// change is where it's read.
export type Per = "time" | "distance";
// `span`: a span's (owner, 13 Dec: "it can measure to a sat on or a distance point"): it acts only between
// `a` and `b`, shares of the section in the way travelled; `key` names it in the running values (when it was
// entered).
// `whilst` (owner, 15 Dec: "a whilst here thing … boost of three whilst in, drop the boost after exiting"): a
// change to a running total undone on leaving, by `unwind` (as found: the feature's field, else the levels
// down from the model); `id` names it in the running values while it's in force.
export type Unwind = "left" | "given";
export type Modifier = { op: Op; n: number; text: string; from: string; field?: string; per?: Per; whilst?: boolean; unwind?: Unwind; id?: string; span?: { key: string; a: number; b: number } }; // field: the field it was typed in
export type PlainNumber = "add" | "replace";

const NUMBER = String.raw`(-?\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?)`;

// A number as typed: "2", "-0.5", "1/2".
function readN(text: string): number | undefined {
  const [top, bottom] = text.split("/").map((x) => Number(x.trim()));
  const n = bottom === undefined ? top : top / bottom;
  return Number.isFinite(n) ? n : undefined;
}

// One value read as a modifier, or undefined when it isn't one (a word: "paved"). After the number, the
// value can say how it applies, over the field's own setting: "per time" (per unit, per hour, per day),
// "per distance" (per mile, per league: per unit of what the travel model is a rate of, owner 13 Dec), "flat".
export function readModifier(text: string, plain: PlainNumber = "add"): { op: Op; n: number; per?: Per } | undefined {
  const t = text.trim().toLowerCase();
  const read = readOp(t, plain);
  if (!read) return undefined;
  return { ...read, ...howItApplies(t) };
}

function readOp(t: string, plain: PlainNumber): { op: Op; n: number } | undefined {
  const call = new RegExp(String.raw`^(fix|min|max)\s*\(\s*${NUMBER}\s*\)`).exec(t);
  if (call) {
    const n = readN(call[2]);
    return n === undefined ? undefined : { op: call[1] === "fix" ? "replace" : (call[1] as "min" | "max"), n };
  }
  // "at most 6" is min(6), "at least 2" is max(2): the formula meaning kept (owner, 15 Dec: "keep formula
  // meaning with at most/at least").
  const bound = new RegExp(String.raw`^at\s+(most|least)\s+${NUMBER}`).exec(t);
  if (bound) {
    const n = readN(bound[2]);
    return n === undefined ? undefined : { op: bound[1] === "most" ? "min" : "max", n };
  }
  const sign = new RegExp(String.raw`^([+\-*x×/^])\s*${NUMBER}`).exec(t);
  if (sign) {
    const n = readN(sign[2]);
    if (n === undefined) return undefined;
    if (sign[1] === "+") return { op: "add", n };
    if (sign[1] === "-") return { op: "add", n: -n };
    if (sign[1] === "/") return n === 0 ? undefined : { op: "multiply", n: 1 / n };
    if (sign[1] === "^") return { op: "power", n };
    return { op: "multiply", n };
  }
  // A plain number (with anything after it, "12 miles"); a fraction only on its own ("1/2").
  const whole = new RegExp(String.raw`^${NUMBER}\s*$`).exec(t);
  const lead = /^(-?\d+(?:\.\d+)?)/.exec(t);
  const n = whole ? readN(whole[1]) : lead ? Number(lead[1]) : undefined;
  return n === undefined ? undefined : { op: plain, n };
}

// What the words after the number say about how it applies.
function howItApplies(t: string): { per?: Per } {
  const out: { per?: Per } = {};
  if (/\bper\s+(time|unit|hour|day|turn|week)\b/.test(t)) out.per = "time";
  else if (/\bper\s+(distance|mile|league|km|length)\b/.test(t)) out.per = "distance";
  return out;
}

// "persists" or "here only" written in a value (owner, 13 Dec), no longer read (owner, 15 Dec: whether a
// change lasts follows the value: a change to a running total changes the total, anything else is where
// it's read; "whilst here" is a tick on the feature): the word, for an information flag.
export function lastingWord(text: string): string | undefined {
  const t = text.toLowerCase();
  return /\bpersists?\b/.exec(t)?.[0] ?? /\bstays\b/.exec(t)?.[0] ?? /\bhere only\b|\bonly here\b/.exec(t)?.[0];
}

// A modifier's number over `since` units of time and `along` of distance where it's per one of them: an
// add grows by n each unit, a multiply compounds; anything else applies as it is.
export function scaled(m: Modifier, since = 0, along = 0): Modifier {
  if (!m.per) return m;
  const k = m.per === "time" ? since : along;
  if (m.op === "add") return { ...m, n: m.n * k };
  if (m.op === "multiply") return { ...m, n: Math.pow(m.n, k) };
  // A power builds up too (owner, 15 Dec: "^0.5 per hour is valid"): over k, raised to n^k.
  if (m.op === "power") return { ...m, n: Math.pow(m.n, k) };
  return m; // fix, min and max are absolute: a "per" does nothing (flagged, kinds.ts)
}

// Whether a value is written as a change (+2, *0.5, fix(3)) rather than a plain number or a word.
export function isChange(text: string): boolean {
  return /^\s*([+\-*x×/^]\s*\d|(fix|min|max)\s*\()/i.test(text) && readModifier(text) !== undefined;
}

// What a number comes to once modified, step by step, in the fixed order. `mods` nearest source first
// (for replace). No starting number: a replace sets one, an add starts from 0; a multiply or a limit
// alone has nothing to work on (undefined). `applied`: the modifiers used, in the order applied.
export function applyModifiers(base: number | undefined, given: Modifier[], since = 0, along = 0): { value?: number; applied: Modifier[] } {
  const applied: Modifier[] = [];
  const mods = given.map((m) => scaled(m, since, along));
  const of = (op: Op) => mods.filter((m) => m.op === op);
  let value = base;
  const replace = of("replace")[0];
  if (replace) {
    value = replace.n;
    applied.push(replace);
  }
  const adds = of("add");
  if (adds.length) {
    value = (value ?? 0) + adds.reduce((sum, m) => sum + m.n, 0);
    applied.push(...adds);
  }
  if (value === undefined) return { applied };
  for (const m of [...of("multiply"), ...of("power")]) {
    value = m.op === "multiply" ? value * m.n : Math.pow(value, m.n);
    applied.push(m);
  }
  const floors = of("max");
  if (floors.length) {
    value = Math.max(value, ...floors.map((m) => m.n));
    applied.push(...floors);
  }
  const caps = of("min");
  if (caps.length) {
    value = Math.min(value, ...caps.map((m) => m.n));
    applied.push(...caps);
  }
  return { value, applied };
}

// A modifier as written in a breakdown: "+2", "×0.5", "fix(3)", "at most 6" (min), "at least 2" (max).
export function modifierWords(m: Modifier): string {
  const n = String(Math.round(m.n * 1e6) / 1e6);
  if (m.op === "add") return m.n < 0 ? `- ${String(Math.round(-m.n * 1e6) / 1e6)}` : `+ ${n}`;
  if (m.op === "multiply") return `× ${n}`;
  if (m.op === "power") return `^ ${n}`;
  if (m.op === "min") return `at most ${n}`;
  if (m.op === "max") return `at least ${n}`;
  return `fix(${n})`;
}

// How it applies, in words: " per unit of time", " (whilst here)".
export function howWords(m: Modifier): string {
  const span = m.span ? ` (from ${Math.round(m.span.a * 100)}% to ${Math.round(m.span.b * 100)}% of the way)` : "";
  return `${m.per === "time" ? " per unit of time" : m.per === "distance" ? " per unit covered" : ""}${m.whilst ? " (whilst here)" : ""}${span}`;
}

// --- Spans (owner, 13 Dec) ---------------------------------------------------------------------------------
// How far along a section a value is read is passed in with the running values, under DONE (never kept).
// On entering a span part way along, the time and distance gone then are kept under SPAN_T and SPAN_D with
// its key, so a change per time or distance in it counts from where it begins.
export const DONE = "@done";
export const SPAN_T = "span@t:";
export const SPAN_D = "span@d:";

// Whether a modifier acts where a section is set off on (a span from part way along doesn't yet).
export function atStart(m: Modifier): boolean {
  return !m.span || m.span.a <= 1e-9;
}

// The modifiers acting this far along (`state[DONE]`, 0 when not given): a span's only within it, its
// changes per time or distance worked out from where it begins (and so flat here).
export function actingHere(mods: Modifier[], since: number, along: number, state: Record<string, number> = {}): Modifier[] {
  if (!mods.some((m) => m.span)) return mods;
  const done = state[DONE] ?? 0;
  const out: Modifier[] = [];
  for (const m of mods) {
    if (!m.span) out.push(m);
    else if (done >= m.span.a - 1e-9 && done <= m.span.b + 1e-9) {
      if (!m.per) out.push(m);
      else {
        const { per: _, ...flat } = scaled(m, Math.max(0, since - (state[SPAN_T + m.span.key] ?? 0)), Math.max(0, along - (state[SPAN_D + m.span.key] ?? 0)));
        out.push(flat);
      }
    }
  }
  return out;
}

// The running values that aren't running totals (where spans were entered, what a whilst-here change is
// undone by): left out where running totals are shown.
export function isRunningKey(key: string): boolean {
  return key.startsWith("span@") || key.startsWith(WHILST) || key === DONE;
}

// --- Whilst here (owner, 15 Dec) -------------------------------------------------------------------------
// While a whilst-here change to a running total is in force, the running values keep, under its id: the
// amount it gave (WHILST + "=" …, for "the amount given"), or the total as if it had never happened
// (WHILST + "~" …, a shadow total worked out alongside, for "what's left of it"). On leaving, the total
// takes off the amount, or goes back to the shadow, and the key goes.
export const WHILST = "whilst@";
export function givenKey(id: string, total: string): string {
  return `${WHILST}=${id}#${total}`;
}
export function shadowKey(id: string, total: string): string {
  return `${WHILST}~${id}#${total}`;
}
// The running total a shadow key follows, or undefined.
export function shadowOf(key: string): string | undefined {
  if (!key.startsWith(`${WHILST}~`)) return undefined;
  return key.slice(key.lastIndexOf("#") + 1);
}
