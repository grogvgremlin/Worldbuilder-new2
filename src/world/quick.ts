// Quick add (owner, 2–3 Dec: "something to build in bulk quickly"): lines of text read into items,
// kinds and links, shown back before anything is built; any problem blocks the build.
// Design: spec/authoring/authoring-v2.md §2.1 (typed entry, names resolved to items on entry, a
// read-back before saving). Build log "3 Dec 2026: World — Quick add".
//
//   @xyz :place                                       an item (new: needs :kind)
//     ~road {length: 12} @averheim :place             a link from the line above, its fields before @
//       ~road @grenzstadt                             indented again: from Averheim
//     ~river @abc :market<place: goods, vendors> {goods: bread, fish} #to check
//     ~in @averheim                                   a tree, group or network type, by name
//     ~road[tree] @kleindorf                          [tree] [group] [network]: when names clash
//   @Minas Tirith :place :market :fortification       several kinds (features): an existing item gets any it lacks
//     {population: 500} #capital                      only kinds, fields, tags: change the item above
//   @Grenzstadt :place +market town {height: 4}       +feature, preset or package, after the kinds (F1);
//                                                     a field one of its features has goes to that feature
//   @Averheim +port "Jelly Wharf" {walls.height: 10}  (8 Dec) "a name" for the feature on this item;
//                                                     feature.field when two of its features share a field
//   @Averheim +toll house<defences: keeper, toll>     a new feature (of a type, with fields); <keeper> for
//                                                     fields only
//
// From an item's card (owner, 6 Dec: "it spams items everywhere … won't change an item"), the lines at
// the left edge are about that item: ~link lines come from it, and a line of only :kind {fields} #tags
// changes it. A new @item there needs a ~link from it, so nothing is made sitting on its own.
//
//   :Region<>                                         a kind on its own line: makes the kind only (5 Dec)
//   :County<Region>                                   … a flavour of one made above
//   @Ostland :place
//     ~in @Averland borders                           the world's own name: at the top of the tree (6 Dec)
//   ~Geographic Boundaries: @X                         a colon at the end of a link's name is ignored
//
// One meaning per symbol: @ an item, : a kind of item, ~ a link kind (or its other-way name),
// { } fields, # tags, < > a new kind (a flavour of the kind before the colon, with these fields),
// + a feature, preset or package (so an item's name can't have a + in it); a name that isn't one is a
//   stub feature, a name only (owner, 7 Dec: "+name in quick add should add a stub").

import type { Feature, Item, KindField, Link, LinkKind, Thing, ThingField, ThingKind } from "../items/items";
import { featuresIn, linkKindsIn, newFeature, newThing, newThingKind, thingKindsIn, thingsIn, worldOf } from "./world";
import { activateFeature, appliesTo, featuresOf, setFeatureAlias, setFeatureName } from "./features";
import { addStubFeature } from "./stub-features";
import { setParent } from "./places";
import { hasKind, refusal } from "./kinds";
import { join } from "./links";

export type QuickResult = { items: Item[]; readBack: string[]; problems: string[] };

type KindSpec = { name: string; newKind?: { parent?: string; fields: string[] } };
// A +feature: its name, "the name it has on this item", and <type: fields> when it's new.
type FeatureSpec = { name: string; label?: string; newFeature?: { type?: string; fields: string[] } };
type ItemSpec = { name: string; kinds: KindSpec[]; features: FeatureSpec[]; fields: [string, string][]; tags: string[] };
// `changes`: only kinds, fields and tags, for the item above; `kindsOnly`: only new kinds (:Region<>).
type Line = { n: number; indent: number; link?: { name: string; sort?: string; fields: [string, string][] }; item?: ItemSpec; changes?: boolean; kindsOnly?: boolean };

const SORTS: Record<string, LinkKind["hierarchy"]> = { tree: "one parent", group: "several parents", network: "none" };

// --- Reading the text -------------------------------------------------------------------------------

function readLines(text: string, problems: string[]): Line[] {
  const out: Line[] = [];
  text.split("\n").forEach((raw, i) => {
    const n = i + 1;
    if (!raw.trim()) return;
    const indent = raw.replace(/\t/g, "  ").match(/^ */)![0].length;
    let rest = raw.trim();
    const line: Line = { n, indent };
    if (rest.startsWith("~")) {
      const m = rest.match(/^~([^@{[]+?)\s*(?:\[(\w+)\])?\s*(\{[^}]*\})?\s*(?=@|$)/);
      if (!m) return problems.push(`line ${n}: can't read the link (write ~name @item)`);
      if (m[2] && !SORTS[m[2]]) problems.push(`line ${n}: [${m[2]}]: write [tree], [group] or [network]`);
      line.link = { name: m[1].trim().replace(/\s*:$/, ""), sort: m[2], fields: m[3] ? readFields(m[3], n, problems) : [] };
      rest = rest.slice(m[0].length).trim();
      if (!rest.startsWith("@")) return problems.push(`line ${n}: a link needs an @item after it`);
    }
    // Only kinds, fields and tags: a change to the item above (or the card's).
    if (!line.link && /^[:{#+]/.test(rest)) {
      line.item = readItem(`this ${rest}`, n, problems);
      const allNew = line.item.kinds.length > 0 && line.item.kinds.every((k) => k.newKind) && !line.item.features.length && !line.item.fields.length && !line.item.tags.length;
      if (indent === 0 && allNew) line.kindsOnly = true;
      else line.changes = true;
      return void out.push(line);
    }
    if (!rest.startsWith("@")) return problems.push(`line ${n}: start with @item or ~link`);
    line.item = readItem(rest.slice(1), n, problems);
    out.push(line);
  });
  return out;
}

// name, then any number of :kind (with <parent: fields> for a new one), then +features, then {fields},
// then #tags.
function readItem(text: string, n: number, problems: string[]): ItemSpec {
  const m = text.match(/^([^:{#+]+?)\s*((?::\s*[^:<{#+]+?\s*(?:<[^>]*>)?\s*)*)((?:\+\s*[^+{#]+?\s*)*)(\{[^}]*\})?\s*((?:#[^#]*)*)$/);
  if (!m) {
    // "@test place <Province: {…" (owner, 12 Dec): a template starts with a colon.
    const lt = text.match(/^[^:<]*<\s*([^:>]*)/);
    if (lt) problems.push(`line ${n}: a template starts with a colon: write :${lt[1].trim() || "Template"} (or :New name<${lt[1].trim() || "Parent"}: fields> for a new one)`);
    else problems.push(`line ${n}: can't read "@${text}" (write @name :template +feature {field: value} #tag)`);
    return { name: text.trim(), kinds: [], features: [], fields: [], tags: [] };
  }
  const lt = m[1].match(/<\s*([^:>]*)/);
  if (lt) problems.push(`line ${n}: a template starts with a colon: write :${lt[1].trim() || "Template"} (or :New name<${lt[1].trim() || "Parent"}: fields> for a new one)`);
  const kinds = [...m[2].matchAll(/:\s*([^:<]+?)\s*(?:<([^>]*)>)?\s*(?=:|$)/g)].map((k) => readKind(k[1], k[2]));
  const features = m[3].split("+").map((f) => f.trim()).filter(Boolean).map((f) => readFeature(f, n, problems));
  return { name: m[1].trim(), kinds, features, fields: m[4] ? readFields(m[4], n, problems) : [], tags: (m[5] ?? "").split("#").map((t) => t.trim()).filter(Boolean) };
}

// toll house<defences: keeper, toll> "Fergie's": a name, a new feature's <type: fields> (no colon: fields
// only), then the name it has here in quotes (straight or curly).
function readFeature(text: string, n: number, problems: string[]): FeatureSpec {
  const m = text.match(/^(.+?)\s*(?:<([^>]*)>)?\s*(?:["“”]([^"“”]*)["“”])?$/);
  if (!m) return (problems.push(`line ${n}: can't read "+${text}" (write +feature "its name here")`), { name: text });
  const label = m[3]?.trim() || undefined;
  if (m[2] === undefined) return { name: m[1].trim(), label };
  const [type, fields] = m[2].includes(":") ? [m[2].slice(0, m[2].indexOf(":")), m[2].slice(m[2].indexOf(":") + 1)] : ["", m[2]];
  return { name: m[1].trim(), label, newFeature: { type: type.trim() || undefined, fields: fields.split(",").map((f) => f.trim()).filter(Boolean) } };
}

function readKind(name: string, made: string | undefined): KindSpec {
  if (made === undefined) return { name: name.trim() };
  const [parent, fields] = made.includes(":") ? [made.slice(0, made.indexOf(":")), made.slice(made.indexOf(":") + 1)] : [made, ""];
  return { name: name.trim(), newKind: { parent: parent.trim() || undefined, fields: fields.split(",").map((f) => f.trim()).filter(Boolean) } };
}

// {a: x, y, b: z}: a new field starts at "word:"; values keep their commas.
function readFields(text: string, n: number, problems: string[]): [string, string][] {
  const body = text.slice(1, -1).trim();
  if (!body) return [];
  const parts = body.split(/,\s*(?=[^,:]+:)/);
  return parts.map((p): [string, string] => {
    const at = p.indexOf(":");
    if (at < 0) problems.push(`line ${n}: "${p.trim()}" needs a field name (name: value)`);
    return at < 0 ? [p.trim(), ""] : [p.slice(0, at).trim(), p.slice(at + 1).trim()];
  });
}

// --- Working it out against the world ---------------------------------------------------------------

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
// By its name or one of its other names (owner, 6 Dec: aliases for templates, fields and features).
const named = (x: { name: string; otherNames?: string[] }, name: string) => same(x.name, name) || (x.otherNames ?? []).some((o) => same(o, name));

// `start`: an item the lines at the left edge that begin with ~ come from (the item's card).
export function quickAdd(original: Item[], world: string, text: string, start?: string): QuickResult {
  const problems: string[] = [];
  const readBack: string[] = [];
  const lines = readLines(text, problems);
  let items = original;
  const made = new Map<string, string>(); // a new item's name (lower case) → its key, so it can be named again

  const kindByName = (name: string, n: number): string | undefined => {
    const found = thingKindsIn(items, world).filter((k) => named(k, name));
    if (found.length === 0) problems.push(`line ${n}: no item template called "${name}" (to make one: :${name}<>)`);
    return found[0]?.key;
  };

  const makeKind = (name: string, spec: NonNullable<KindSpec["newKind"]>, n: number): string | undefined => {
    if (thingKindsIn(items, world).some((k) => same(k.name, name))) return void problems.push(`line ${n}: there's an item template called "${name}" already: drop the < >`);
    const parent = spec.parent ? kindByName(spec.parent, n) : undefined;
    if (spec.parent && !parent) return undefined;
    const fields: KindField[] = spec.fields.map((f) => ({ name: f }));
    const kind: ThingKind = { ...newThingKind(items, world, name, { fields }), ...(parent ? { flavourOf: parent } : {}) };
    items = [...items, kind];
    readBack.push(`NEW item template ${kind.name}${parent ? ` (flavour of ${nameOf(parent)}` : " ("}${fields.length ? `${parent ? "; " : ""}${spec.fields.join(", ")}` : ""})`.replace(" ()", ""));
    return kind.key;
  };

  const nameOf = (key: string) => (items.find((i) => i.key === key) as { name?: string } | undefined)?.name ?? key;

  // An item by name, or a new one; its kinds narrow the search when several share the name, and an
  // existing item gets the kinds it lacks (features attached). null when it can't be settled.
  // `self`: the item it's known to be (a line of only changes); `alone`: a new item here would sit on its
  // own (a card's line with no link).
  const resolve = (spec: ItemSpec, n: number, self?: string, alone = false): string | null => {
    const kinds = spec.kinds.map((k) => (k.newKind ? makeKind(k.name, k.newKind, n) : kindByName(k.name, n)));
    if (kinds.some((k) => !k)) return null;
    const wanted = [...new Set(kinds as string[])];
    const known = self ?? made.get(spec.name.toLowerCase());
    const matches = known ? [items.find((i) => i.key === known) as Thing] : thingsIn(items, world).filter((t) => same(t.name, spec.name) || (t.otherNames ?? []).some((o) => same(o.name, spec.name)));
    const fitting = matches.length > 1 && wanted.length ? matches.filter((t) => wanted.every((k) => hasKind(items, world, t.kinds, k))) : matches;
    let key: string;
    if (fitting.length > 1) return (problems.push(`line ${n}: ${fitting.length} items called "${spec.name}": add :template`), null);
    if (fitting.length === 1) {
      const thing = fitting[0];
      key = thing.key;
      const lacking = wanted.filter((k) => !hasKind(items, world, thing.kinds, k));
      if (lacking.length) {
        items = items.map((i) => (i.key === key && i.kind === "thing" ? { ...i, kinds: [...i.kinds, ...lacking] } : i));
        readBack.push(`${thing.name}: + ${lacking.map(nameOf).join(", ")}`);
      }
    } else {
      if (!wanted.length) return (problems.push(`line ${n}: nothing called "${spec.name}": a new item needs a :template`), null);
      if (alone) return (problems.push(`line ${n}: ${spec.name} would sit on its own: link it from ${nameOf(start!)} (~link @${spec.name}), or add it from the Diagram`), null);
      const thing = newThing(items, world, spec.name, wanted);
      items = [...items, thing];
      made.set(spec.name.toLowerCase(), thing.key);
      key = thing.key;
      readBack.push(`NEW ${thing.name} (${wanted.map(nameOf).join(", ")})`);
    }
    // A template given by another of its names: the item shows that name for it (owner, 6 Dec).
    const said = spec.kinds.filter((k) => !k.newKind).map((k, i) => ({ kind: kinds[i] as string, name: k.name.trim() })).filter((k) => !same(nameOf(k.kind), k.name));
    if (said.length) items = items.map((i) => (i.key === key && i.kind === "thing" ? { ...i, kindNames: [...(i.kindNames ?? []).filter((x) => !said.some((y) => y.kind === x.kind)), ...said] } : i));
    for (const f of spec.features) addFeature(key, f, n);
    if (spec.fields.length || spec.tags.length) {
      const done = withFields(items, world, items.find((i) => i.key === key) as Thing, spec);
      for (const p of done.problems) problems.push(`line ${n}: ${p}`);
      items = items.map((i) => (i.key === key ? done.thing : i));
      readBack.push(`${nameOf(key)}: ${[...done.said, ...spec.tags.map((t) => `#${t}`)].join("; ")}`);
    }
    return key;
  };

  // +name: a feature, preset or package on the item (F1); a name that's none of these, a stub feature;
  // with <type: fields>, a new feature (8 Dec); with "a name", that name on this item. Quick add can't
  // ask which to keep on a clash, so a clash is a problem, sent to the card.
  const addFeature = (thing: string, spec: FeatureSpec, n: number) => {
    const holder = items.find((i) => i.key === thing) as Thing;
    if (spec.newFeature && !makeFeature(spec.name, spec.newFeature, n)) return;
    const found = featuresIn(items, world).filter((f) => f.form !== "group" && appliesTo(items, f, "items") && named(f, spec.name));
    if (found.length === 0) return spec.label ? void problems.push(`line ${n}: ${spec.name} isn't a feature, so it can't have a name here: drop "${spec.label}", or make it with +${spec.name}<fields>`) : addStub(holder, spec.name);
    if (found.length > 1) return void problems.push(`line ${n}: ${found.length} features called "${spec.name}"`);
    const it = found[0];
    if (spec.label && it.form === "package") return void problems.push(`line ${n}: ${it.name} is a package: name its features on ${holder.name}'s card`);
    const label = `${featureLabel(it)}${spec.label ? ` "${spec.label}"` : ""}`;
    // Its name here, and the name it was given by when that's one of its other names (+jetty: a Port that
    // goes by Jetty here; owner, 8 Dec).
    const base = it.form === "preset" && it.of ? it.of : it.key;
    const alias = !same(it.name, spec.name) && it.form !== "package" ? (it.otherNames ?? []).find((o) => same(o, spec.name)) : undefined;
    const nameIt = () => {
      if (spec.label) items = setFeatureName(items, thing, base, spec.label);
      if (alias) items = setFeatureAlias(items, thing, base, alias);
    };
    if ((holder.features ?? []).includes(it.key)) return void (nameIt(), readBack.push(`${holder.name}: + ${label} (already)`));
    const done = activateFeature(items, thing, it.key);
    if (done.refused.length) return void problems.push(`line ${n}: ${holder.name} can't take ${it.name}: ${done.refused.map((m) => m.why).join("; ")}`);
    if (done.clashes.length) return void problems.push(`line ${n}: ${it.name} brings ${done.clashes.map((c) => nameOf(c.feature)).join(", ")}, already on from ${[...new Set(done.clashes.map((c) => nameOf(c.there)))].join(", ")}: add it from ${holder.name}'s card to choose which to keep`);
    items = done.items;
    nameIt();
    readBack.push(`${holder.name}: + ${label}`);
  };

  // A new feature from +name<type: fields>, on items, as a new item template is from :name<parent: fields>.
  // Made once: a second line using it leaves the < > out.
  const makeFeature = (name: string, spec: NonNullable<FeatureSpec["newFeature"]>, n: number): boolean => {
    if (featuresIn(items, world).some((f) => f.form !== "group" && named(f, name))) return (problems.push(`line ${n}: there's a feature called "${name}" already: drop the < >`), false);
    const types = spec.type ? featuresIn(items, world, "group").filter((g) => named(g, spec.type!)) : [];
    if (spec.type && types.length !== 1) return (problems.push(`line ${n}: ${types.length ? `${types.length} types` : "no type of feature"} called "${spec.type}"`), false);
    const made = newFeature(items, world, name, "feature", { on: ["items"], fields: spec.fields.map((f) => ({ name: f })), ...(types.length ? { in: types[0].key } : {}) });
    items = [...items, made];
    readBack.push(`NEW feature ${made.name}${spec.type || spec.fields.length ? ` (${[types[0]?.name, spec.fields.join(", ")].filter(Boolean).join(": ")})` : ""}`);
    return true;
  };

  const addStub = (holder: Thing, name: string) => {
    const done = addStubFeature(items, holder.key, name);
    if (done.problem) return void readBack.push(`${holder.name}: + ${name} (a stub, already)`);
    items = done.items;
    readBack.push(`${holder.name}: + ${name} (a stub)`);
  };

  const linkKindFor = (name: string, sort: string | undefined, n: number): { key: string; reversed: boolean } | null => {
    const all = linkKindsIn(items, world).filter((k) => !sort || k.hierarchy === SORTS[sort]);
    const ahead = all.filter((k) => same(k.name, name));
    const back = all.filter((k) => k.reverseName && same(k.reverseName, name));
    const found = [...ahead.map((k) => ({ key: k.key, reversed: false })), ...back.map((k) => ({ key: k.key, reversed: true }))];
    if (found.length === 0) return (problems.push(`line ${n}: no link kind called "${name}"${sort ? ` [${sort}]` : ""}`), null);
    if (found.length > 1) return (problems.push(`line ${n}: "${name}" names ${found.length} link kinds: add [tree], [group] or [network]`), null);
    return found[0];
  };

  // The world's own name, where no item has it: the top of a tree (owner, 6 Dec).
  const worldName = worldOf(items, world)?.name ?? "";
  const isTheWorld = (name: string) => same(name, worldName) && !thingsIn(items, world).some((t) => same(t.name, name) || (t.otherNames ?? []).some((o) => same(o.name, name)));

  const subjects: { indent: number; key: string | null }[] = [];
  for (const line of lines) {
    while (subjects.length && subjects[subjects.length - 1].indent >= line.indent) subjects.pop();
    if (line.kindsOnly) {
      for (const k of line.item!.kinds) makeKind(k.name, k.newKind!, line.n);
      continue;
    }
    const above = subjects.length ? subjects[subjects.length - 1].key : null;
    if (line.changes) {
      const self = subjects.length ? above : start ?? null;
      if (!subjects.length && !start) problems.push(`line ${line.n}: start with @item (only templates, fields and tags change the item above)`);
      if (self) resolve(line.item!, line.n, self);
      continue;
    }
    const from = subjects.length ? above : line.link ? start ?? null : null;
    if (line.link && from === null && !subjects.length && !start) problems.push(`line ${line.n}: a link needs an @item on a line above it`);
    if (!line.link && line.indent > 0 && subjects.length) problems.push(`line ${line.n}: an item line starts at the left edge (or begin it with ~link)`);
    if (line.link && isTheWorld(line.item!.name)) {
      subjects.push({ indent: line.indent, key: null });
      const kind = linkKindFor(line.link.name, line.link.sort, line.n);
      if (!kind || !from) continue;
      const tree = linkKindsIn(items, world).find((k) => k.key === kind.key);
      if (tree?.hierarchy !== "one parent" || kind.reversed) {
        problems.push(`line ${line.n}: the world (${worldName}) can only be the top of a tree: ~${tree?.name ?? line.link.name} @${worldName} needs a tree`);
        continue;
      }
      const done = setParent(items, world, from, null, kind.key);
      if (done.problem) problems.push(`line ${line.n}: ${done.problem}`);
      else (items = done.items), readBack.push(`${nameOf(from)} at the top of ${tree.name}`);
      continue;
    }
    const key = resolve(line.item!, line.n, undefined, !!start && !line.link);
    subjects.push({ indent: line.indent, key });
    if (!line.link || !from || !key) continue;
    const kind = linkKindFor(line.link.name, line.link.sort, line.n);
    if (!kind) continue;
    const [a, b] = kind.reversed ? [key, from] : [from, key];
    if (items.some((i) => i.kind === "link" && i.linkKind === kind.key && i.from === a && i.to === b)) {
      readBack.push(`${nameOf(from)} ${line.link.name} ${nameOf(key)} (already)`);
      continue;
    }
    const before = new Set(items.map((i) => i.key));
    const done = join(items, world, a, kind.key, b);
    if (done.problem) {
      problems.push(`line ${line.n}: ${nameOf(a)} ${line.link.name} ${nameOf(b)}: ${done.problem}`);
      continue;
    }
    items = done.items;
    const linkKey = done.link ?? items.find((i): i is Link => i.kind === "link" && !before.has(i.key))?.key;
    if (line.link.fields.length && linkKey) items = items.map((i) => (i.key === linkKey && i.kind === "link" ? { ...i, fields: [...(i.fields ?? []), ...line.link!.fields.map(([field, value]) => ({ field, value }))] } : i));
    readBack.push(`${nameOf(from)} ${line.link.name} ${nameOf(key)}${line.link.fields.length ? ` (${line.link.fields.map(([f, v]) => `${f} ${v}`).join(", ")})` : ""}`);
  }
  return { items: problems.length ? original : items, readBack, problems };
}

// Fields filled under the kind that offers them (its own kinds, their parents), else a feature it has
// on, else as its own.
// Fields onto an item: its templates' first, then its features'. A field two of its features have (and
// no template) is a problem unless named with its feature: {walls.height: 10} (owner, 8 Dec: "I can't
// populate values for features in quick add?"). `said` is the read-back: "walls height 10".
function withFields(items: Item[], world: string, thing: Thing, spec: ItemSpec): { thing: Thing; said: string[]; problems: string[] } {
  const kinds = thingKindsIn(items, world);
  const onFeatures = featuresOf(items, thing.key).filter((f) => !f.off).map((f) => f.feature);
  const problems: string[] = [];
  // A field by its name or another of its names, filled under its own name.
  const offers = (fields: KindField[] | undefined, field: string) => (fields ?? []).find((f) => named(f, field));
  const offering = (field: string): { of: string; field: KindField; feature?: string } | undefined => {
    const dot = field.indexOf(".");
    if (dot > 0) {
      const feature = onFeatures.find((f) => named(f, field.slice(0, dot)) && offers(f.fields, field.slice(dot + 1)));
      if (feature) return { of: feature.key, field: offers(feature.fields, field.slice(dot + 1))!, feature: feature.name };
      problems.push(`${thing.name} has no feature ${field.slice(0, dot).trim()} with a field ${field.slice(dot + 1).trim()}`);
      return undefined;
    }
    const kind = thing.kinds.flatMap((k) => lineOf(kinds, k)).find((k) => offers(k.fields, field));
    if (kind) return { of: kind.key, field: offers(kind.fields, field)! };
    const features = onFeatures.filter((f) => offers(f.fields, field));
    if (features.length > 1) problems.push(`${features.map((f) => f.name).join(" and ")} both have ${field}: say which (${features.map((f) => `${f.name}.${field}`).join(" or ")})`);
    return features.length ? { of: features[0].key, field: offers(features[0].fields, field)!, feature: features[0].name } : undefined;
  };
  // One of the field's words is kept as the word (owner, 6 Dec); anything else is the exact value.
  const said: string[] = [];
  const filled: ThingField[] = spec.fields.map(([field, value]) => {
    const at = offering(field);
    if (!at) return (said.push(`${field} ${value}`), { field, value });
    said.push(`${at.feature ? `${at.feature} ` : ""}${at.field.name} ${value}`);
    const word = (at.field.words ?? []).find((w) => same(w, value));
    return word ? { of: at.of, field: at.field.name, value: "", word } : { of: at.of, field: at.field.name, value };
  });
  const kept = thing.fields.filter((f) => !filled.some((g) => same(g.field, f.field) && g.of === f.of));
  return { thing: { ...thing, fields: [...kept, ...filled], ...(spec.tags.length ? { tags: [...new Set([...(thing.tags ?? []), ...spec.tags])] } : {}) }, said, problems };
}

function lineOf(kinds: ThingKind[], key: string): ThingKind[] {
  const out: ThingKind[] = [];
  let at: ThingKind | undefined = kinds.find((k) => k.key === key);
  while (at && !out.includes(at)) (out.push(at), (at = kinds.find((k) => k.key === at!.flavourOf)));
  return out;
}

// --- Suggestions for the word being typed (the popup's strip) -------------------------------------------

// The word being typed: its symbol and what's typed after it, up to the cursor.
export function wordAt(text: string, at: number): { symbol: string; typed: string; from: number } | undefined {
  const line = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
  const m = line.match(/([@~:{,<+])\s*([^@~:{},#<>+[\]]*)$/);
  if (!m) return undefined;
  const symbol = m[1] === "," ? (line.lastIndexOf("{") > line.lastIndexOf("}") ? "{" : "") : m[1];
  return symbol ? { symbol, typed: m[2], from: at - m[2].length } : undefined;
}

// Where the name being typed ends, after the cursor: a suggestion replaces the whole of it (owner, 12 Dec:
// "Autocomplete in a string should replace the string (otherwise you end up with speedspeed)").
export function wordEndAt(text: string, at: number): number {
  const m = text.slice(at).match(/^[^@~:{},#<>+[\]\n]*/);
  const rest = m ? m[0].replace(/\s+$/, "") : "";
  return at + rest.length;
}

export type Suggestion = { label: string; insert: string; from: number };
const SORT_NAME: Record<string, string> = { "one parent": "tree", "several parents": "group", none: "network" };

// What the strip offers at the cursor (owner, 6 Dec: "no list of flavours comes up"): @ the world and its
// items; : kinds, each with its flavours under it ("City · Settlement"); < (a new kind's parent) kinds;
// + features, presets and packages; ~ link kinds; { fields.
export function quickSuggestions(items: Item[], world: string, text: string, cursor: number): Suggestion[] {
  const word = wordAt(text, cursor);
  if (!word) return [];
  const t = word.typed.trim().toLowerCase();
  const starts = (name: string) => name.toLowerCase().startsWith(t) || (t.length > 1 && name.toLowerCase().includes(t));
  const offer = (label: string, insert: string): Suggestion => ({ label, insert, from: word.from });
  if (word.symbol === "@") {
    const name = worldOf(items, world)?.name ?? "";
    const top = name && starts(name) ? [offer(`${name} (the world)`, name + " ")] : [];
    // After ~link: only the items its strict templates take at that end (owner, 12 Dec: filtering).
    const here = text.slice(text.lastIndexOf("\n", cursor - 1) + 1, word.from);
    const linkName = here.match(/^\s*~([^@{[]+?)\s*(?:\[\w+\])?\s*(?:\{[^}]*\})?\s*@$/)?.[1]?.trim().replace(/\s*:$/, "");
    const lk = linkName ? linkKindsIn(items, world).find((k) => same(k.name, linkName) || (!!k.reverseName && same(k.reverseName, linkName))) : undefined;
    const end = lk && lk.reverseName && same(lk.reverseName, linkName!) && !same(lk.name, linkName!) ? "from" : "to";
    const fits = (key: string) => !lk || refusal(items, world, lk.key, end, key) === null;
    return [...top, ...thingsIn(items, world).filter((x) => starts(x.name) && fits(x.key)).map((x) => offer(x.name, x.name + " "))];
  }
  // Other names offered too, with the name they stand for (owner, 6 Dec).
  const aliases = (list: { name: string; otherNames?: string[] }[], end: string) => list.flatMap((x) => (x.otherNames ?? []).filter(starts).map((o) => offer(`${o} (${x.name})`, o + end)));
  // Inside a new feature's < > (+toll house<defences: …>): its type, from the types of feature.
  const line = text.slice(text.lastIndexOf("\n", cursor - 1) + 1, cursor);
  const open = line.lastIndexOf("<");
  if (open > line.lastIndexOf(">") && line.lastIndexOf("+") > line.lastIndexOf(":", open)) {
    if (word.symbol !== "<") return [];
    return featuresIn(items, world, "group").filter((g) => starts(g.name)).map((g) => offer(`${g.name} (a type of feature)`, g.name + ": "));
  }
  if (word.symbol === ":" || word.symbol === "<") return [...kindsWithFlavours(items, world, starts).map((k) => offer(k.label, k.name + (word.symbol === ":" ? " " : ""))), ...aliases(thingKindsIn(items, world), word.symbol === ":" ? " " : "")];
  if (word.symbol === "+") {
    const features = featuresIn(items, world).filter((f) => f.form !== "group" && appliesTo(items, f, "items"));
    const found = [...features.filter((f) => starts(f.name)).map((f) => offer(featureLabel(f), f.name + " ")), ...aliases(features, " ")];
    const exact = features.some((f) => named(f, word.typed));
    return exact ? found : [...found, offer(`${word.typed.trim()} (a stub: a name only)`, word.typed.trim() + " ")];
  }
  if (word.symbol === "{") {
    // Templates' fields, then features' (owner, 8 Dec), each with its feature: "height (walls)". Only
    // those of the templates and features on the line, or the item's own (owner, 12 Dec: "is this showing
    // every feature or just the ones available for the template?"); nothing known yet: all of them.
    const known = lineHolders(items, world, line);
    const kinds = known ? known.kinds : thingKindsIn(items, world);
    const features = known ? known.features : featuresIn(items, world, "feature").filter((f) => appliesTo(items, f, "items"));
    const own = [...new Set(kinds.flatMap((k) => k.fields.map((f) => f.name)))].filter(starts).map((f) => offer(f, f + ": "));
    const ofFeatures = features.flatMap((f) => (f.fields ?? []).filter((x) => starts(x.name)).map((x) => offer(`${x.name} (${f.name})`, `${f.name}.${x.name}: `)));
    return [...own, ...ofFeatures];
  }
  const kinds = linkKindsIn(items, world);
  const clash = (name: string) => kinds.filter((k) => same(k.name, name) || (k.reverseName && same(k.reverseName, name))).length > 1;
  return kinds.flatMap((k) => [k.name, ...(k.reverseName ? [k.reverseName] : [])].filter(starts).map((name) => offer(`${name} (${SORT_NAME[k.hierarchy] ?? k.hierarchy})`, clash(name) ? `${name}[${SORT_NAME[k.hierarchy]}] ` : name + " ")));
}

// The templates and features a line is about, so far as it's typed (owner, 12 Dec: filter "where ever
// appropriate"): its :templates (with the ones they're flavours of), a new template's <parent>, the
// +features (a preset: its feature; a package: what it has), and an existing @item's own. Undefined:
// nothing known yet, so everything is offered.
function lineHolders(items: Item[], world: string, line: string): { kinds: ThingKind[]; features: Feature[] } | undefined {
  const allKinds = thingKindsIn(items, world);
  const allFeatures = featuresIn(items, world);
  const kinds: ThingKind[] = [];
  const features: Feature[] = [];
  const addKind = (name: string) => {
    const k = allKinds.find((x) => named(x, name));
    if (k) for (const at of lineOf(allKinds, k.key)) if (!kinds.includes(at)) kinds.push(at);
  };
  const addFeature = (f: Feature | undefined, depth = 0) => {
    if (!f || depth > 4) return;
    if (f.form === "preset") return addFeature(allFeatures.find((x) => x.key === f.of), depth + 1);
    if (f.form === "package") return (f.has ?? []).forEach((k) => addFeature(allFeatures.find((x) => x.key === k), depth + 1));
    if (!features.includes(f)) features.push(f);
  };
  for (const m of line.matchAll(/:\s*([^:<>{}#+@~]+?)\s*(?=<|:|\{|#|\+|$)/g)) addKind(m[1]);
  for (const m of line.matchAll(/<\s*([^:<>{}#+]+?)\s*(?=:|>|$)/g)) addKind(m[1]);
  for (const m of line.matchAll(/\+\s*([^+{}#<"“”]+?)\s*(?=<|"|“|\{|\+|#|$)/g)) addFeature(allFeatures.find((f) => named(f, m[1])));
  const item = line.match(/@\s*([^:{}#+<~@]+?)\s*(?=:|\{|#|\+|<|$)/)?.[1];
  const thing = item ? thingsIn(items, world).find((t) => same(t.name, item)) : undefined;
  if (thing) {
    for (const k of thing.kinds) for (const at of lineOf(allKinds, k)) if (!kinds.includes(at)) kinds.push(at);
    for (const f of featuresOf(items, thing.key)) if (!f.off) addFeature(f.feature);
  }
  for (const k of [...kinds]) for (const f of featuresOf(items, k.key)) if (!f.off) addFeature(f.feature);
  return kinds.length || features.length ? { kinds, features } : undefined;
}

// A feature as Quick add names it: a package with 📦, a preset with ◇.
function featureLabel(f: Feature): string {
  return f.form === "package" ? `📦 ${f.name}` : f.form === "preset" ? `◇ ${f.name}` : f.name;
}

// Kinds that match, each followed by all its flavours (matching or not), a flavour labelled with its parent.
function kindsWithFlavours(items: Item[], world: string, matches: (name: string) => boolean): { name: string; label: string }[] {
  const kinds = thingKindsIn(items, world);
  const byKey = new Map(kinds.map((k) => [k.key, k]));
  const out: { name: string; label: string }[] = [];
  const added = new Set<string>();
  const add = (k: ThingKind) => {
    if (added.has(k.key)) return;
    added.add(k.key);
    const parent = k.flavourOf ? byKey.get(k.flavourOf) : undefined;
    out.push({ name: k.name, label: parent ? `${k.name} · ${parent.name}` : k.name });
    for (const f of kinds.filter((x) => x.flavourOf === k.key)) add(f);
  };
  for (const k of kinds.filter((x) => matches(x.name))) add(k);
  return out;
}
