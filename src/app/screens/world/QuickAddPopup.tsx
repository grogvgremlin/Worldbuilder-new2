// Quick add (owner, 3 Dec): type lines, see them read back, then Build as one step. A strip of
// suggestions sits above the box for the word being typed: @ items, ~ link kinds, : kinds, { fields.
// Core: src/world/quick.ts. Build log "3 Dec 2026: World — Quick add".
import { useLayoutEffect, useRef, useState } from "react";
import type { Item } from "../../../items/items";
import { quickAdd } from "../../../world/quick";
import { linkKindsIn, thingKindsIn, thingsIn } from "../../../world/world";
import type { AppData } from "../../app-data";

const SORT_NAME: Record<string, string> = { "one parent": "tree", "several parents": "group", none: "network" };

// The word being typed: its symbol and what's typed after it, up to the cursor.
function wordAt(text: string, at: number): { symbol: string; typed: string; from: number } | undefined {
  const line = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
  const m = line.match(/([@~:{,])\s*([^@~:{},#<>[\]]*)$/);
  if (!m) return undefined;
  const symbol = m[1] === "," ? (line.lastIndexOf("{") > line.lastIndexOf("}") ? "{" : "") : m[1];
  return symbol ? { symbol, typed: m[2], from: at - m[2].length } : undefined;
}

function suggestionsFor(items: Item[], world: string, symbol: string, typed: string): { label: string; insert: string }[] {
  const t = typed.trim().toLowerCase();
  const starts = (name: string) => name.toLowerCase().startsWith(t) || (t.length > 1 && name.toLowerCase().includes(t));
  if (symbol === "@") return thingsIn(items, world).filter((x) => starts(x.name)).map((x) => ({ label: x.name, insert: x.name + " " }));
  if (symbol === ":") return thingKindsIn(items, world).filter((k) => starts(k.name)).map((k) => ({ label: k.name, insert: k.name + " " }));
  if (symbol === "{") return [...new Set(thingKindsIn(items, world).flatMap((k) => k.fields.map((f) => f.name)))].filter(starts).map((f) => ({ label: f, insert: f + ": " }));
  const kinds = linkKindsIn(items, world);
  const clash = (name: string) => kinds.filter((k) => k.name.toLowerCase() === name.toLowerCase() || k.reverseName?.toLowerCase() === name.toLowerCase()).length > 1;
  return kinds.flatMap((k) => [k.name, ...(k.reverseName ? [k.reverseName] : [])].filter(starts).map((name) => ({ label: `${name} (${SORT_NAME[k.hierarchy] ?? k.hierarchy})`, insert: clash(name) ? `${name}[${SORT_NAME[k.hierarchy]}] ` : name + " " })));
}

export function QuickAddPopup({ data, world, start, apply, onClose }: { data: AppData; world: string; start?: string; apply: (items: Item[]) => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState("");
  const [cursor, setCursor] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const placeCursor = useRef<number | null>(null); // where the cursor goes once a suggestion is in
  useLayoutEffect(() => {
    if (placeCursor.current === null || !box.current) return;
    box.current.focus();
    box.current.setSelectionRange(placeCursor.current, placeCursor.current);
    placeCursor.current = null;
  });
  const result = text.trim() ? quickAdd(data.items, world, text, start) : undefined;
  const word = wordAt(text, cursor);
  const offered = word ? suggestionsFor(data.items, world, word.symbol, word.typed).slice(0, 12) : [];
  const startName = start ? thingsIn(data.items, world).find((t) => t.key === start)?.name : undefined;

  const pick = (insert: string) => {
    if (!word) return;
    const at = word.from + insert.length;
    setText(text.slice(0, word.from) + insert + text.slice(cursor));
    setCursor(at);
    placeCursor.current = at;
  };
  const build = async () => {
    if (!result || result.problems.length) return;
    await apply(result.items);
    onClose();
  };

  return (
    <div className="popup-back" onClick={onClose}>
      <div className="popup quick-add" onClick={(e) => e.stopPropagation()}>
        <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
        <h3>Quick add{startName ? ` from ${startName}` : ""}</h3>
        <p className="sub">
          <code>@item</code> <code>:kind</code> <code>~link</code> <code>{"{field: value}"}</code> <code>#tag</code>. A new kind: <code>:market&lt;place: goods&gt;</code>. Indent a <code>~link</code> line under the item it comes from; a line of only <code>:kind</code> <code>{"{fields}"}</code> <code>#tags</code> changes the item above.{startName ? <> Here, lines at the left edge are about {startName}: <code>~link @item</code> from it, or <code>{"{field: value}"}</code> to change it.</> : null}
        </p>
        <div className="quick-strip" aria-label="Suggestions">
          {offered.map((s) => <button key={s.label} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s.insert)}>{s.label}</button>)}
          {word && offered.length === 0 && <span className="sub">{word.symbol === "@" ? "New item: give it a :kind" : "No match"}</span>}
        </div>
        <textarea
          ref={box}
          className="quick-text"
          value={text}
          rows={8}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder={startName ? "~road @Nuln\n~in @Averland" : "@Market Cross :place\n  ~road {length: 12} @Averheim\n    ~road @Kleindorf\n  ~in @Averland"}
          onChange={(e) => (setText(e.target.value), setCursor(e.target.selectionStart))}
          onSelect={(e) => setCursor(e.currentTarget.selectionStart)}
          onKeyDown={(e) => {
            if (e.key !== "Tab") return;
            e.preventDefault();
            const at = e.currentTarget.selectionStart;
            setText(text.slice(0, at) + "  " + text.slice(at));
            setCursor(at + 2);
            placeCursor.current = at + 2;
          }}
        />
        {result && result.problems.length > 0 && (
          <ul className="quick-problems">{result.problems.map((p) => <li key={p}>⚠ {p}</li>)}</ul>
        )}
        {result && result.problems.length === 0 && (
          <ul className="quick-readback">{result.readBack.map((l, i) => <li key={i} className={l.startsWith("NEW") ? "new" : ""}>{l}</li>)}</ul>
        )}
        <div className="buttons">
          <button className="primary" disabled={!result || result.problems.length > 0 || result.readBack.length === 0} onClick={build}>Build</button>
          <button onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
