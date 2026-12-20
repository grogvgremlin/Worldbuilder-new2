// World → Bulk: changes to many items at once (owner, 8 Dec: "bulk updates tab: change all shows as
// Baron to shows as Baroness"; "all could be a selection"). For now one change: what the items of one
// template are shown as (its own name or one of its other names). Every item it would change is
// listed, ticked; untick some, or keep only those selected on the Diagram.
import { useState } from "react";
import type { Item } from "../../../items/items";
import type { AppData } from "../../app-data";
import { thingKindsIn } from "../../../world/world";
import { itemsShownAs, setShownAs } from "../../../world/shown-as";
import { recall } from "./remembered";
import { counted } from "../../words";

export function BulkScreen({ data, world, save }: { data: AppData; world: string; save: (items: Item[]) => Promise<void> }) {
  const templates = thingKindsIn(data.items, world).filter((k) => (k.otherNames ?? []).length > 0);
  const [kind, setKind] = useState(templates[0]?.key ?? "");
  const template = templates.find((k) => k.key === kind) ?? templates[0];
  const names = template ? [template.name, ...(template.otherNames ?? [])] : [];
  const [from, setFrom] = useState(names[1] ?? names[0] ?? "");
  const [to, setTo] = useState(names[0] ?? "");
  const shownFrom = names.includes(from) ? from : names[0];
  const shownTo = names.includes(to) ? to : names[0];
  const found = template ? itemsShownAs(data.items, world, template.key, shownFrom) : [];
  const [unticked, setUnticked] = useState<string[]>([]);
  const ticked = found.filter((t) => !unticked.includes(t.key)).map((t) => t.key);
  const onDiagram = recall<string[]>(`${world}|selected`, []).filter((k) => found.some((t) => t.key === k));
  const [done, setDone] = useState("");

  if (!template) return <p className="sub">No item template has other names yet (a template's card: Also called). Bulk changes to what items are shown as need one.</p>;
  const pick = (k: string) => (setKind(k), setUnticked([]), setDone(""));
  const apply = async () => {
    await save(setShownAs(data.items, template.key, ticked, shownTo));
    setDone(`${counted(ticked.length, "item")} now shown as ${shownTo}.`);
    setUnticked([]);
  };
  return (
    <div className="bulk card">
      <h2>Shown as</h2>
      <p className="sub">What items of a template are shown as: its own name or one of its other names.</p>
      <div className="bulk-choice">
        <label>Template <select value={template.key} onChange={(e) => pick(e.target.value)}>{templates.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}</select></label>
        <label>From <select value={shownFrom} onChange={(e) => (setFrom(e.target.value), setUnticked([]), setDone(""))}>{names.map((n) => <option key={n}>{n}</option>)}</select></label>
        <label>To <select value={shownTo} onChange={(e) => (setTo(e.target.value), setDone(""))}>{names.map((n) => <option key={n}>{n}</option>)}</select></label>
      </div>
      {found.length === 0 ? (
        <p className="sub">No {template.name} is shown as {shownFrom}.</p>
      ) : (
        <>
          <p className="sub">
            {ticked.length} of {found.length} ticked · <button className="link" onClick={() => setUnticked([])}>All</button> · <button className="link" onClick={() => setUnticked(found.map((t) => t.key))}>None</button>
            {onDiagram.length > 0 && <> · <button className="link" onClick={() => setUnticked(found.map((t) => t.key).filter((k) => !onDiagram.includes(k)))}>Only the {onDiagram.length} selected on the Diagram</button></>}
          </p>
          <ul className="bulk-list">
            {found.map((t) => (
              <li key={t.key}>
                <label className="choice"><input type="checkbox" checked={!unticked.includes(t.key)} onChange={() => setUnticked(unticked.includes(t.key) ? unticked.filter((k) => k !== t.key) : [...unticked, t.key])} /> {t.name}</label>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="buttons">
        <button className="primary" disabled={ticked.length === 0 || shownFrom === shownTo} onClick={apply}>Change {ticked.length} to {shownTo}</button>
      </div>
      {done && <p className="sub">{done}</p>}
    </div>
  );
}
