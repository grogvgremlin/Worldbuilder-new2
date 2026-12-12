// The World bar (owner, 26 Nov: "the navigation buttons disappear … and they jump around for diagram
// because of the screen widening: can they stay consistently placed, in a header as section links"):
// the world's sections (Diagram · Kinds; Items and Maps taken out 30 Nov) and, below, every screen on the way
// here, each tappable (owner, 26 Nov: "show the tree you've come from"). Fixed under the header.
// Find (owner, 30 Nov) sits beside the sections: any item, by name, other names, summary or tags;
// tap one to open its card. The matches drop down over the page, so the bar keeps its height.
import { useState } from "react";
import type { Screen } from "../../App";
import type { AppData } from "../../app-data";
import { findItems, worldOf } from "../../../world/world";
import { iconOf } from "../../../world/kinds";
import { recall, remember } from "./remembered";
import { itemName } from "../../../world/lookups";

const WORLD_TABS = [
  { id: "diagram", label: "Diagram" },
  { id: "kinds", label: "Kinds" },
  { id: "bulk", label: "Bulk" }, // bulk updates (owner, 8 Dec)
  { id: "settings", label: "Settings" }, // the world's own (owner, 12 Dec: "feels like we're starting to need a settings tab")
];

// The section open: one of the tabs; anything else kept from before (Items, Maps) reads as the Diagram.
export function worldTab(world: string): string {
  const kept = recall(`${world}|tab`, "diagram");
  return WORLD_TABS.some((t) => t.id === kept) ? kept : "diagram";
}

export function WorldBar({ data, stack, popTo, open }: { data: AppData; stack: Screen[]; popTo: (index: number) => void; open: (screen: Screen) => void }) {
  const world = data.openWorld ?? "";
  const [text, setText] = useState("");
  const found = findItems(data.items, world, text);
  const current = worldTab(world);
  const atRoot = stack.length < 2;
  const toTab = (tab: string) => {
    remember(`${world}|tab`, tab);
    popTo(0);
  };
  return (
    <nav className="world-bar">
      <span className="world-sections">
        {WORLD_TABS.map((t) => (
          <button key={t.id} className={atRoot && current === t.id ? "on" : ""} onClick={() => toTab(t.id)}>{t.label}</button>
        ))}
        <span className="world-find">
          <input type="search" placeholder="Find an item" aria-label="Find an item" value={text} onChange={(e) => setText(e.target.value)} />
          {text.trim() && (
            <ul className="world-find-list">
              {found.length === 0 && <li className="sub">Nothing called that.</li>}
              {found.slice(0, 30).map((t) => (
                <li key={t.key}>
                  <button onClick={() => (setText(""), open({ name: "place", key: t.key }))}>
                    {iconOf(data.items, t)} {t.name}
                    {t.summary && <span className="sub"> · {t.summary}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </span>
      </span>
      {!atRoot && (
        <span className="trail-steps">
          {stack.map((screen, n) => (
            <span key={n}>
              {n > 0 && <span className="trail-sep"> › </span>}
              {n < stack.length - 1 ? <button className="link" onClick={() => popTo(n)}>{labelOf(screen, data)}</button> : <b>{labelOf(screen, data)}</b>}
            </span>
          ))}
        </span>
      )}
    </nav>
  );
}

function labelOf(screen: Screen, data: AppData): string {
  const nameOf = (key: string) => itemName(data.items, key, "…");
  switch (screen.name) {
    case "world-root":
      return worldOf(data.items, data.openWorld ?? "")?.name ?? "Worlds";
    case "worlds":
      return "Worlds";
    case "place":
    case "thing-kind":
    case "link-kind":
    case "feature":
    case "model":
    case "event":
    case "event-template":
    case "field-package":
      return nameOf(screen.key);
    case "new-feature":
    case "new-kind":
    case "new-item":
    case "new-model":
    case "new-event":
    case "new-event-template":
    case "new-field-package":
      return "New";
    case "link": {
      const link = data.items.find((i) => i.key === screen.key);
      return link && link.kind === "link" ? `${nameOf(link.from)} – ${nameOf(link.to)}` : "Link";
    }
    default:
      return "…";
  }
}
