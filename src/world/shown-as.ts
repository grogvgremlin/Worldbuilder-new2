// Bulk updates (owner, 8 Dec: "change all shows as Baron to shows as Baroness"; "all could be a
// selection"): the items of one template that go by one of its names, and changing them in one go.
// Design: none yet: the owner's request of 8 Dec; World → Bulk.
import type { Item, Thing, ThingKind } from "../items/items";
import { kindNameFor } from "./kinds";
import { thingsIn } from "./world";

// The items of a template shown by `name` (the template's own name, or one of its other names).
export function itemsShownAs(items: Item[], world: string, kind: string, name: string): Thing[] {
  return thingsIn(items, world)
    .filter((t) => t.kinds.includes(kind) && kindNameFor(items, t, kind) === name)
    .sort((a, b) => a.name.localeCompare(b.name));
}

// These items shown by `name` for that template; its own name takes the other name off.
export function setShownAs(items: Item[], kind: string, keys: string[], name: string): Item[] {
  const template = items.find((i): i is ThingKind => i.kind === "thing-kind" && i.key === kind);
  if (!template) return items;
  return items.map((i) => {
    if (i.kind !== "thing" || !keys.includes(i.key) || !i.kinds.includes(kind)) return i;
    const rest = (i.kindNames ?? []).filter((n) => n.kind !== kind);
    const next = name === template.name ? rest : [...rest, { kind, name }];
    return { ...i, kindNames: next.length ? next : undefined };
  });
}
