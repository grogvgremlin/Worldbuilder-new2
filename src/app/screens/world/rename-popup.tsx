// Rename an item, or change its templates, from the Diagram without opening its card (owner's parked
// list: "The Diagram as a main editing tool … still to come: rename and change kind in place"). One
// selected box: Rename… in the selection bar or the long-press menu opens this. The name, then the
// world's templates as chips (on the card's pattern: tap to switch; the last can't come off), then Save.
// Core: changeThing (src/world/world.ts); Undo on the Diagram takes it back.
import { useState } from "react";
import type { Item } from "../../../items/items";
import { kindTree } from "../../../world/kinds";
import { thingOf } from "../../../world/lookups";
import { changeThing } from "../../../world/world";
import type { AppData } from "../../app-data";

export function RenamePopup({ data, thingKey, apply, onClose }: { data: AppData; thingKey: string; apply: (items: Item[]) => Promise<void> | void; onClose: () => void }) {
  const thing = thingOf(data.items, thingKey);
  const [name, setName] = useState(thing?.name ?? "");
  const [kinds, setKinds] = useState(thing?.kinds ?? []);
  const [problem, setProblem] = useState<string | undefined>();
  if (!thing) return null;
  const templates = kindTree(data.items, thing.world);
  const toggle = (key: string) => {
    if (kinds.length === 1 && kinds[0] === key) return setProblem("Every item has an item template: choose another before taking this one off.");
    setProblem(undefined);
    setKinds(kinds.includes(key) ? kinds.filter((k) => k !== key) : [...kinds, key]);
  };
  const save = async () => {
    const done = changeThing(data.items, thing.key, { name, kinds });
    if (done.problem) return setProblem(done.problem);
    await apply(done.items);
    onClose();
  };
  return (
    <div className="popup-back" onClick={onClose}>
      <div className="popup rename-popup" onClick={(e) => e.stopPropagation()}>
        <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
        <h2>Rename {thing.name}</h2>
        <input aria-label="Its name" style={{ width: "100%", boxSizing: "border-box" }} autoFocus value={name} onChange={(e) => (setName(e.target.value), setProblem(undefined))} onKeyDown={(e) => e.key === "Enter" && save()} />
        {templates.length > 1 && (
          <>
            <div className="sub">Item template{kinds.length === 1 ? "" : "s"}</div>
            <div className="chips">
              {templates.map(({ kind: k, depth }) => (
                <button key={k.key} className={kinds.includes(k.key) ? "on" : ""} onClick={() => toggle(k.key)}>{depth > 0 ? "↳ " : ""}{k.icon} {k.name}</button>
              ))}
            </div>
          </>
        )}
        {problem && <p className="sub warn">{problem}</p>}
        <div className="buttons">
          <button className="primary" disabled={!name.trim()} onClick={save}>Save</button>
          <button onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
