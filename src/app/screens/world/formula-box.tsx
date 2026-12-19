// A formula typed with the names to hand (owner, 12 Dec: "When building a model possible inputs should be
// shown in a side bar … and they should autocomplete dropdown at cursor when typing"). A one-line box that
// saves when left (or on Enter, when no suggestion is open); the names that start with what's typed open at
// the cursor. The side bar (NamesToHand) puts a name in the box last typed in, at its cursor.
// Names: src/world/model-lines.ts.
import { useEffect, useRef, useState } from "react";
import { nameAt, nameEnd, readLine, type NameToHand } from "../../../world/model-lines";
import { formulaWords, hasConditions } from "../../../world/formula";
import { useCursorMenu } from "./cursor-menu";

// The box last typed in, so a tap in the side bar can put a name there.
let lastBox: ((name: string) => void) | null = null;

// `line`: the box holds a formula line, its output named first ("pace = …").
export function FormulaBox({ value, onSave, names, placeholder, className, line }: { value: string; onSave: (v: string) => unknown; names: NameToHand[]; placeholder?: string; className?: string; line?: boolean }) {
  const [text, setText] = useState(value);
  const [cursor, setCursor] = useState(0);
  const box = useRef<HTMLInputElement>(null);
  const placeAt = useRef<number | null>(null);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (placeAt.current === null || !box.current) return;
    box.current.focus();
    box.current.setSelectionRange(placeAt.current, placeAt.current);
    placeAt.current = null;
  });
  const word = nameAt(text, cursor);
  const offered = word ? names.filter((n) => n.name.toLowerCase().startsWith(word.typed.toLowerCase()) && n.name !== word.typed).slice(0, 12) : [];
  const put = (name: string, from: number, to: number) => {
    const now = box.current?.value ?? text; // as it stands (the side bar calls this later)
    const next = now.slice(0, from) + name + now.slice(to);
    setText(next);
    setCursor(from + name.length);
    placeAt.current = from + name.length;
  };
  const { menu, onKeyDown } = useCursorMenu(box, offered.map((n) => ({ label: n.name, insert: n.name, note: n.note })), word && offered.length ? word.from : undefined, (o) => word && put(o.insert, word.from, word.to));
  const done = () => {
    if (text.trim() !== value.trim() && onSave(text.trim()) === false) setText(value); // refused: back to what's saved
  };
  const remember = () => {
    lastBox = (name) => {
      // Over the name the cursor is in, if it's in one; else at the cursor.
      const now = box.current?.value ?? "";
      const at = box.current?.selectionStart ?? now.length;
      const word = nameAt(now, at);
      put(name, word ? word.from : at, nameEnd(now, at));
    };
  };
  return (
    <div className="cursor-host formula-host">
      <input
        ref={box}
        className={"field-box formula-box" + (className ? ` ${className}` : "")}
        value={text}
        placeholder={placeholder}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        onFocus={remember}
        onChange={(e) => (setText(e.target.value), setCursor(e.target.selectionStart ?? e.target.value.length), remember())}
        onSelect={(e) => setCursor(e.currentTarget.selectionStart ?? 0)}
        onBlur={done}
        onKeyDown={(e) => {
          if (onKeyDown(e)) return;
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
      />
      {menu}
      <InWords text={value} line={line} />
    </div>
  );
}

// A formula with a condition in it read back in words under its box (owner, 15 Dec: "Read back in words on
// the cards"): "pace = 0 if weariness is over 8, else speed".
export function InWords({ text, line }: { text: string; line?: boolean }) {
  const read = line ? readLine(text) : { formula: text, output: undefined };
  if (!hasConditions(read.formula)) return null;
  return <div className="sub in-words">In words: {read.output ? `${read.output} = ` : ""}{formulaWords(read.formula)}</div>;
}

// The side bar: each name, under its group; a tap puts it in the box last typed in.
export function NamesToHand({ names }: { names: NameToHand[] }) {
  const groups = [...new Set(names.map((n) => n.group))];
  return (
    <aside className="names-to-hand">
      <h4>Names to hand</h4>
      <p className="sub">Tap one to put it in the formula you were typing; or start typing a name.</p>
      {groups.map((g) => (
        <div key={g}>
          <div className="sub field-group">{g}</div>
          <ul className="plain">
            {names.filter((n) => n.group === g).map((n) => (
              <li key={n.name}>
                <button className="link name-chip" onMouseDown={(e) => e.preventDefault()} onClick={() => lastBox?.(n.name)}>{n.name}</button>
                <span className="sub"> {n.note}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </aside>
  );
}
