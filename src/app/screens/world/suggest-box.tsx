// A text box that offers what the world already has as you type (owner, 12 Dec: "can we get autocomplete in
// things like the add fields and feature boxes as well?"), at the cursor as the formula box and Quick add do
// (cursor-menu.tsx): ↑ ↓ choose, Enter or Tab takes one, Esc closes, a tap takes one. `list`: a list typed
// with commas ("draught, draft"), each part offered on its own. Values: src/world/suggestions.ts.
import { createContext, useContext, useRef, useState, type KeyboardEvent } from "react";
import { matching } from "../../../world/suggestions";
import { useCursorMenu } from "./cursor-menu";

export type Suggestion = { label: string; note?: string };

// The values used for a field in the open world (App provides it), for every value box.
export const ValueSuggestions = createContext<(field: string) => string[]>(() => []);
export const useValueSuggestions = () => useContext(ValueSuggestions);
// The names a model can read in the open world (App provides it), for a field's variables (owner, 13 Dec).
export const VariableSuggestions = createContext<() => Suggestion[]>(() => []);
export const useVariableSuggestions = () => useContext(VariableSuggestions);

// Where the part being typed starts and ends: the whole box, or (a list) the part between commas.
function partAt(text: string, cursor: number, list: boolean): { from: number; to: number; typed: string; others: string[] } {
  if (!list) return { from: 0, to: text.length, typed: text, others: [] };
  const from = text.lastIndexOf(",", cursor - 1) + 1;
  const next = text.indexOf(",", cursor);
  const to = next < 0 ? text.length : next;
  const lead = text.slice(from, to).match(/^\s*/)![0].length;
  const others = (text.slice(0, from) + text.slice(to)).split(",").map((x) => x.trim()).filter(Boolean);
  return { from: from + lead, to, typed: text.slice(from + lead, to), others };
}

export function SuggestInput({ value, setValue, options, list = false, onPick, onBlur, onKeyDown, className, placeholder, autoFocus }: {
  value: string; setValue: (v: string) => void; options: (string | Suggestion)[]; list?: boolean; onPick?: (label: string) => void;
  onBlur?: () => void; onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void; className?: string; placeholder?: string; autoFocus?: boolean;
}) {
  const box = useRef<HTMLInputElement>(null);
  const [cursor, setCursor] = useState(value.length);
  const [focused, setFocused] = useState(false);
  const all: Suggestion[] = options.map((o) => (typeof o === "string" ? { label: o } : o));
  const part = partAt(value, Math.min(cursor, value.length), list);
  const labels = matching(all.map((o) => o.label), part.typed, part.others);
  const offered = labels.map((l) => all.find((o) => o.label === l)!).map((o) => ({ label: o.label, insert: o.label, note: o.note }));
  const take = (label: string) => {
    const next = list ? value.slice(0, part.from) + label + value.slice(part.to) : label;
    setValue(next);
    const at = (list ? part.from : 0) + label.length;
    setCursor(at);
    requestAnimationFrame(() => box.current?.setSelectionRange(at, at));
    onPick?.(label);
  };
  const { menu, onKeyDown: menuKeys } = useCursorMenu(box, offered, focused && offered.length ? part.from : undefined, (o) => take(o.insert));
  return (
    <span className="cursor-host suggest-host">
      <input
        ref={box}
        className={className}
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete="off"
        onFocus={() => setFocused(true)}
        onChange={(e) => (setValue(e.target.value), setCursor(e.target.selectionStart ?? e.target.value.length))}
        onSelect={(e) => setCursor(e.currentTarget.selectionStart ?? 0)}
        onBlur={() => (setFocused(false), onBlur?.())}
        onKeyDown={(e) => {
          if (menuKeys(e)) return;
          onKeyDown?.(e);
        }}
      />
      {menu}
    </span>
  );
}
