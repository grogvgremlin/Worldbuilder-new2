// Suggestions at the cursor, not in a bar (owner, 12 Dec: "in quick add can you implement the options and
// selection at cursor rather than in bar"; for a model's formula: "autocomplete dropdown at cursor when
// typing"). A text box sits in a `.cursor-host` (position: relative); the menu opens under the word being
// typed. ↑ ↓ choose, Enter or Tab takes one, Esc closes; a tap takes one too.
import { useState, type KeyboardEvent, type RefObject } from "react";

export type CursorOption = { label: string; insert: string; note?: string };

// Where a character of a text box sits, in pixels from the box's top left (its scroll taken off): a copy
// of the box, laid out the same, measured up to that character.
export function caretAt(box: HTMLTextAreaElement | HTMLInputElement, index: number): { top: number; left: number; height: number } {
  const style = getComputedStyle(box);
  const mirror = document.createElement("div");
  const copy = ["fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "lineHeight", "textTransform", "wordSpacing", "textIndent", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "boxSizing", "tabSize"] as const;
  for (const p of copy) mirror.style[p] = style[p];
  mirror.style.position = "absolute";
  mirror.style.visibility = "hidden";
  mirror.style.top = "0";
  mirror.style.left = "-9999px";
  mirror.style.width = `${box.clientWidth + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth)}px`;
  const many = box instanceof HTMLTextAreaElement;
  mirror.style.whiteSpace = many ? "pre-wrap" : "pre";
  mirror.style.overflowWrap = many ? "break-word" : "normal";
  mirror.textContent = box.value.slice(0, index);
  const mark = document.createElement("span");
  mark.textContent = box.value.slice(index) || ".";
  mirror.appendChild(mark);
  document.body.appendChild(mirror);
  const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.3;
  const out = { top: mark.offsetTop - box.scrollTop, left: mark.offsetLeft - box.scrollLeft, height: lineHeight };
  document.body.removeChild(mirror);
  return out;
}

// The menu and the keys that drive it. `at`: where the word being typed starts (the menu sits under it);
// undefined: closed.
export function useCursorMenu(box: RefObject<HTMLTextAreaElement | HTMLInputElement | null>, options: CursorOption[], at: number | undefined, pick: (o: CursorOption) => void) {
  const [active, setActive] = useState(0);
  const [closedAt, setClosedAt] = useState<number | undefined>();
  const open = at !== undefined && options.length > 0 && closedAt !== at && !!box.current;
  const chosen = Math.min(active, options.length - 1);
  const take = (o: CursorOption) => (setActive(0), pick(o));

  const onKeyDown = (e: KeyboardEvent): boolean => {
    if (!open) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((chosen + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
      return true;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      take(options[chosen]);
      return true;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setClosedAt(at);
      return true;
    }
    return false;
  };

  let menu = null;
  if (open && box.current) {
    const c = caretAt(box.current, at!);
    const left = Math.max(0, Math.min(c.left, box.current.clientWidth - 200));
    menu = (
      <ul className="cursor-menu" style={{ top: box.current.offsetTop + c.top + c.height + 2, left: box.current.offsetLeft + left }} role="listbox">
        {options.map((o, n) => (
          <li key={`${o.label}|${n}`} role="option" aria-selected={n === chosen} className={n === chosen ? "on" : undefined}
            onMouseDown={(e) => e.preventDefault()} onClick={() => take(o)} onMouseEnter={() => setActive(n)}>
            {o.label}{o.note && <span className="sub"> · {o.note}</span>}
          </li>
        ))}
      </ul>
    );
  }
  return { menu, onKeyDown };
}
