// What's flagged in a world: the world-wide list (the Diagram's flag buttons) and one link kind's (its
// card). Three levels (owner, 1 Dec): red triangle = breaks things, yellow triangle = out of place,
// outlined triangle = information. Red first, then yellow, then information.
// Design: design/world-structure.md §11 (what can't be walked or looks wrong is flagged, not refused).
import type { Item } from "../../../items/items";
import type { Misfit } from "../../../world/kinds";
import type { Level } from "../../../world/positions";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { SwipeRow } from "../../swipe";
import { viewOfFlag } from "../../../world/views";
import { remember } from "./remembered";
import { useState } from "react";
import { pathOf } from "../../../world/places";

export type FlagView = NonNullable<ReturnType<typeof viewOfFlag>>;

// Shows a flag's view on the Diagram from elsewhere (a kind's card): the view is set as remembered,
// then the Diagram opens. The Diagram itself passes its own, which also picks the items.
function showFromElsewhere(nav: Nav, world: string, v: FlagView) {
  remember(`${world}|view-type`, v.type);
  if (v.type === "tree") (remember(`${world}|tree`, v.kind), remember(`${world}|view-trees`, [v.kind]));
  if (v.type === "network") remember(`${world}|view-networks`, [v.kind]);
  if (v.type === "group") remember(`${world}|view-groups`, [v.kind]);
  remember(`${world}|tab`, "diagram");
  nav.popTo(0);
}

export const LEVEL_WORDS: Record<Level, string> = { break: "Breaks things", warn: "Out of place", info: "Information" };

// The triangle for a level: red or yellow filled, or outlined.
export function FlagIcon({ level }: { level: Level }) {
  return (
    <svg className={`flag-icon flag-${level}`} viewBox="0 0 20 18" width="1.05em" height="0.95em" aria-label={LEVEL_WORDS[level]} role="img">
      <path d="M10 1.5 L18.6 16.5 L1.4 16.5 Z" strokeLinejoin="round" />
      <path className="mark" d="M10 6.5 V11 M10 13.4 V13.6" strokeLinecap="round" />
    </svg>
  );
}

// One button per level that has flags: the triangle and how many.
export function FlagButtons({ flags, onOpen }: { flags: Misfit[]; onOpen: () => void }) {
  const levels: Level[] = ["break", "warn", "info"];
  return (
    <>
      {levels.map((level) => {
        const n = flags.filter((f) => f.level === level).length;
        return n ? (
          <button key={level} className="tool flag-tool" aria-label={`${n} ${LEVEL_WORDS[level].toLowerCase()}`} onClick={onOpen}>
            <FlagIcon level={level} /> {n}
          </button>
        ) : null;
      })}
    </>
  );
}

// Each flag: its triangle, what it's about (both ends of a link, or the item), why; swipe a link away.
export function MisfitList({ data, nav, misfits, save, onShow, onZoom }: { data: AppData; nav: Nav; misfits: Misfit[]; save: (items: Item[]) => Promise<void>; onShow?: (v: FlagView) => void; onZoom?: (key: string, v: FlagView | undefined) => void }) {
  const nameOf = (key: string) => data.items.find((i) => i.key === key)?.name ?? key;
  const world = data.openWorld ?? "";
  // A flag on a template (what it takes, F2) opens the template's card; one on an item, the item's.
  const cardOf = (key: string) => (data.items.find((i) => i.key === key)?.kind === "thing-kind" ? ({ name: "thing-kind", key } as const) : ({ name: "place", key } as const));
  if (misfits.length === 0) return <p className="sub">Nothing flagged.</p>;
  return (
    <>
      <p className="sub">Flagged, never removed. Change the rule (the link kind's page), the values or the items, or swipe a link away.</p>
      <ul className="list">
        {misfits.map((m, n) => {
          const link = m.link;
          const view = viewOfFlag(data.items, world, m);
          const row = (
            <div className="misfit-row">
              <span>
                <FlagIcon level={m.level} />{" "}
                {link ? (
                  <>
                    <button className="link" onClick={() => nav.open({ name: "place", key: link.from })}>{nameOf(link.from)}</button>{" "}
                    <button className="link sub" onClick={() => nav.open({ name: "link", key: link.key })}>{nameOf(link.linkKind)}</button>{" "}
                    <button className="link" onClick={() => nav.open({ name: "place", key: link.to })}>{nameOf(link.to)}</button>
                  </>
                ) : m.item ? (
                  <button className="link" onClick={() => nav.open(cardOf(m.item!))}>{nameOf(m.item)}</button>
                ) : null}
              </span>
              <span className={`sub flag-why-${m.level}`}>{m.why}</span>
              {/* What to do about it (owner, 6 Dec: "open the card, or open the tree"). */}
              <span className="flag-offers">
                <button className="link" onClick={() => nav.open(link ? { name: "link", key: link.key } : cardOf(m.item!))}>Open card</button>
                {view && <> · <button className="link" onClick={() => (onShow ? onShow(view) : showFromElsewhere(nav, world, view))}>Open the {view.type} ({nameOf(view.kind)})</button></>}
                {/* On the Diagram: centred on it (owner, 8 Dec). A link's flag goes to the end it's from. */}
                {onZoom && (link || m.item) && data.items.find((i) => i.key === (link ? link.from : m.item))?.kind === "thing" && <> · <button className="link" onClick={() => onZoom(link ? link.from : m.item!, view)}>Zoom to</button></>}
              </span>
              {m.similar && <SimilarItems data={data} nav={nav} keys={m.similar} />}
            </div>
          );
          return (
            <li key={`${link?.key ?? m.item}-${n}`}>
              {link ? <SwipeRow action="Remove link" onAction={() => save(data.items.filter((i) => i.key !== link.key))}>{row}</SwipeRow> : row}
            </li>
          );
        })}
      </ul>
    </>
  );
}

// Identical items (owner, 6 Dec: "a click that brings up all similar items"): each with where it sits
// (its line in the first tree) and its kinds, to tell them apart, and Open card.
function SimilarItems({ data, nav, keys }: { data: AppData; nav: Nav; keys: string[] }) {
  const [open, setOpen] = useState(false);
  const world = data.openWorld ?? "";
  const nameOf = (key: string) => data.items.find((i) => i.key === key)?.name ?? key;
  if (!open) return <button className="link similar-toggle" onClick={() => setOpen(true)}>Show all {keys.length} similar items</button>;
  return (
    <ul className="plain similar-items">
      {keys.map((k) => {
        const path = pathOf(data.items, world, k).slice(0, -1).map((t) => t.name);
        return (
          <li key={k}>
            <button className="link" onClick={() => nav.open({ name: "place", key: k })}>{nameOf(k)}</button>{" "}
            <span className="sub">{path.length ? `in ${path.join(" › ")}` : "at the top, or in no tree"}</span>
          </li>
        );
      })}
    </ul>
  );
}
