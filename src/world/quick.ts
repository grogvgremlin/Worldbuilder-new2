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
//
// From an item's card (owner, 6 Dec: "it spams items everywhere … won't change an item"), the lines at
// the left edge are about that item: ~link lines come from it, and a line of only :kind {fields} #tags
// changes it. A new @item there needs a ~link from it, so nothing is made sitting on its own.
//
// One meaning per symbol: @ an item, : a kind of item, ~ a link kind (or its other-way name),
// { } fields, # tags, < > a new kind (a flavour of the kind before the colon, with these fields).

import type { Item, KindField, Link, LinkKind, Thing, ThingField, ThingKind } from "../items/items";
import { linkKindsIn, newThing, newThingKind, thingKindsIn, thingsIn } from "./world";
import { hasKind } from "./kinds";
import { join } from "./links";

export type QuickResult = { items: Item[]; readBack: string[]; problems: string[] };

type KindSpec = { name: string; newKind?: { parent?: string; fields: string[] } };
type ItemSpec = { name: string; kinds: KindSpec[]; fields: [string, string][]; tags: string[] };
type Line = { n: number; indent: number; link?: { name: string; sort?: string; fields: [string, string][] }; item?: ItemSpec; changes?: boolean };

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
      line.link = { name: m[1].trim(), sort: m[2], fields: m[3] ? readFields(m[3], n, problems) : [] };
      rest = rest.slice(m[0].length).trim();
      if (!rest.startsWith("@")) return problems.push(`line ${n}: a link needs an @item after it`);
    }
    // Only kinds, fields and tags: a change to the item above (or the card's).
    if (!line.link && /^[:{#]/.test(rest)) {
      line.item = readItem(`this ${rest}`, n, problems);
      line.changes = true;
      return void out.push(line);
    }
    if (!rest.startsWith("@")) return problems.push(`line ${n}: start with @item or ~link`);
    line.item = readItem(rest.slice(1), n, problems);
    out.push(line);
  });
  return out;
}

// name, then any number of :kind (with <parent: fields> for a new one), then {fields}, then #tags.
function readItem(text: string, n: number, problems: string[]): ItemSpec {
  const m = text.match(/^([^:{#]+?)\s*((?::\s*[^:<{#]+?\s*(?:<[^>]*>)?\s*)*)(\{[^}]*\})?\s*((?:#[^#]*)*)$/);
  if (!m) {
    problems.push(`line ${n}: can't read "@${text}" (write @name :kind {field: value} #tag)`);
    return { name: text.trim(), kinds: [], fields: [], tags: [] };
  }
  const kinds = [...m[2].matchAll(/:\s*([^:<]+?)\s*(?:<([^>]*)>)?\s*(?=:|$)/g)].map((k) => readKind(k[1], k[2]));
  return { name: m[1].trim(), kinds, fields: m[3] ? readFields(m[3], n, problems) : [], tags: (m[4] ?? "").split("#").map((t) => t.trim()).filter(Boolean) };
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

// `start`: an item the lines at the left edge that begin with ~ come from (the item's card).
export function quickAdd(original: Item[], world: string, text: string, start?: string): QuickResult {
  const problems: string[] = [];
  const readBack: string[] = [];
  const lines = readLines(text, problems);
  let items = original;
  const made = new Map<string, string>(); // a new item's name (lower case) → its key, so it can be named again

  const kindByName = (name: string, n: number): string | undefined => {
    const found = thingKindsIn(items, world).filter((k) => same(k.name, name));
    if (found.length === 0) problems.push(`line ${n}: no kind called "${name}" (to make one: :${name}<>)`);
    return found[0]?.key;
  };

  const makeKind = (name: string, spec: NonNullable<KindSpec["newKind"]>, n: number): string | undefined => {
    if (thingKindsIn(items, world).some((k) => same(k.name, name))) return void problems.push(`line ${n}: there's a kind called "${name}" already: drop the < >`);
    const parent = spec.parent ? kindByName(spec.parent, n) : undefined;
    if (spec.parent && !parent) return undefined;
    const fields: KindField[] = spec.fields.map((f) => ({ name: f }));
    const kind: ThingKind = { ...newThingKind(items, world, name, { fields }), ...(parent ? { flavourOf: parent } : {}) };
    items = [...items, kind];
    readBack.push(`NEW kind ${kind.name}${parent ? ` (flavour of ${nameOf(parent)}` : " ("}${fields.length ? `${parent ? "; " : ""}${spec.fields.join(", ")}` : ""})`.replace(" ()", ""));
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
    if (fitting.length > 1) return (problems.push(`line ${n}: ${fitting.length} items called "${spec.name}": add :kind`), null);
    if (fitting.length === 1) {
      const thing = fitting[0];
      key = thing.key;
      const lacking = wanted.filter((k) => !hasKind(items, world, thing.kinds, k));
      if (lacking.length) {
        items = items.map((i) => (i.key === key && i.kind === "thing" ? { ...i, kinds: [...i.kinds, ...lacking] } : i));
        readBack.push(`${thing.name}: + ${lacking.map(nameOf).join(", ")}`);
      }
    } else {
      if (!wanted.length) return (problems.push(`line ${n}: nothing called "${spec.name}": a new item needs a :kind`), null);
      if (alone) return (problems.push(`line ${n}: ${spec.name} would sit on its own: link it from ${nameOf(start!)} (~link @${spec.name}), or add it from the Diagram`), null);
      const thing = newThing(items, world, spec.name, wanted);
      items = [...items, thing];
      made.set(spec.name.toLowerCase(), thing.key);
      key = thing.key;
      readBack.push(`NEW ${thing.name} (${wanted.map(nameOf).join(", ")})`);
    }
    if (spec.fields.length || spec.tags.length) {
      items = items.map((i) => (i.key === key && i.kind === "thing" ? withFields(items, world, i, spec) : i));
      readBack.push(`${nameOf(key)}: ${[...spec.fields.map(([f, v]) => `${f} ${v}`), ...spec.tags.map((t) => `#${t}`)].join("; ")}`);
    }
    return key;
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

  const subjects: { indent: number; key: string | null }[] = [];
  for (const line of lines) {
    while (subjects.length && subjects[subjects.length - 1].indent >= line.indent) subjects.pop();
    const above = subjects.length ? subjects[subjects.length - 1].key : null;
    if (line.changes) {
      const self = subjects.length ? above : start ?? null;
      if (!subjects.length && !start) problems.push(`line ${line.n}: start with @item (only kinds, fields and tags change the item above)`);
      if (self) resolve(line.item!, line.n, self);
      continue;
    }
    const from = subjects.length ? above : line.link ? start ?? null : null;
    if (line.link && from === null && !subjects.length && !start) problems.push(`line ${line.n}: a link needs an @item on a line above it`);
    if (!line.link && line.indent > 0 && subjects.length) problems.push(`line ${line.n}: an item line starts at the left edge (or begin it with ~link)`);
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

// Fields filled under the kind that offers them (its own kinds, their parents), else as its own.
function withFields(items: Item[], world: string, thing: Thing, spec: ItemSpec): Thing {
  const kinds = thingKindsIn(items, world);
  const offering = (field: string) => thing.kinds.flatMap((k) => lineOf(kinds, k)).find((k) => k.fields.some((f) => same(f.name, field)))?.key;
  const filled: ThingField[] = spec.fields.map(([field, value]) => ({ ...(offering(field) ? { of: offering(field) } : {}), field, value }));
  const kept = thing.fields.filter((f) => !filled.some((g) => same(g.field, f.field)));
  return { ...thing, fields: [...kept, ...filled], ...(spec.tags.length ? { tags: [...new Set([...(thing.tags ?? []), ...spec.tags])] } : {}) };
}

function lineOf(kinds: ThingKind[], key: string): ThingKind[] {
  const out: ThingKind[] = [];
  let at: ThingKind | undefined = kinds.find((k) => k.key === key);
  while (at && !out.includes(at)) (out.push(at), (at = kinds.find((k) => k.key === at!.flavourOf)));
  return out;
}
