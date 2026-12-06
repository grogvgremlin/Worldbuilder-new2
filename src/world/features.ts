// World: features, presets and packages on kinds and items (owner, 4–5 Dec).
// Design: build log "5 Dec 2026: World — features design"; the stored shape: build log "6 Dec 2026:
// World — F1a, the stored shape".
//
// A feature is what an item has (walls), with fields; a preset is a feature with values filled in
// (stone walls); a package lists features and presets (a fortified town). They're activated, not
// copied: an item, or a kind (a kind is a template), lists them in `features`, and a change to them
// reaches everything they're on. Here an item can:
//   - switch one off (`featuresOff`: a feature, or "route>feature", off only as that route brings it);
//   - set its own values (an item's in `fields`, a kind's in `values`, `of` the feature): a difference,
//     with Revert; a kind's own values reach its items and flavours, the nearest kind's first;
//   - relink (drop its differences) or detach (a local copy that no longer follows).
// One reading, featuresOf: an item's kinds first (their flavour lines from the top: flavours are
// sub-templates), then its own activations; each opened down to its features; a feature brought twice
// is shown once, from the first route that has it on.

import type { Feature, FeatureValue, Item, Link, Thing, ThingField, ThingKind } from "../items/items";
import { kindLine, linkKindLine } from "./kinds";

// What features sit on: an item, a template, or a connector (F4).
type Holder = Thing | ThingKind | Link;
const isHolder = (i: Item): i is Holder => i.kind === "thing" || i.kind === "thing-kind" || i.kind === "link";

// A feature as it reads on an item: by which route, whether it's off, and each field's value (its
// own, or from the preset on the way), with what it would be without its own. For the viewer: the
// preset it came by, and the groups it sits in, from the top (By type folds it under them).
export type ValueRead = { field: string; value: string; own: boolean; inherited?: string };
// `backOn`: switched off on a template above (its key) and back on here by hand: a difference.
export type FeatureRead = { feature: Feature; route: string[]; off: boolean; values: ValueRead[]; preset?: Feature; groups: Feature[]; backOn?: string };

// A clash on activating (owner, 5 Dec: "a clash asks"): a feature the new one brings is already on,
// brought by `there` (the activation it came by).
export type Clash = { feature: string; there: string };

// What an item may not take (F2; owner, 5 Dec): a feature outside the groups its kind allows, or one
// another rules out (`by`, the feature, preset or package with the rule). Strict ones are refused on
// activating; the rest go on and are flagged.
export type Misfit = { feature: string; why: string; strict: boolean; by?: string };

function featureOf(items: Item[], key: string): Feature | undefined {
  return items.find((i): i is Feature => i.kind === "feature" && i.key === key);
}

function holderOf(items: Item[], key: string): Holder | undefined {
  return items.find((i): i is Holder => isHolder(i) && i.key === key);
}

// What a feature, preset or package brings, each with its route below it and the preset on the way.
function opened(items: Item[], key: string, route: string[] = [], preset?: Feature): { feature: Feature; route: string[]; preset?: Feature }[] {
  const f = featureOf(items, key);
  if (!f || route.includes(key)) return [];
  const here = [...route, key];
  if (f.form === "feature") return [{ feature: f, route: here, preset }];
  if (f.form === "preset") return f.of ? opened(items, f.of, here, preset ?? f) : [];
  if (f.form === "package") return (f.has ?? []).flatMap((k) => opened(items, k, here, preset));
  return [];
}

// The features a feature, preset or package brings (a package: in its order).
export function featuresUnder(items: Item[], key: string): Feature[] {
  return [...new Map(opened(items, key).map((o) => [o.feature.key, o.feature])).values()];
}

// Where a holder's features come from, in order: its kinds' lines from the top, then itself. A kind's
// switch-offs reach down its line (linked all the way down): an activation by a kind carries the
// offs of that kind and the kinds below it, to the holder.
type Activation = { top: string; key: string; kindOffs: string[] };
function activations(items: Item[], holder: Holder): Activation[] {
  const own = (holder.features ?? []).map((f) => ({ top: f, key: f, kindOffs: [] }));
  if (holder.kind === "link") return own; // chosen on the connection; its network type only offers
  const kinds = holder.kind === "thing" ? holder.kinds : holder.flavourOf ? [holder.flavourOf] : [];
  const fromKinds = kinds.flatMap((k) => {
    const line = [...kindLine(items, holder.world, k)].reverse(); // from the top
    return line.flatMap((kind, n) => {
      const kindOffs = line.slice(n).flatMap((below) => below.featuresOff ?? []);
      return (kind.features ?? []).map((f) => ({ top: kind.key, key: f, kindOffs }));
    });
  });
  if (holder.kind === "thing-kind") return [...fromKinds, ...own];
  // An item also has: the feature each connector joins it at (one wharf for many), and, standing for
  // a connector, that connector's features (rolled across). Each comes by the connector's key.
  const joins = links(items, holder.world).flatMap((l) => (["from", "to"] as const).filter((end) => l[end] === holder.key).flatMap((end) => {
    const at = joinsAt(items, l.key, end);
    return at ? [{ top: l.key, key: at, kindOffs: [] }] : [];
  }));
  const stood = links(items, holder.world).filter((l) => l.asThing === holder.key).flatMap((l) => (l.features ?? []).map((f) => ({ top: l.key, key: f, kindOffs: l.featuresOff ?? [] })));
  return [...fromKinds, ...own, ...joins, ...stood];
}

function links(items: Item[], world: string): Link[] {
  return items.filter((i): i is Link => i.kind === "link" && i.world === world);
}

// The viewer's Connectors view (F5; mock-up 5 Dec: "the features the item's links join it at, each
// listing its links; one wharf takes the river both ways"): each feature with its connectors, in order.
export function joinsHere(items: Item[], thingKey: string): { feature: string; links: string[] }[] {
  const thing = items.find((i): i is Thing => i.kind === "thing" && i.key === thingKey);
  if (!thing) return [];
  const out: { feature: string; links: string[] }[] = [];
  for (const l of links(items, thing.world)) {
    for (const end of ["from", "to"] as const) {
      const at = l[end] === thingKey ? joinsAt(items, l.key, end) : undefined;
      if (!at) continue;
      const there = out.find((o) => o.feature === at);
      if (there) { if (!there.links.includes(l.key)) there.links.push(l.key); } else out.push({ feature: at, links: [l.key] });
    }
  }
  return out;
}

// Where a connector joins one end (F4): its own choice ("" for none), else its network type's default
// (a flavour reads its parent's).
export function joinsAt(items: Item[], linkKey: string, end: "from" | "to"): string | undefined {
  const link = items.find((i): i is Link => i.kind === "link" && i.key === linkKey);
  if (!link) return undefined;
  const chosen = end === "from" ? link.fromAt : link.toAt;
  if (chosen !== undefined) return chosen || undefined;
  return linkKindLine(items, link.linkKind).find((k) => k.joinsAt)?.joinsAt?.default || undefined;
}

// Off here, or off on a kind it comes through (as `route[1]`, the activation on that kind, brings it).
function isOff(holder: Holder, top: string, feature: string, kindOffs: string[] = [], onKind?: string): boolean {
  const off = holder.featuresOff ?? [];
  if (off.includes(feature) || off.includes(`${top}>${feature}`)) return true;
  return kindOffs.includes(feature) || (!!onKind && kindOffs.includes(`${onKind}>${feature}`));
}

// Every feature on a kind or item, once each, in the order first brought.
export function featuresOf(items: Item[], holderKey: string): FeatureRead[] {
  const holder = holderOf(items, holderKey);
  if (!holder) return [];
  const routes = activations(items, holder).flatMap((a) => opened(items, a.key).map((o) => ({ ...o, top: a.top, onKind: a.top === a.key ? undefined : a.key, kindOffs: a.kindOffs, route: a.top === a.key ? o.route : [a.top, ...o.route] })));
  const order = [...new Set(routes.map((r) => r.feature.key))];
  return order.map((key) => {
    const all = routes.filter((r) => r.feature.key === key);
    const on = all.find((r) => !isOff(holder, r.top, key, r.kindOffs, r.onKind));
    const r = on ?? all[0];
    const backOn = on && r.route.length === 1 ? offAbove(items, holder, key) : undefined;
    return { feature: r.feature, route: r.route, off: !on, values: valuesOf(items, holder, r.feature, r.preset), preset: r.preset, groups: groupsOf(items, r.feature), ...(backOn ? { backOn } : {}) };
  });
}

// The template above a holder that switches a feature off, if any (owner, 6 Dec: a template's
// switch-off reaches its items; one switched back on by hand is a difference).
function offAbove(items: Item[], holder: Holder, feature: string): string | undefined {
  return kindsAbove(items, holder).find((k) => (k.featuresOff ?? []).some((o) => o === feature || o.endsWith(`>${feature}`)))?.key;
}

// The groups a feature sits in, from the top (a loop in the groups stops there).
function groupsOf(items: Item[], feature: Feature): Feature[] {
  const out: Feature[] = [];
  for (let g = feature.in ? featureOf(items, feature.in) : undefined; g && !out.includes(g); g = g.in ? featureOf(items, g.in) : undefined) out.unshift(g);
  return out;
}

// A holder's own values: an item's in `fields`, a kind's in `values` (each `of` its feature).
function ownValues(holder: Holder): ThingField[] {
  return holder.kind === "thing" ? holder.fields : holder.values ?? [];
}

// The kinds a holder inherits values from, nearest first: an item's kinds and their lines; a kind's
// parents (its flavour line above it).
function kindsAbove(items: Item[], holder: Holder): ThingKind[] {
  if (holder.kind === "link") return [];
  if (holder.kind === "thing") return holder.kinds.flatMap((k) => kindLine(items, holder.world, k));
  return holder.flavourOf ? kindLine(items, holder.world, holder.flavourOf) : [];
}

function valuesOf(items: Item[], holder: Holder, feature: Feature, preset?: Feature): ValueRead[] {
  const own = ownValues(holder).filter((f) => f.of === feature.key);
  const above = kindsAbove(items, holder);
  return (feature.fields ?? []).map((field) => {
    const fromKind = [...above.flatMap((k) => k.values ?? []), ...stoodValues(items, holder)].find((v) => v.of === feature.key && v.field === field.name)?.value;
    const inherited = fromKind ?? preset?.values?.find((v) => v.field === field.name)?.value ?? "";
    const mine = own.find((f) => f.field === field.name);
    return mine ? { field: field.name, value: mine.value, own: true, inherited } : { field: field.name, value: inherited, own: false };
  });
}

// An item standing for a connector reads the connector's own values (rolled across).
function stoodValues(items: Item[], holder: Holder): ThingField[] {
  return holder.kind === "thing" ? links(items, holder.world).filter((l) => l.asThing === holder.key).flatMap((l) => l.values ?? []) : [];
}

function changed(items: Item[], key: string, change: (h: Holder) => Holder): Item[] {
  return items.map((i) => (isHolder(i) && i.key === key ? tidy(change(i)) : i));
}

// Empty lists aren't kept.
function tidy(h: Holder): Holder {
  const out = { ...h } as Record<string, unknown>;
  for (const f of ["features", "featuresOff", "values"]) if (Array.isArray(out[f]) && (out[f] as unknown[]).length === 0) delete out[f];
  return out as Holder;
}

// Activates a feature, preset or package on a kind or item. One its kind doesn't allow, or one ruled
// out by what's on (or ruling it out), strictly, is refused: nothing is done and `refused` says why.
// A feature it brings that's already on is a clash: nothing is done and the clashes come back, unless
// the choice is given — "there" keeps the one there (the new one's copy is switched off), "new" takes
// the new one (the other's is).
export function activateFeature(items: Item[], holderKey: string, key: string, choice?: "there" | "new"): { items: Item[]; clashes: Clash[]; refused: Misfit[] } {
  const holder = holderOf(items, holderKey);
  if (!holder || (holder.features ?? []).includes(key)) return { items, clashes: [], refused: [] };
  const onNow = featuresOf(items, holderKey).filter((f) => !f.off);
  const refused = featureMisfits(items, holderKey, key).filter((m) => m.strict);
  if (refused.length) return { items, clashes: [], refused };
  const clashes = featuresUnder(items, key).flatMap((f) => {
    const there = onNow.find((o) => o.feature.key === f.key);
    return there ? [{ feature: f.key, there: there.route[0] }] : [];
  });
  if (clashes.length && !choice) return { items, clashes, refused };
  const off = clashes.map((c) => (choice === "there" ? `${key}>${c.feature}` : `${c.there}>${c.feature}`));
  const back = (holder.featuresOff ?? []).filter((o) => o !== key);
  return { items: changed(items, holderKey, (h) => ({ ...h, features: [...(h.features ?? []), key], featuresOff: [...back, ...off] })), clashes, refused };
}

// The groups a holder's kind allows, read from its nearest kind with a rule (a flavour without one
// reads its parent's). An item of several kinds takes what any of them takes; one kind without a rule
// means anything. `warn` if any rule is only a warning.
function allowedFor(items: Item[], holder: Holder): { kinds: { name: string }[]; groups: string[]; warn: boolean } | undefined {
  if (holder.kind === "link") {
    const offers = linkKindLine(items, holder.linkKind).find((k) => k.connectorFeatures);
    return offers ? { kinds: [offers], groups: offers.connectorFeatures!, warn: false } : undefined;
  }
  const starts = holder.kind === "thing" ? holder.kinds : [holder.key];
  const rules = starts.map((k) => kindLine(items, holder.world, k).find((kind) => kind.featuresAllowed));
  if (rules.length === 0 || rules.some((r) => !r)) return undefined;
  const kinds = [...new Set(rules as ThingKind[])];
  return { kinds, groups: kinds.flatMap((k) => k.featuresAllowed!.groups), warn: kinds.some((k) => k.featuresAllowed!.warn) };
}

// What's wrong with what a holder has on (or would have, with `adding` activated too): features
// outside its kind's groups, and pairs ruled out (each pair once). With `adding`, only the misfits
// the new one brings.
export function featureMisfits(items: Item[], holderKey: string, adding?: string): Misfit[] {
  const holder = holderOf(items, holderKey);
  if (!holder) return [];
  const nameOf = (key: string) => items.find((i) => i.key === key)?.name ?? key;
  const now = featuresOf(items, holderKey).filter((f) => !f.off).map((f) => ({ feature: f.feature, route: f.route }));
  const added = adding ? opened(items, adding).filter((o) => !now.some((n) => n.feature.key === o.feature.key)).map((o) => ({ ...o, fresh: true })) : [];
  const all: { feature: Feature; route: string[]; fresh?: boolean }[] = [...now, ...added];
  const out: Misfit[] = [];
  const allowed = allowedFor(items, holder);
  if (allowed) {
    for (const r of all.filter((r) => !adding || r.fresh)) {
      if (items.find((i) => i.key === r.route[0])?.kind === "link") continue; // a connector's, rolled across or joined at: its own rules
      const marks = [...r.route, r.feature.key, ...groupsOf(items, r.feature).map((g) => g.key)];
      if (marks.some((m) => allowed.groups.includes(m))) continue;
      out.push({ feature: r.feature.key, strict: !allowed.warn, why: `${r.feature.name} isn't in what ${allowed.kinds.map((k) => k.name).join(" or ")} takes (${allowed.groups.map(nameOf).join(", ") || "nothing"})` });
    }
  }
  const marksOf = (r: (typeof all)[number]) => [...r.route, r.feature.key, ...groupsOf(items, r.feature).map((g) => g.key)];
  const seen = new Set<string>();
  for (const a of all) {
    for (const ruleKey of new Set([...a.route, a.feature.key])) {
      for (const rule of featureOf(items, ruleKey)?.precludes ?? []) {
        for (const b of all.filter((b) => b.feature.key !== a.feature.key && marksOf(b).includes(rule.feature))) {
          if (adding && !a.fresh && !b.fresh) continue;
          const pair = [a.feature.key, b.feature.key].sort().join("|");
          if (seen.has(pair)) continue;
          seen.add(pair);
          out.push({ feature: b.feature.key, by: ruleKey, strict: !rule.warn, why: `${nameOf(ruleKey)} rules out ${b.feature.name}` });
        }
      }
    }
  }
  return out;
}

// Switches a feature (or an activation) off or on here. Off: one activated here on its own goes; one
// brought by something else is marked off. On: unmarked; brought by nothing, activated.
export function setFeatureOn(items: Item[], holderKey: string, key: string, on: boolean): Item[] {
  const holder = holderOf(items, holderKey);
  if (!holder) return items;
  if (!on) {
    if ((holder.features ?? []).includes(key)) return changed(items, holderKey, (h) => ({ ...h, features: h.features!.filter((k) => k !== key), featuresOff: (h.featuresOff ?? []).filter((o) => !o.startsWith(`${key}>`)) }));
    return changed(items, holderKey, (h) => ({ ...h, featuresOff: [...(h.featuresOff ?? []).filter((o) => o !== key), key] }));
  }
  const unmarked = changed(items, holderKey, (h) => ({ ...h, featuresOff: (h.featuresOff ?? []).filter((o) => o !== key && !o.endsWith(`>${key}`)) }));
  return featuresOf(unmarked, holderKey).some((f) => f.feature.key === key && !f.off) ? unmarked : activateFeature(unmarked, holderKey, key, "new").items;
}

// A kind's or item's own value for a feature's field (a difference); blank takes it away.
export function setFeatureValue(items: Item[], holderKey: string, feature: string, field: string, value: string): Item[] {
  return changed(items, holderKey, (h) => {
    const rest = ownValues(h).filter((f) => !(f.of === feature && f.field === field));
    return withOwnValues(h, value.trim() ? [...rest, { of: feature, field, value }] : rest);
  });
}

function withOwnValues(h: Holder, values: ThingField[]): Holder {
  return h.kind === "thing" ? { ...h, fields: values } : { ...h, values };
}

// Back to what's inherited: one field's own value, or (no field) all of a feature's own values and
// its being off.
export function revertFeature(items: Item[], holderKey: string, feature: string, field?: string): Item[] {
  if (field) return setFeatureValue(items, holderKey, feature, field, "");
  const cleared = changed(items, holderKey, (h) => withOwnValues(h, ownValues(h).filter((f) => f.of !== feature)));
  // Back on by hand where a template switched it off: it goes, and the template's off holds again.
  const holder = holderOf(cleared, holderKey);
  const backOn = holder && (holder.features ?? []).includes(feature) && offAbove(cleared, holder, feature);
  return changed(cleared, holderKey, (h) => ({ ...h, features: backOn ? (h.features ?? []).filter((k) => k !== feature) : h.features, featuresOff: (h.featuresOff ?? []).filter((o) => o !== feature && !o.endsWith(`>${feature}`)) }));
}

// The kinds and items that differ from what a feature, preset or package gives them (owner, 5 Dec:
// editing one "lists the items that differ and asks whether to relink them"): those it reaches with
// their own values or offs for its features.
export function differencesFrom(items: Item[], key: string): { holder: string; features: string[] }[] {
  const under = featuresUnder(items, key).map((f) => f.key);
  return items
    .filter((i): i is Holder => isHolder(i) && featuresOf(items, i.key).some((f) => f.route.includes(key)))
    .map((h) => ({ holder: h.key, features: under.filter((f) => hasDifference(h, f) || (!!(h.features ?? []).includes(f) && !!offAbove(items, h, f))) }))
    .filter((d) => d.features.length > 0);
}

function hasDifference(h: Holder, feature: string): boolean {
  return ownValues(h).some((f) => f.of === feature) || (h.featuresOff ?? []).some((o) => o === feature || o.endsWith(`>${feature}`));
}

// Relinks kinds and items to a feature, preset or package: their differences for its features go.
export function relinkTo(items: Item[], holders: string[], key: string): Item[] {
  return featuresUnder(items, key).reduce((out, f) => holders.reduce((o, h) => revertFeature(o, h, f.key), out), items);
}

// Detaches an activation into a local copy (owner, 5 Dec): its features activated here on their own
// (those switched off left out), the preset values taken as this item's own; it no longer follows.
export function detachFeature(items: Item[], holderKey: string, key: string): Item[] {
  const holder = holderOf(items, holderKey);
  if (!holder || !(holder.features ?? []).includes(key)) return items;
  const brought = opened(items, key).filter((o) => !isOff(holder, key, o.feature.key));
  const own = ownValues(holder);
  const copied: ThingField[] = brought.flatMap((o) => (o.preset?.values ?? []).filter((v: FeatureValue) => o.feature.fields?.some((f) => f.name === v.field) && !own.some((f) => f.of === o.feature.key && f.field === v.field)).map((v) => ({ of: o.feature.key, field: v.field, value: v.value })));
  const features = [...new Set((holder.features ?? []).flatMap((k) => (k === key ? brought.map((o) => o.feature.key) : [k])))];
  const moved = changed(items, holderKey, (h) => ({ ...h, features, featuresOff: (h.featuresOff ?? []).filter((o) => !o.startsWith(`${key}>`)) }));
  // An off for a feature nothing brings any more goes too.
  const reached = new Set(featuresOf(moved, holderKey).map((f) => f.feature.key));
  const out = changed(moved, holderKey, (h) => ({ ...h, featuresOff: (h.featuresOff ?? []).filter((o) => reached.has(o.split(">").pop()!)) }));
  return copied.length ? changed(out, holderKey, (h) => withOwnValues(h, [...ownValues(h), ...copied])) : out;
}

// Removes a feature, preset, package or group. A feature's presets go with it; it leaves every package
// and activation; an item's own values for it stay, as one-off fields. A group's features and
// sub-groups move up to its own group.
export function removeFeature(items: Item[], key: string): Item[] {
  const gone = featureOf(items, key);
  if (!gone) return items;
  const presets = items.filter((i): i is Feature => i.kind === "feature" && i.form === "preset" && i.of === key).map((p) => p.key);
  const out = presets.reduce((o, p) => removeFeature(o, p), items);
  const keep = (k: string) => k !== key && !k.endsWith(`>${key}`) && !k.startsWith(`${key}>`);
  return out
    .filter((i) => i.key !== key)
    .map((i) => {
      if (i.kind === "feature") {
        const moved = i.in === key ? { ...i, in: gone.in } : i;
        return moved.has ? { ...moved, has: moved.has.filter(keep) } : moved;
      }
      if (!isHolder(i)) return i;
      const lists = tidy({ ...i, features: i.features?.filter(keep), featuresOff: i.featuresOff?.filter(keep) } as Holder);
      if (lists.kind === "thing") return { ...lists, fields: lists.fields.map((f) => (f.of === key ? { field: f.field, value: f.value } : f)) };
      return tidy({ ...lists, values: lists.values?.filter((v) => v.of !== key) });
    })
    .map((i) => (i.kind === "feature" && i.in === undefined ? withoutUndefined(i) : i));
}

function withoutUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}
