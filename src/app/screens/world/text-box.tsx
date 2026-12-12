// A text box that saves when you leave it (or press Enter on one line), not on every key, so a
// long entry isn't written to the device letter by letter.
import { useEffect, useState } from "react";
import { SuggestInput, useValueSuggestions, type Suggestion } from "./suggest-box";

// onSave can say no (false): the box goes back to what's saved, so it never shows text that wasn't kept
// (owner, 12 Dec: "the error messages in models lag").
// `suggest`: what to offer as you type (suggest-box.tsx); `commas`: a list, each part offered on its own.
export function TextBox({ value, onSave, placeholder, className, multiline, autoFocus, list, suggest, commas }: { value: string; onSave: (v: string) => unknown; placeholder?: string; className?: string; multiline?: boolean; autoFocus?: boolean; list?: string; suggest?: (string | Suggestion)[]; commas?: boolean }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const done = () => {
    if (text.trim() !== value.trim() && onSave(text.trim()) === false) setText(value);
  };
  if (multiline) return <textarea className={className} value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={done} />;
  if (suggest?.length) return <SuggestInput className={className} value={text} setValue={setText} options={suggest} list={commas} placeholder={placeholder} autoFocus={autoFocus} onBlur={done} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />;
  return (
    <input
      className={className}
      value={text}
      placeholder={placeholder}
      autoFocus={autoFocus}
      list={list}
      onChange={(e) => setText(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

// A field's value: a dropdown when its kind lists allowed values (owner, 27 Nov), else a text box. A
// value from before the list (not on it) stays, shown as such, until changed.
// `field`: its name, so the values used for it elsewhere in the world are offered as you type (owner, 12 Dec).
export function ValueBox({ value, choices, placeholder, onSave, field }: { value: string; choices?: string[]; placeholder?: string; onSave: (v: string) => void; field?: string }) {
  const used = useValueSuggestions();
  if (!choices?.length) return <TextBox className="field-box" value={value} placeholder={placeholder} onSave={onSave} suggest={field ? used(field) : undefined} />;
  return (
    <select className="field-box" value={value} onChange={(e) => onSave(e.target.value)}>
      <option value="">{placeholder ? `(${placeholder})` : "(none)"}</option>
      {value && !choices.includes(value) && <option value={value}>{value} (not on the list)</option>}
      {choices.map((c) => <option key={c} value={c}>{c}</option>)}
    </select>
  );
}

// A field's allowed values, typed with commas between: "paved, mud, track". Blank: any value.
export function ChoicesBox({ choices, onSave }: { choices?: string[]; onSave: (choices: string[] | undefined) => void }) {
  return (
    <TextBox
      className="field-box choices-box"
      value={(choices ?? []).join(", ")}
      placeholder="allowed values (a, b, c)"
      onSave={(v) => {
        const list = [...new Set(v.split(",").map((c) => c.trim()).filter(Boolean))];
        onSave(list.length ? list : undefined);
      }}
    />
  );
}

// "Country, Barony" → ["Country", "Barony"]; blank → nothing (other names: owner, 6 Dec).
export function asList(text: string): string[] | undefined {
  const list = text.split(",").map((x) => x.trim()).filter(Boolean);
  return list.length ? list : undefined;
}
