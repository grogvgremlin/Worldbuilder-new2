// What can move and what is a transport (owner, 10 Dec: "items should have a box which is 'Transport
// Type' - this list can be picked up by the transport drop down. Items should have a 'can move' option -
// this list can be picked up by the what moves drop down").
// Both sit on an item or on its item templates: the item's own wins, else the nearest template that
// says (a flavour before its parent). The journey's pickers list these first, then every other item,
// so nothing chosen before goes missing.
// Build log "10 Dec 2026: World — what moves, transport types, feature flavours".

import type { Item, Thing, ThingKind } from "../items/items";
import { kindLine } from "./kinds";
import { thingsIn } from "./world";

// The templates an item reads from, nearest first.
function templatesOf(items: Item[], thing: Thing): ThingKind[] {
  return thing.kinds.flatMap((k) => kindLine(items, thing.world, k));
}

// Whether it can be chosen as what moves: its own tick, else its templates'.
export function canMove(items: Item[], thing: Thing): boolean {
  if (thing.canMove !== undefined) return thing.canMove;
  return templatesOf(items, thing).find((k) => k.canMove !== undefined)?.canMove ?? false;
}

// What it is as a transport ("Cart"): its own, else its templates'. Blank: not a transport.
export function transportTypeOf(items: Item[], thing: Thing): string {
  if (thing.transportType?.trim()) return thing.transportType.trim();
  return templatesOf(items, thing).find((k) => k.transportType?.trim())?.transportType?.trim() ?? "";
}

// What a template says, or its parents' (for the template card's placeholder).
export function templateCanMove(items: Item[], kind: ThingKind): boolean | undefined {
  return kindLine(items, kind.world, kind.key).find((k) => k.canMove !== undefined)?.canMove;
}
export function templateTransportType(items: Item[], kind: ThingKind): string {
  return kindLine(items, kind.world, kind.key).find((k) => k.transportType?.trim())?.transportType?.trim() ?? "";
}

// The transport types used in a world, for suggestions as one is typed.
export function transportTypesIn(items: Item[], world: string): string[] {
  const named = items.flatMap((i) => ((i.kind === "thing" || i.kind === "thing-kind") && i.world === world && i.transportType?.trim() ? [i.transportType.trim()] : []));
  return [...new Set(named)].sort((a, b) => a.localeCompare(b));
}

// A choice in a picker, with the heading it sits under.
export type Choice = { key: string; name: string; group?: string };

const byName = (a: Thing, b: Thing) => a.name.localeCompare(b.name);

// What moves: those that can move first, then every other item.
export function moverChoices(items: Item[], world: string): Choice[] {
  const all = thingsIn(items, world).sort(byName);
  const movers = all.filter((t) => canMove(items, t));
  if (movers.length === 0) return all.map((t) => ({ key: t.key, name: t.name }));
  return [
    ...movers.map((t) => ({ key: t.key, name: t.name, group: "Can move" })),
    ...all.filter((t) => !movers.includes(t)).map((t) => ({ key: t.key, name: t.name, group: "Other items" })),
  ];
}

// Transport: those with a transport type first, by type ("Bessie (Cart)"), then every other item.
export function transportChoices(items: Item[], world: string): Choice[] {
  const all = thingsIn(items, world).sort(byName);
  const typed = all.filter((t) => transportTypeOf(items, t));
  if (typed.length === 0) return all.map((t) => ({ key: t.key, name: t.name }));
  return [
    ...typed.map((t) => ({ key: t.key, name: `${t.name} (${transportTypeOf(items, t)})`, group: "Transport" })),
    ...all.filter((t) => !typed.includes(t)).map((t) => ({ key: t.key, name: t.name, group: "Other items" })),
  ];
}
