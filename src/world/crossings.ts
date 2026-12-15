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
import { kindLine, linkKindAsRead, linkKindIs } from "./kinds";
import { valueByName } from "./template-values";
import { holderOf } from "./generic-items";
import { modelOf, thingOf } from "./lookups";
import { amountName, boundModel, HOW_FAST, JOURNEY } from "./journey-models";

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

// A place's size: its own value (or its template's) of a field the network type it's crossed as measures by,
// else length, distance or miles; none, or not above 0: a point.
export function sizeOf(items: Item[], place: string, networkType: string | undefined): { field: string; value: number } | undefined {
  const thing = holderOf(items, place);
  if (!thing) return undefined;
  const ticked = networkType ? (linkKindAsRead(items, networkType)?.fields ?? []).filter((f) => f.measures).map((f) => f.name) : [];
  for (const field of [...ticked, "length", "distance", "miles"]) {
    const text = (valueByName(items, thing, field) ?? "").trim();
    const n = Number(text);
    if (text && Number.isFinite(n)) return n > 0 ? { field, value: n } : undefined;
  }
  return undefined;
}

// A place's own amount of a field (or its template's), for a model that's a rate of it; not above 0: none.
function ownAmount(items: Item[], place: string, field: string): { field: string; value: number } | undefined {
  const thing = holderOf(items, place);
  const text = thing ? (valueByName(items, thing, field) ?? "").trim() : "";
  const n = Number(text);
  return text && Number.isFinite(n) && n > 0 ? { field, value: n } : undefined;
}

// The network type a place is crossed as (owner, 13 Dec: "We had a three step waterfall. I wouldn't want
// arrival by boat translate into moving across the town by boat"): the journey's crossing, else the item's,
// else its item template's (a flavour reads its parent's). Each only when it's a network type still there.
// None: crossed with the journey's own settings; how it was reached never carries in.
export function crossedAs(items: Item[], journey: Journey | undefined, place: string): { networkType?: string; from: "journey" | "item" | "template" | "none" } {
  const ok = (k: string | undefined): k is string => !!k && !!linkKindAsRead(items, k);
  const own = journey?.stretches?.find((s) => s.link === crossingKey(place))?.crossedAs;
  if (ok(own)) return { networkType: own, from: "journey" };
  const thing = thingOf(items, place);
  if (ok(thing?.crossedAs)) return { networkType: thing!.crossedAs, from: "item" };
  for (const k of thing?.kinds ?? []) {
    const set = kindLine(items, thing!.world, k).find((x) => ok(x.crossedAs))?.crossedAs;
    if (set) return { networkType: set, from: "template" };
  }
  return { from: "none" };
}

// Each place the journey passes through that has a size, by its place on the route (1 to n − 2), with the
// connector it's crossed as (no network type: linkKind "").
export function crossingsOf(items: Item[], journey: Journey): Map<number, Link> {
  const out = new Map<number, Link>();
  const top = journey.setup ? modelOf(items, journey.setup.model) : boundModel(items, journey, JOURNEY, HOW_FAST);
  for (let i = 1; i < journey.places.length - 1; i++) {
    const place = journey.places[i];
    const thing = thingOf(items, place);
    if (!thing) continue;
    const { networkType } = crossedAs(items, journey, place);
    // The crossing's own model decides whether it's crossed and by what (owner, 15 Dec: legs can mix model
    // types, "nodes for one stage, paths for another"): its leg's, else its network type's on the journey,
    // else the journey's. A rate of another field (owner, 13 Dec): crossed by the place's amount of it. By
    // nodes, a node's size is ignored: each counts once (owner, 14 Dec: "fold the size fix").
    const model = crossingModel(items, journey, place, networkType) ?? top;
    if (model?.measure === "places") continue;
    const of = amountName(model);
    const size = of && of !== "length" ? ownAmount(items, place, of) : sizeOf(items, place, networkType);
    if (!size) continue;
    out.set(i, { key: crossingKey(place), kind: "link", world: thing.world, from: place, to: place, linkKind: networkType ?? "", fields: [{ field: size.field, value: String(size.value) }] } as Link);
  }
  return out;
}

// The model a crossing's leg is set to, as journeys.ts reads it for any leg: its own set-up or model, else
// its network type's on the journey; undefined for the journey's own.
function crossingModel(items: Item[], journey: Journey, place: string, networkType: string | undefined) {
  const stretch = (journey.stretches ?? []).find((s) => s.link === crossingKey(place));
  const net = networkType ? (journey.networks ?? []).find((n) => linkKindIs(items, networkType, n.networkType)) : undefined;
  const stored = stretch?.setup ?? (stretch?.model ? undefined : net?.setup);
  return modelOf(items, stored ? stored.model : (stretch?.model ?? net?.model));
}

// The items with the journey's crossings among them, so they're read as connectors are.
export function withCrossings(items: Item[], journey: Journey): Item[] {
  const made = [...crossingsOf(items, journey).values()].filter((l) => !items.some((i) => i.key === l.key));
  return made.length ? [...items, ...made] : items;
}
