// Places with a size (owner, 13 Dec: "Things connect at the edge." … "treat an item with size as a network
// in terms of a journey - the same options, etc. features drive things." … "1 is fine": the size is the
// place's own value of the field its connectors measure by). A journey passing through a place with a size
// crosses it: a leg of its own, read as a connector is, with the place's features as that connector's.
// It ends at the edge for now: the first and last places aren't crossed. A place without a size is a point.
// Build log "13 Dec: size on items and places (agreed)".
//
// The crossing is a connector made for the journey only (never saved): from the place to itself, of the
// network type of the connector it arrived by, carrying the size. The journey's settings for it are kept
// by its key, as a stretch's are by its connector's.

import type { Item, Journey, Link } from "../items/items";
import { linkKindAsRead } from "./kinds";
import { valueByName } from "./template-values";
import { holderOf } from "./generic-items";
import { linkOf } from "./lookups";

const PREFIX = "@across:";

export function crossingKey(place: string): string {
  return `${PREFIX}${place}`;
}

export function isCrossingKey(key: string | undefined): boolean {
  return !!key?.startsWith(PREFIX);
}

export function crossingPlace(key: string): string {
  return key.slice(PREFIX.length);
}

// A place's size as crossed from a connector: its own value (or its template's) of a field the connector's
// network type measures by, else length, distance or miles; none, or not above 0: a point.
export function sizeOf(items: Item[], place: string, by: Link): { field: string; value: number } | undefined {
  const thing = holderOf(items, place);
  if (!thing) return undefined;
  const ticked = (linkKindAsRead(items, by.linkKind)?.fields ?? []).filter((f) => f.measures).map((f) => f.name);
  for (const field of [...ticked, "length", "distance", "miles"]) {
    const n = Number((valueByName(items, thing, field) ?? "").trim());
    if ((valueByName(items, thing, field) ?? "").trim() && Number.isFinite(n)) return n > 0 ? { field, value: n } : undefined;
  }
  return undefined;
}

// Each place the journey passes through that has a size, by its place on the route (1 to n − 2), with the
// connector it's crossed as.
export function crossingsOf(items: Item[], journey: Journey): Map<number, Link> {
  const out = new Map<number, Link>();
  for (let i = 1; i < journey.places.length - 1; i++) {
    const place = journey.places[i];
    const by = linkOf(items, journey.links[i - 1] ?? "");
    const size = by && sizeOf(items, place, by);
    if (!by || !size) continue;
    out.set(i, { key: crossingKey(place), kind: "link", world: by.world, from: place, to: place, linkKind: by.linkKind, fields: [{ field: size.field, value: String(size.value) }] } as Link);
  }
  return out;
}

// The items with the journey's crossings among them, so they're read as connectors are.
export function withCrossings(items: Item[], journey: Journey): Item[] {
  const made = [...crossingsOf(items, journey).values()].filter((l) => !items.some((i) => i.key === l.key));
  return made.length ? [...items, ...made] : items;
}
