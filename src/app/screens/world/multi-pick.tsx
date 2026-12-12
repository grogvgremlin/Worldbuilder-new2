// A drop-down that picks several (owner, 12 Dec: "if you want to keep the drop down in card allow it to
// select multiple"; "a drop down to choose which groups to display"): the chosen named on the button; a
// tick list opens under it.
import { useEffect, useRef, useState } from "react";

export type PickOption = { key: string; name: string; note?: string };

export function MultiPick({ label, options, chosen, set, none = "(none)", disabled, all }: {
  label?: string; options: PickOption[]; chosen: string[]; set: (keys: string[]) => void; none?: string; disabled?: boolean;
  all?: string; // a first line that ticks or clears every one ("All groups")
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // A tap outside closes it.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const names = options.filter((o) => chosen.includes(o.key)).map((o) => o.name);
  const words = all && names.length === options.length && options.length > 0 ? all : names.join(", ") || none;
  const flip = (key: string) => set(chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key]);
  return (
    <div className="multi-pick" ref={ref}>
      {label && <span className="label">{label}</span>}
      {/* Not editing: the words alone (a locked card hides its buttons). */}
      {disabled ? <span className="multi-pick-words">{words}</span> : (
        <button type="button" className="multi-pick-button" onClick={() => setOpen(!open)}>
          <span className="multi-pick-words">{words}</span> <span aria-hidden>▾</span>
        </button>
      )}
      {open && !disabled && (
        <div className="multi-pick-list">
          {all && <label className="choice"><input type="checkbox" checked={names.length === options.length} onChange={() => set(names.length === options.length ? [] : options.map((o) => o.key))} /> <b>{all}</b></label>}
          {options.map((o) => (
            <label key={o.key} className="choice"><input type="checkbox" checked={chosen.includes(o.key)} onChange={() => flip(o.key)} /> {o.name}{o.note && <span className="sub"> · {o.note}</span>}</label>
          ))}
          {options.length === 0 && <p className="sub">None yet.</p>}
        </div>
      )}
    </div>
  );
}
