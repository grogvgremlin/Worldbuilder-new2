// World → every card: "Inside / made from this" (owner, 6 Dec: "cards should note their child cards
// (all types)"). The reading is src/world/children.ts (madeFromThis); here each child is a button that
// opens its own card. Shown only when there's something.
import type { Item } from "../../../items/items";
import { madeFromThis } from "../../../world/children";
import { linkTitle } from "../../../world/links";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { CardFold, type Card } from "./card-fold";
import { itemOf } from "../../../world/lookups";

export function ChildCards({ data, nav, holder, card }: { data: AppData; nav: Nav; holder: string; card: Card }) {
  const groups = madeFromThis(data.items, holder);
  if (groups.length === 0) return null;
  const count = groups.reduce((n, g) => n + g.keys.length, 0);
  return (
    <CardFold card={card} id="children" title={`Inside / made from this (${count})`}>
      {groups.map((g) => (
        <div key={g.label} className="child-cards">
          <div className="sub field-group">{g.label} ({g.keys.length})</div>
          <div className="chips">
            {g.keys.map((k) => {
              const item = itemOf(data.items, k);
              return item ? <button key={k} onClick={() => open(nav, item)}>{nameOf(data.items, item)}</button> : null;
            })}
          </div>
        </div>
      ))}
    </CardFold>
  );
}

function nameOf(items: Item[], item: Item): string {
  if (item.kind === "link") return linkTitle(items, item);
  return "name" in item ? String(item.name) : (item as { key: string }).key;
}

function open(nav: Nav, item: Item) {
  if (item.kind === "thing") return nav.open({ name: "place", key: item.key });
  if (item.kind === "link") return nav.open({ name: "link", key: item.key });
  if (item.kind === "thing-kind" || item.kind === "link-kind" || item.kind === "feature") return nav.open({ name: item.kind, key: item.key });
}
