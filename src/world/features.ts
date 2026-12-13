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

import type { Feature, FeatureValue, Item, KindField, Link, Thing, ThingField, ThingKind } from "../items/items";
import { kindLine, linkKindLine } from "./kinds";
import { featureAsRead, featureLineKeys } from "./feature-flavours";
import { thingOf, linkOf, thingKindOf, itemName, rememberedFor } from "./lookups";
import { linksIn } from "./world";

// Where a feature can go (owner, 7 Dec: tick boxes, either or both): its `on`, else the earlier `for`
// (absent: items). A preset follows its feature.
type FeatureFor = "items" | "connectors";
export function appliesTo(items: Item[], feature: Feature, which: FeatureFor): boolean {
  const stored = feature.form === "preset" && feature.of ? (items.find((i): i is Feature => i.kind === "feature" && i.key === feature.of) ?? feature) : feature;
  const base = featureAsRead(items, stored); // a flavour without its own: its parent's
  if (base.on) return base.on.includes(which);
  return (base.for ?? "items") === which;
}

// The change that ticks or unticks one place a feature can go.
export function withAppliesTo(items: Item[], feature: Feature, which: FeatureFor, on: boolean): Partial<Feature> {
  const now = (["items", "connectors"] as const).filter((w) => appliesTo(items, feature, w));
  const next = on ? [...new Set([...now, which])] : now.filter((w) => w !== which);
  return { on: (["items", "connectors"] as const).filter((w) => next.includes(w)), for: undefined };
}

// What features sit on: an item, a template, or a connector (F4).
type Holder = Thing | ThingKind | Link;
const isHolder = (i: Item): i is Holder => i.kind === "thing" || i.kind === "thing-kind" || i.kind === "link";

// A feature as it reads on an item: by which route, whether it's off, and each field's value (its
// own, or from the preset on the way), with what it would be without its own. For the viewer: the
// preset it came by, and the groups it sits in, from the top (By type folds it under them).
// `extra`: a field this holder added to the feature for itself (owner, 8 Dec: "add fields to the instance
// … specific to the card"), not one of the feature's own.
type ValueRead = { field: string; value: string; own: boolean; inherited?: string; extra?: boolean; def?: KindField };
// `backOn`: switched off on a template above (its key) and back on here by hand: a difference.
// A second copy of a feature (owner, 6 Dec) reads on its own: `copy`, its name here, or `needsName`;
// `nth`, which of its activation's copies it is. `id` tells reads apart (the feature key, or key#name).
export type FeatureRead = { feature: Feature; route: string[]; off: boolean; values: ValueRead[]; preset?: Feature; groups: Feature[]; backOn?: string; copy?: string; needsName?: boolean; nth?: number; id: string; name?: string; as?: string };
type Copy = { feature: string; from: string; nth?: number; name: string };

// A clash on activating (owner, 5 Dec: "a clash asks"): a feature the new one brings is already on,
// brought by `there` (the activation it came by).
export type Clash = { feature: string; there: string };

// What an item may not take (F2; owner, 5 Dec): a feature outside the groups its kind allows, or one
// another rules out (`by`, the feature, preset or package with the rule). Strict ones are refused on
// activating; the rest go on and are flagged.
export type Misfit = { feature: string; why: string; strict: boolean; by?: string };

// A feature as read: a flavour with its parent's fields (feature-flavours.ts). Never saved back as is.
export function featureOf(items: Item[], key: string): Feature | undefined {
  const f = items.find((i): i is Feature => i.kind === "feature" && i.key === key);
  return f && featureAsRead(items, f);
}

function holderOf(items: Item[], key: string): Holder | undefined {
  return thingOf(items, key) ?? linkOf(items, key) ?? thingKindOf(items, key); // by key, at once (large worlds, 13 Dec)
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
  const joins = linksAt(items, holder.world, holder.key).flatMap((l) => (["from", "to"] as const).filter((end) => l[end] === holder.key).flatMap((end) => {
    const at = joinsAt(items, l.key, end);
    return at ? [{ top: l.key, key: at, kindOffs: [] }] : [];
  }));
  const stood = standingFor(items, holder.world, holder.key).flatMap((l) => (l.features ?? []).map((f) => ({ top: l.key, key: f, kindOffs: l.featuresOff ?? [] })));
  return [...fromKinds, ...own, ...joins, ...stood];
}

function links(items: Item[], world: string): Link[] {
  return linksIn(items, world);
}

// The links with an item at one end or the other; the links an item stands for (Link.asThing). Each
// worked out once per list of items (large worlds, 13 Dec: every item read every link).
function linksAt(items: Item[], world: string, thing: string): Link[] {
  return rememberedFor(items, `links at|${world}`, () => {
    const out = new Map<string, Link[]>();
    for (const l of linksIn(items, world)) for (const end of new Set([l.from, l.to])) out.set(end, [...(out.get(end) ?? []), l]);
    return out;
  }).get(thing) ?? [];
}

function standingFor(items: Item[], world: string, thing: string): Link[] {
  return rememberedFor(items, `links standing for|${world}`, () => {
    const out = new Map<string, Link[]>();
    for (const l of linksIn(items, world)) if (l.asThing) out.set(l.asThing, [...(out.get(l.asThing) ?? []), l]);
    return out;
  }).get(thing) ?? [];
}

// The viewer's Connectors view (F5; mock-up 5 Dec: "the features the item's links join it at, each
// listing its links; one wharf takes the river both ways"): each feature with its connectors, in order.
export function joinsHere(items: Item[], thingKey: string): { feature: string; links: string[] }[] {
  const thing = thingOf(items, thingKey);
  if (!thing) return [];
  const out: { feature: string; links: string[] }[] = [];
  for (const l of linksAt(items, thing.world, thingKey)) {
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
  const link = linkOf(items, linkKey);
  if (!link) return undefined;
  const chosen = end === "from" ? link.fromAt : link.toAt;
  if (chosen !== undefined) return chosen || undefined;
  return usualJoin(linkKindLine(items, link.linkKind).find((k) => k.joinsAt)?.joinsAt);
}

// The usual feature a network type's connectors join an item at: the one set, or with none set and
// only one offered, that one (owner, 6 Dec: ticking it should be enough); "" set means nothing.
export function usualJoin(joins: { features: string[]; default?: string } | undefined): string | undefined {
  if (!joins) return undefined;
  if (joins.default !== undefined) return joins.default || undefined;
  return joins.features.length === 1 ? joins.features[0] : undefined;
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
  const counted = new Map<string, number>();
  const routes = activations(items, holder).flatMap((a) => opened(items, a.key).map((o) => {
    const at = `${a.top}|${o.feature.key}`;
    counted.set(at, (counted.get(at) ?? 0) + 1);
    return { ...o, top: a.top, nth: counted.get(at)!, onKind: a.top === a.key ? undefined : a.key, kindOffs: a.kindOffs, route: a.top === a.key ? o.route : [a.top, ...o.route] };
  }));
  // A copy named here (or on a template above), or a second within one activation, is its own;
  // the rest are one feature, shown once, from the first route that has it on.
  const names = copiesOf(items, holder);
  const nameOf = (r: (typeof routes)[number]) => names.find((c) => c.feature === r.feature.key && c.from === r.top && (c.nth ?? 1) === r.nth)?.name;
  const order: string[] = [];
  for (const r of routes) {
    const name = nameOf(r);
    const id = name ? `${r.feature.key}#${name}` : r.nth > 1 ? `${r.feature.key}#${r.top}:${r.nth}` : r.feature.key;
    if (!order.includes(id)) order.push(id);
  }
  return order.map((id) => {
    const key = id.split("#")[0];
    if (id !== key) {
      const r = routes.find((x) => x.feature.key === key && (nameOf(x) ? `${key}#${nameOf(x)}` : `${key}#${x.top}:${x.nth}`) === id)!;
      const copy = nameOf(r);
      const off = !!copy && isOff(holder, r.top, id, r.kindOffs, r.onKind);
      return { feature: r.feature, route: r.route, off, values: valuesOf(items, holder, r.feature, r.preset, copy), preset: r.preset, groups: groupsOf(items, r.feature), nth: r.nth, id, ...(copy ? { copy } : { needsName: true }) };
    }
    const all = routes.filter((r) => r.feature.key === key && !nameOf(r) && r.nth === 1);
    const on = all.find((r) => !isOff(holder, r.top, key, r.kindOffs, r.onKind));
    const r = on ?? all[0];
    const backOn = on && r.route.length === 1 ? offAbove(items, holder, key) : undefined;
    const named = "featureNames" in holder ? holder.featureNames?.find((n) => n.feature === key) : undefined;
    return { feature: r.feature, route: r.route, off: !on, values: valuesOf(items, holder, r.feature, r.preset), preset: r.preset, groups: groupsOf(items, r.feature), nth: 1, id, ...(backOn ? { backOn } : {}), ...(named?.name ? { name: named.name } : {}), ...(named?.as ? { as: named.as } : {}) };
  });
}

// The names given to copies: the holder's own, then its templates' (nearest first).
function copiesOf(items: Item[], holder: Holder): Copy[] {
  return [...(holder.copies ?? []), ...kindsAbove(items, holder).flatMap((k) => k.copies ?? [])];
}

// Names a second copy here (owner, 6 Dec: named "when hitting an instance", not in the package).
export function nameCopy(items: Item[], holderKey: string, read: FeatureRead, name: string): Item[] {
  const clean = name.trim();
  if (!clean) return items;
  const at = (c: Copy) => c.feature === read.feature.key && c.from === read.route[0] && (c.nth ?? 1) === (read.nth ?? 1);
  return changed(items, holderKey, (h) => ({ ...h, copies: [...(h.copies ?? []).filter((c) => !at(c)), { feature: read.feature.key, from: read.route[0], ...((read.nth ?? 1) > 1 ? { nth: read.nth } : {}), name: clean }] }));
}

// A feature's own name on an item or connector (owner, 7 Dec: "naming the feature on the instance"):
// the first of it; blank takes the name away. A second copy is named with nameCopy.
export function setFeatureName(items: Item[], holderKey: string, feature: string, name: string): Item[] {
  return withFeatureName(items, holderKey, feature, (n) => ({ ...n, name: name.trim() }));
}

// Which of the feature's names it goes by here (owner, 8 Dec: "if something … is known by an alias,
// that's what should be shown on the card … the aliases to pick from when it's attached"). Its own
// name, or blank, goes back to that.
export function setFeatureAlias(items: Item[], holderKey: string, feature: string, alias: string): Item[] {
  const f = featureOf(items, feature);
  const as = alias.trim() && f && alias.trim() !== f.name ? alias.trim() : undefined;
  return withFeatureName(items, holderKey, feature, (n) => (as ? { ...n, as } : { feature: n.feature, name: n.name }));
}

type FeatureName = { feature: string; name: string; as?: string };
function withFeatureName(items: Item[], holderKey: string, feature: string, change: (n: FeatureName) => FeatureName): Item[] {
  return changed(items, holderKey, (h) => {
    if (h.kind === "thing-kind") return h;
    const was = (h.featureNames ?? []).find((n) => n.feature === feature) ?? { feature, name: "" };
    const now = change(was);
    const rest = (h.featureNames ?? []).filter((n) => n.feature !== feature);
    return { ...h, featureNames: now.name || now.as ? [...rest, now] : rest };
  });
}

// One more of a feature or preset here, by hand, named (+ Another).
export function addCopy(items: Item[], holderKey: string, key: string, name: string): Item[] {
  const holder = holderOf(items, holderKey);
  const feature = opened(items, key)[0]?.feature;
  if (!holder || !feature || !name.trim()) return items;
  const nth = (holder.features ?? []).filter((k) => k === key).length + 1;
  return changed(items, holderKey, (h) => ({ ...h, features: [...(h.features ?? []), key], copies: [...(h.copies ?? []), { feature: feature.key, from: key, nth, name: name.trim() }] }));
}

// The template above a holder that switches a feature off, if any (owner, 6 Dec: a template's
// switch-off reaches its items; one switched back on by hand is a difference).
function offAbove(items: Item[], holder: Holder, feature: string): string | undefined {
  return kindsAbove(items, holder).find((k) => (k.featuresOff ?? []).some((o) => o === feature || o.endsWith(`>${feature}`)))?.key;
}

// The types a feature is in (owner, 12 Dec: several, as template groups): `in`, then `alsoIn`.
export function featureTypes(feature: Feature): string[] {
  return [...new Set([feature.in, ...(feature.alsoIn ?? [])].filter((k): k is string => !!k))];
}

// Puts a feature in exactly these types: the first is `in`, the rest `alsoIn`.
export function setFeatureTypes(items: Item[], key: string, types: string[]): Item[] {
  return items.map((i) => {
    if (i.kind !== "feature" || i.key !== key) return i;
    const out: Feature = { ...i };
    delete out.in;
    delete out.alsoIn;
    if (types[0]) out.in = types[0];
    if (types.length > 1) out.alsoIn = types.slice(1);
    return out;
  });
}

// The groups (types) a feature sits in, each type's own types too, the nearest first along `in` from the
// top (a loop in the groups stops there).
function groupsOf(items: Item[], feature: Feature): Feature[] {
  const out: Feature[] = [];
  const visit = (f: Feature) => {
    for (const k of featureTypes(f)) {
      const g = featureOf(items, k);
      if (!g || out.includes(g)) continue;
      out.unshift(g);
      visit(g);
    }
  };
  visit(feature);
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

function valuesOf(items: Item[], holder: Holder, feature: Feature, preset?: Feature, copy?: string): ValueRead[] {
  const own = ownValues(holder).filter((f) => f.of === feature.key && f.copy === copy);
  const above = kindsAbove(items, holder);
  return (feature.fields ?? []).map((field) => {
    const fromKind = [...above.flatMap((k) => k.values ?? []), ...stoodValues(items, holder)].find((v) => v.of === feature.key && v.field === field.name && v.copy === copy)?.value;
    const inherited = fromKind ?? preset?.values?.find((v) => v.field === field.name)?.value ?? "";
    const mine = own.find((f) => f.field === field.name);
    return mine ? { field: field.name, value: mine.value, own: true, inherited } : { field: field.name, value: inherited, own: false };
  }).concat(extrasOf(holder, feature, own, copy));
}

// Fields added to the feature here only (owner, 8 Dec): defined on the holder (own-fields.ts), or only a
// value under a name the feature doesn't have.
function extrasOf(holder: Holder, feature: Feature, own: ThingField[], copy?: string): ValueRead[] {
  const theirs = (name: string) => (feature.fields ?? []).some((x) => x.name === name);
  const defs = holder.kind === "thing-kind" ? [] : (holder.fieldDefs ?? []).filter((d) => d.of === feature.key && d.copy === copy && !theirs(d.name));
  const fromDefs = defs.map((d): ValueRead => {
    const { of: _of, copy: _copy, byDirection: _way, ...def } = d;
    return { field: d.name, value: own.find((f) => f.field === d.name)?.value ?? "", own: true, extra: true, def };
  });
  const loose = own.filter((f) => !theirs(f.field) && !defs.some((d) => d.name === f.field)).map((f): ValueRead => ({ field: f.field, value: f.value, own: true, extra: true }));
  return [...fromDefs, ...loose];
}

// An item standing for a connector reads the connector's own values (rolled across).
function stoodValues(items: Item[], holder: Holder): ThingField[] {
  return holder.kind === "thing" ? standingFor(items, holder.world, holder.key).flatMap((l) => l.values ?? []) : [];
}

function changed(items: Item[], key: string, change: (h: Holder) => Holder): Item[] {
  return items.map((i) => (isHolder(i) && i.key === key ? tidy(change(i)) : i));
}

// Empty lists aren't kept.
function tidy(h: Holder): Holder {
  const out = { ...h } as Record<string, unknown>;
  for (const f of ["features", "featuresOff", "values", "copies", "featureNames", "fieldDefs"]) if (Array.isArray(out[f]) && (out[f] as unknown[]).length === 0) delete out[f];
  return out as Holder;
}

// Activates a feature, preset or package on a kind or item. One its kind doesn't allow, or one ruled
// out by what's on (or ruling it out), strictly, is refused: nothing is done and `refused` says why.
// A feature it brings that's already on is a clash: nothing is done and the clashes come back, unless
// the choice is given — "there" keeps the one there (the new one's copy is switched off), "new" takes
// the new one (the other's is).
// "both" keeps both (owner, 6 Dec): nothing is switched off, and the new one's copies are named by
// `names` (feature key → name).
export function activateFeature(items: Item[], holderKey: string, key: string, choice?: "there" | "new" | "both", names: Record<string, string> = {}): { items: Item[]; clashes: Clash[]; refused: Misfit[] } {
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
  const off = choice === "both" ? [] : clashes.map((c) => (choice === "there" ? `${key}>${c.feature}` : `${c.there}>${c.feature}`));
  const named = choice === "both" ? clashes.filter((c) => names[c.feature]?.trim()).map((c) => ({ feature: c.feature, from: key, name: names[c.feature].trim() })) : [];
  const back = (holder.featuresOff ?? []).filter((o) => o !== key);
  return { items: changed(items, holderKey, (h) => ({ ...h, features: [...(h.features ?? []), key], featuresOff: [...back, ...off], ...(named.length ? { copies: [...(h.copies ?? []), ...named] } : {}) })), clashes, refused };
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
  const nameOf = (key: string) => itemName(items, key);
  const now = featuresOf(items, holderKey).filter((f) => !f.off).map((f) => ({ feature: f.feature, route: f.route }));
  const added = adding ? opened(items, adding).filter((o) => !now.some((n) => n.feature.key === o.feature.key)).map((o) => ({ ...o, fresh: true })) : [];
  const all: { feature: Feature; route: string[]; fresh?: boolean }[] = [...now, ...added];
  const out: Misfit[] = [];
  const allowed = allowedFor(items, holder);
  if (allowed) {
    for (const r of all.filter((r) => !adding || r.fresh)) {
      if (items.find((i) => i.key === r.route[0])?.kind === "link") continue; // a connector's, rolled across or joined at: its own rules
      const marks = [...r.route, ...featureLineKeys(items, r.feature.key), ...groupsOf(items, r.feature).map((g) => g.key)];
      if (marks.some((m) => allowed.groups.includes(m))) continue;
      out.push({ feature: r.feature.key, strict: !allowed.warn, why: `${r.feature.name} isn't in what ${allowed.kinds.map((k) => k.name).join(" or ")} takes (${allowed.groups.map(nameOf).join(", ") || "nothing"})` });
    }
  }
  // A rule naming a feature takes its flavours too (a rule against walls rules out a gatehouse).
  const marksOf = (r: (typeof all)[number]) => [...r.route, ...featureLineKeys(items, r.feature.key), ...groupsOf(items, r.feature).map((g) => g.key)];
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
  if (key.includes("#")) return setCopyOn(items, holder, key, on);
  if (!on) {
    if ((holder.features ?? []).includes(key)) return forgetLeft(changed(items, holderKey, (h) => ({ ...h, features: h.features!.filter((k) => k !== key), featuresOff: (h.featuresOff ?? []).filter((o) => !o.startsWith(`${key}>`)), copies: (h.copies ?? []).filter((c) => c.from !== key) })), holderKey, key);
    return changed(items, holderKey, (h) => ({ ...h, featuresOff: [...(h.featuresOff ?? []).filter((o) => o !== key), key] }));
  }
  const unmarked = changed(items, holderKey, (h) => ({ ...h, featuresOff: (h.featuresOff ?? []).filter((o) => o !== key && !o.endsWith(`>${key}`)) }));
  return featuresOf(unmarked, holderKey).some((f) => f.feature.key === key && !f.off) ? unmarked : activateFeature(unmarked, holderKey, key, "new").items;
}

// Removed by hand, it leaves nothing behind (owner, 8 Dec: reattached "with its old values rather than
// empty … I assumed that it would come back per the defaults"): the holder's own values and names for
// the features it brought go, unless something else here still brings that feature.
function forgetLeft(items: Item[], holderKey: string, key: string): Item[] {
  const still = new Set(featuresOf(items, holderKey).map((f) => f.feature.key));
  const gone = new Set(featuresUnder(items, key).map((f) => f.key).filter((k) => !still.has(k)));
  if (!gone.size) return items;
  return changed(items, holderKey, (h) => {
    const kept = withOwnValues(h, ownValues(h).filter((f) => !(f.of && gone.has(f.of))));
    return kept.kind === "thing-kind" ? kept : { ...kept, featureNames: (kept.featureNames ?? []).filter((n) => !gone.has(n.feature)), fieldDefs: (kept.fieldDefs ?? []).filter((d) => !(d.of && gone.has(d.of))) };
  });
}

// A named copy ("key#name") off or on: one added here by hand goes (with its name); one brought by
// a package is marked off.
function setCopyOn(items: Item[], holder: Holder, id: string, on: boolean): Item[] {
  const [feature, name] = [id.slice(0, id.indexOf("#")), id.slice(id.indexOf("#") + 1)];
  const named = (holder.copies ?? []).find((c) => c.feature === feature && c.name === name);
  const byHand = named && (holder.features ?? []).includes(named.from) && featureOf(items, named.from)?.form !== "package";
  if (!on && named && byHand) {
    return changed(items, holder.key, (h) => {
      const features = [...(h.features ?? [])];
      features.splice(features.lastIndexOf(named.from), 1);
      return withOwnValues({ ...h, features, copies: (h.copies ?? []).filter((c) => c !== named) }, ownValues(h).filter((f) => !(f.of === feature && f.copy === name)));
    });
  }
  return changed(items, holder.key, (h) => ({ ...h, featuresOff: [...(h.featuresOff ?? []).filter((o) => o !== id), ...(on ? [] : [id])] }));
}

// A kind's or item's own value for a feature's field (a difference); blank takes it away. `copy`: for
// a named second copy.
export function setFeatureValue(items: Item[], holderKey: string, feature: string, field: string, value: string, copy?: string): Item[] {
  return changed(items, holderKey, (h) => {
    const rest = ownValues(h).filter((f) => !(f.of === feature && f.field === field && f.copy === copy));
    return withOwnValues(h, value.trim() ? [...rest, { of: feature, field, value, ...(copy ? { copy } : {}) }] : rest);
  });
}

function withOwnValues(h: Holder, values: ThingField[]): Holder {
  return h.kind === "thing" ? { ...h, fields: values } : { ...h, values };
}

// Back to what's inherited: one field's own value, or (no field) all of a feature's own values and
// its being off.
// `copy`: a named second copy's values and its being off, only.
export function revertFeature(items: Item[], holderKey: string, feature: string, field?: string, copy?: string): Item[] {
  if (field) return setFeatureValue(items, holderKey, feature, field, "", copy);
  if (copy) return changed(items, holderKey, (h) => ({ ...withOwnValues(h, ownValues(h).filter((f) => !(f.of === feature && f.copy === copy))), featuresOff: (h.featuresOff ?? []).filter((o) => o !== `${feature}#${copy}`) }));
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
        if (moved.alsoIn?.includes(key)) moved.alsoIn = moved.alsoIn.filter((k) => k !== key);
        if (moved.alsoIn && !moved.alsoIn.length) delete moved.alsoIn;
        return moved.has ? { ...moved, has: moved.has.filter(keep) } : moved;
      }
      if (!isHolder(i)) return i;
      const lists = tidy({ ...i, features: i.features?.filter(keep), featuresOff: i.featuresOff?.filter(keep), copies: i.copies?.filter((c) => c.feature !== key && c.from !== key) } as Holder);
      if (lists.kind === "thing") return { ...lists, fields: lists.fields.map((f) => (f.of === key ? { field: f.field, value: f.value } : f)) };
      return tidy({ ...lists, values: lists.values?.filter((v) => v.of !== key) });
    })
    .map((i) => (i.kind === "feature" && i.in === undefined ? withoutUndefined(i) : i));
}

function withoutUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}
