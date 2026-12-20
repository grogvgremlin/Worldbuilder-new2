// Fields of an item's or connector's own, defined there (owner, 8 Dec: "Why don't we have a standard
// 'add a field' pop up with the raft of things asked for. An items field inputs are different to a
// features are different to a features when adding in the instance. Having a single component should
// simplify?"). A field no template or feature defines keeps its definition (hint, other names, words,
// allowed values) in the holder's `fieldDefs`, so it can be there before it has a value:
//   - `of` absent: the item's (or connector's) own field;
//   - `of` a feature (`copy`, a named second copy): a field added to that feature here only.
// Its value stays where values are kept: an item's `fields`; a connector's `fields` (its own) or
// `values` (a feature's).
// Build log "8 Dec 2026: World — one field pop-up".

import type { Item, Link, OwnFieldDef, Thing, ThingField } from "../items/items";
import { itemOf } from "./lookups";

type Holder = Thing | Link;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const isHolder = (i: Item): i is Holder => i.kind === "thing" || i.kind === "link";
const sameSlot = (d: { of?: string; copy?: string }, of?: string, copy?: string) => d.of === of && d.copy === copy;

export function ownFieldDefs(items: Item[], holderKey: string, of?: string, copy?: string): OwnFieldDef[] {
  const h = itemOf(items, holderKey);
  return h && isHolder(h) ? (h.fieldDefs ?? []).filter((d) => sameSlot(d, of, copy)) : [];
}

function changed(items: Item[], key: string, change: (h: Holder) => Holder): Item[] {
  return items.map((i) => {
    if (!isHolder(i) || i.key !== key) return i;
    const out = change(i);
    if (out.fieldDefs && !out.fieldDefs.length) delete out.fieldDefs;
    return out;
  });
}

// The values of this slot's fields, renamed or removed. An item keeps all its values in `fields`; a
// connector its own in `fields` and a feature's in `values`.
function withValues(h: Holder, of: string | undefined, copy: string | undefined, change: (v: { field: string }) => { field: string } | null): Holder {
  const apply = <T extends { field: string; of?: string; copy?: string }>(list: T[], mine: (v: T) => boolean): T[] =>
    list.flatMap((v) => (mine(v) ? [change(v) as T | null].filter((x): x is T => !!x) : [v]));
  if (h.kind === "thing") return { ...h, fields: apply<ThingField>(h.fields, (v) => sameSlot(v, of, copy)) };
  if (of === undefined) return { ...h, fields: apply(h.fields ?? [], () => true) };
  return { ...h, values: apply<ThingField>(h.values ?? [], (v) => sameSlot(v, of, copy)) };
}

// Adds or changes a field of its own. `was`: its name before, when changing it (its values follow a
// new name). A name already used in the slot (`taken`, the fields shown beside it) is refused.
export function setOwnField(items: Item[], holderKey: string, def: OwnFieldDef, was: string | undefined, taken: string[]): { items: Item[]; problem?: string } {
  const name = def.name.trim();
  if (!name) return { items, problem: "the field needs a name" };
  if (taken.some((t) => same(t, name) && !(was && same(was, t)))) return { items, problem: `there's a field called ${name} here already` };
  const clean: OwnFieldDef = { ...def, name };
  return {
    items: changed(items, holderKey, (h) => {
      const rest = (h.fieldDefs ?? []).filter((d) => !(sameSlot(d, def.of, def.copy) && same(d.name, was ?? name)));
      const renamed = was && !same(was, name) ? withValues(h, def.of, def.copy, (v) => (same(v.field, was) ? { ...v, field: name } : v)) : h;
      return { ...renamed, fieldDefs: [...rest, clean] };
    }),
  };
}

// Takes a field of its own away, with its values.
export function removeOwnField(items: Item[], holderKey: string, name: string, of?: string, copy?: string): Item[] {
  return changed(items, holderKey, (h) => {
    const kept = withValues(h, of, copy, (v) => (same(v.field, name) ? null : v));
    return { ...kept, fieldDefs: (h.fieldDefs ?? []).filter((d) => !(sameSlot(d, of, copy) && same(d.name, name))) };
  });
}
