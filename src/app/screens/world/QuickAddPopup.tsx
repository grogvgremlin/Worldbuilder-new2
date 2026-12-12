// Quick add (owner, 3 Dec): type lines, see them read back, then Build as one step. Suggestions for the
// word being typed (@ items, ~ link kinds, : kinds, { fields) open at the cursor (owner, 12 Dec: "options
// and selection at cursor rather than in bar"): ↑ ↓, then Enter or Tab; Esc closes.
// Core: src/world/quick.ts. Build log "3 Dec 2026: World — Quick add".
import { useLayoutEffect, useRef, useState } from "react";
import type { Item } from "../../../items/items";
import { quickAdd, quickSuggestions, wordAt, wordEndAt } from "../../../world/quick";
import { thingsIn } from "../../../world/world";
import { useCursorMenu } from "./cursor-menu";
import type { AppData } from "../../app-data";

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
  const offered = quickSuggestions(data.items, world, text, cursor).slice(0, 30);
  const word = wordAt(text, cursor);
  const startName = start ? thingsIn(data.items, world).find((t) => t.key === start)?.name : undefined;

  const pick = (insert: string) => {
    if (!word) return;
    const at = word.from + insert.length;
    setText(text.slice(0, word.from) + insert + text.slice(wordEndAt(text, cursor)));
    setCursor(at);
    placeCursor.current = at;
  };
  const { menu, onKeyDown: menuKeys } = useCursorMenu(box, offered, word && offered.length ? word.from : undefined, (o) => pick(o.insert));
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
          <code>@item</code> <code>:template</code> <code>+feature</code> <code>~link</code> <code>{"{field: value}"}</code> <code>#tag</code>. A new item template: <code>:market&lt;place: goods&gt;</code>; a new feature: <code>+toll house&lt;defences: keeper&gt;</code>; its name here: <code>+port "Jelly Wharf"</code>; a field two features share: <code>{"{walls.height: 10}"}</code>. Indent a <code>~link</code> line under the item it comes from; a line of only <code>:template</code> <code>{"{fields}"}</code> <code>#tags</code> changes the item above.{startName ? <> Here, lines at the left edge are about {startName}: <code>~link @item</code> from it, or <code>{"{field: value}"}</code> to change it.</> : null}
        </p>
        <div className="cursor-host">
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
            if (menuKeys(e)) return;
            if (e.key !== "Tab") return;
            e.preventDefault();
            const at = e.currentTarget.selectionStart;
            setText(text.slice(0, at) + "  " + text.slice(at));
            setCursor(at + 2);
            placeCursor.current = at + 2;
          }}
        />
        {menu}
        </div>
        {word && offered.length === 0 && <p className="sub">{word.symbol === "@" ? "New item: give it a :template" : "No match"}</p>}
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
