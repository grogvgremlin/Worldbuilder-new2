// Choosing an item in a pop-up, filtered by template (owner, 12 Dec: "I think 'what moves' becomes a pop up,
// which contains drop downs of objects filtered by other drop downs with their template kind (same way as we
// have in other places - choosing kinds would show all items split by those kinds including flavours of)").
// The templates chosen are remembered for each use (what moves, transport) while the app is open; none
// chosen shows every item, under its first template. Used on a journey for what moves and the transport.
import { useState } from "react";
import type { Item, Thing } from "../../../items/items";
import type { Nav } from "../../App";
import { thingKindsIn, thingsIn } from "../../../world/world";
import { kindLine } from "../../../world/kinds";
import { inTreeOrder } from "./board-sources";
import { MultiPick } from "./multi-pick";
import { useRemembered } from "./remembered";

// Items under each chosen template: those of it or of any flavour of it. With none chosen, each item under
// its first template ("No template" last).
export function itemsByTemplate(items: Item[], world: string, chosen: string[], filter = ""): { kind: string; name: string; things: Thing[] }[] {
  const words = filter.trim().toLowerCase();
  const things = thingsIn(items, world).filter((t) => !words || t.name.toLowerCase().includes(words)).sort((a, b) => a.name.localeCompare(b.name));
  const kinds = thingKindsIn(items, world);
  const isOf = (t: Thing, kind: string) => t.kinds.some((k) => kindLine(items, world, k).some((x) => x.key === kind));
  if (chosen.length) {
    return chosen.flatMap((kind) => {
      const k = kinds.find((x) => x.key === kind);
      return k ? [{ kind, name: k.name, things: things.filter((t) => isOf(t, kind)) }] : [];
    });
  }
  const out = kinds.map((k) => ({ kind: k.key, name: k.name, things: things.filter((t) => t.kinds[0] === k.key) })).filter((g) => g.things.length);
  const none = things.filter((t) => !t.kinds.length || !kinds.some((k) => k.key === t.kinds[0]));
  return none.length ? [...out, { kind: "", name: "No template", things: none }] : out;
}

export function ItemPickPopup({ items, world, title, use, current, onPick, onNew, onClose }: {
  items: Item[]; world: string; title: string; use: string; current?: string;
  onPick: (key: string | undefined) => void; onNew?: () => void; onClose: () => void;
}) {
  const [chosen, setChosen] = useRemembered<string[]>(`item-pick:${world}:${use}`, []);
  const [filter, setFilter] = useState("");
  const templates = inTreeOrder(thingKindsIn(items, world).map((k) => ({ key: k.key, name: k.name, parent: k.flavourOf })));
  const depth = (key: string) => kindLine(items, world, key).length - 1;
  const groups = itemsByTemplate(items, world, chosen, filter);
  return (
    <div className="popup-back" onClick={onClose}>
      <div className="popup item-pick-popup" onClick={(e) => e.stopPropagation()}>
        <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
        <h2>{title}</h2>
        <MultiPick label="Templates" options={templates.map((t) => ({ key: t.key, name: `${"\u00a0\u00a0".repeat(depth(t.key))}${t.name}` }))} chosen={chosen} set={setChosen} none="(all items)" />
        <input className="filter" value={filter} placeholder="Find by name" aria-label="Find by name" onChange={(e) => setFilter(e.target.value)} />
        {groups.length === 0 && <p className="sub">Nothing here{chosen.length ? " under those templates" : ""}.</p>}
        {groups.map((g) => (
          <section key={g.kind || "none"} className="item-pick-group">
            <h3>{g.name} <span className="sub">({g.things.length})</span></h3>
            <ul className="list">
              {g.things.map((t) => (
                <li key={t.key} className={t.key === current ? "chosen" : ""}>
                  <button onClick={() => onPick(t.key)}>
                    <span className="title">{t.name}</span>
                    {chosen.length > 0 && t.kinds[0] !== g.kind && <span className="sub">{t.kinds.map((k) => kindLine(items, world, k)[0]?.name).filter(Boolean).join(", ")}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <div className="buttons">
          {current && <button onClick={() => onPick(undefined)}>Clear</button>}
          {onNew && <button onClick={onNew}>+ New item…</button>}
        </div>
      </div>
    </div>
  );
}

// A field that opens the pop-up: the chosen item's name (a link to its card), "Choose…" while editing.
export function ItemPickField({ items, nav, world, label, use, value, none, editing, set, onNew }: {
  items: Item[]; nav: Nav; world: string; label: string; use: string; value: string | undefined; none: string; editing: boolean;
  set: (key: string | undefined) => void; onNew?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const thing = value ? thingsIn(items, world).find((t) => t.key === value) : undefined;
  return (
    <div className="field pick-field">
      <span className="label">{label}</span>
      <span className="item-pick-value">
        {thing ? <button className="link" onClick={() => nav.open({ name: "place", key: thing.key })}>{thing.name}</button> : <span className="sub">{value ? "(gone)" : none}</span>}
        {editing && <> <button className="link" onClick={() => setOpen(true)}>Choose…</button></>}
      </span>
      {open && (
        <ItemPickPopup items={items} world={world} title={label} use={use} current={value}
          onPick={(key) => (setOpen(false), set(key))} onNew={onNew && (() => (setOpen(false), onNew()))} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}
