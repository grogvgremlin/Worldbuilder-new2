// A row of buttons choosing one of a few (List · Board, Strict · Warn only, Across · Down): the one chosen
// is "on" (clean-up, 20 Dec: the same <nav className="segments"> was written out on every card and bar).
// `options`: [value, label] pairs; a falsy entry is left out (one offered only sometimes).
import type { ReactNode } from "react";

export type Segment<T> = readonly [T, ReactNode];

export function Segments<T>({ value, options, onChange, small = true, className, label }: { value: T; options: (Segment<T> | false | null | undefined)[]; onChange: (value: T) => void; small?: boolean; className?: string; label?: string }) {
  return (
    <nav className={["segments", small ? "small" : "", className ?? ""].filter(Boolean).join(" ")} aria-label={label}>
      {options.filter((o): o is Segment<T> => !!o).map(([v, text]) => (
        <button key={String(v)} className={value === v ? "on" : ""} onClick={() => onChange(v)}>{text}</button>
      ))}
    </nav>
  );
}
