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
export function MisfitList({ data, nav, misfits, save }: { data: AppData; nav: Nav; misfits: Misfit[]; save: (items: Item[]) => Promise<void> }) {
  const nameOf = (key: string) => data.items.find((i) => i.key === key)?.name ?? key;
  if (misfits.length === 0) return <p className="sub">Nothing flagged.</p>;
  return (
    <>
      <p className="sub">Flagged, never removed. Change the rule (the link kind's page), the values or the items, or swipe a link away.</p>
      <ul className="list">
        {misfits.map((m, n) => {
          const link = m.link;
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
                  <button className="link" onClick={() => nav.open({ name: "place", key: m.item! })}>{nameOf(m.item)}</button>
                ) : null}
              </span>
              <span className={`sub flag-why-${m.level}`}>{m.why}</span>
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
