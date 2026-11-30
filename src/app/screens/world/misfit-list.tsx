// Links that don't fit: the world-wide list (the Diagram's ⚠ button) and one link kind's (its card).
// Design: design/world-structure.md §11 (what can't be walked or looks wrong is flagged, not refused).
import type { Item } from "../../../items/items";
import type { Misfit } from "../../../world/kinds";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { SwipeRow } from "../../swipe";

// Links that don't fit (owner, 26 Nov: kept, but always flagged, strict or warn): each with why, its two ends to open, and swipe to remove the link.
export function MisfitList({ data, nav, misfits, save }: { data: AppData; nav: Nav; misfits: Misfit[]; save: (items: Item[]) => Promise<void> }) {
  const nameOf = (key: string) => data.items.find((i) => i.key === key)?.name ?? key;
  if (misfits.length === 0) return <p className="sub">Every link fits what its link kind takes.</p>;
  return (
    <>
      <p className="sub">Made before a rule changed, under a link kind that only warns, or from an upload (an item in two places in a tree, a loop). Change the rule (the link kind's page), move the items, or swipe a link away.</p>
      <ul className="list">
        {misfits.map((m) => (
          <li key={m.link.key}>
            <SwipeRow action="Remove link" onAction={() => save(data.items.filter((i) => i.key !== m.link.key))}>
              <div className="misfit-row">
                <span>
                  <button className="link" onClick={() => nav.open({ name: "place", key: m.link.from })}>{nameOf(m.link.from)}</button>{" "}
                  <button className="link sub" onClick={() => nav.open({ name: "link-kind", key: m.link.linkKind })}>{nameOf(m.link.linkKind)}</button>{" "}
                  <button className="link" onClick={() => nav.open({ name: "place", key: m.link.to })}>{nameOf(m.link.to)}</button>
                </span>
                <span className="sub warn">{m.why}</span>
              </div>
            </SwipeRow>
          </li>
        ))}
      </ul>
    </>
  );
}
