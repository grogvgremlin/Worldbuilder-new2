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
import { linkKindAsRead, linkKindLine } from "./kinds";
import { valueByName } from "./template-values";
import { holderOf } from "./generic-items";
import { linkOf, thingOf } from "./lookups";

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

// A place's size as crossed as a network type: its own value (or its template's) of a field that network
// type measures by, else length, distance or miles; none, or not above 0: a point.
export function sizeOf(items: Item[], place: string, networkType: string): { field: string; value: number } | undefined {
  const thing = holderOf(items, place);
  if (!thing) return undefined;
  const ticked = (linkKindAsRead(items, networkType)?.fields ?? []).filter((f) => f.measures).map((f) => f.name);
  for (const field of [...ticked, "length", "distance", "miles"]) {
    const text = (valueByName(items, thing, field) ?? "").trim();
    const n = Number(text);
    if (text && Number.isFinite(n)) return n > 0 ? { field, value: n } : undefined;
  }
  return undefined;
}

// The network type a place is crossed as (owner, 13 Dec: "for a journey, the network first, overridden by
// item card, overridden by journey item setting"): the journey's crossing, else the item's, else what the
// network it's reached by says, else that network itself. Each only when it's a network type still there.
export function crossedAs(items: Item[], journey: Journey | undefined, place: string, by: Link): { networkType: string; from: "journey" | "item" | "network" | "arrived by" } {
  const ok = (k: string | undefined) => !!k && !!linkKindAsRead(items, k);
  const own = journey?.stretches?.find((s) => s.link === crossingKey(place))?.crossedAs;
  if (ok(own)) return { networkType: own!, from: "journey" };
  const item = thingOf(items, place)?.crossedAs;
  if (ok(item)) return { networkType: item!, from: "item" };
  const network = linkKindLine(items, by.linkKind).find((k) => k.crossedAs)?.crossedAs;
  if (ok(network)) return { networkType: network!, from: "network" };
  return { networkType: by.linkKind, from: "arrived by" };
}

// Each place the journey passes through that has a size, by its place on the route (1 to n − 2), with the
// connector it's crossed as.
export function crossingsOf(items: Item[], journey: Journey): Map<number, Link> {
  const out = new Map<number, Link>();
  for (let i = 1; i < journey.places.length - 1; i++) {
    const place = journey.places[i];
    const by = linkOf(items, journey.links[i - 1] ?? "");
    if (!by) continue;
    const { networkType } = crossedAs(items, journey, place, by);
    const size = sizeOf(items, place, networkType);
    if (!size) continue;
    out.set(i, { key: crossingKey(place), kind: "link", world: by.world, from: place, to: place, linkKind: networkType, fields: [{ field: size.field, value: String(size.value) }] } as Link);
  }
  return out;
}

// The items with the journey's crossings among them, so they're read as connectors are.
export function withCrossings(items: Item[], journey: Journey): Item[] {
  const made = [...crossingsOf(items, journey).values()].filter((l) => !items.some((i) => i.key === l.key));
  return made.length ? [...items, ...made] : items;
}
