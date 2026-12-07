// Stub features (owner, 7 Dec): a feature on an item by its name only ("Old well"), not a feature of the
// world: no fields, no values ("what's the point"). Flagged as information (kinds.ts flagsIn). Made an
// item, it becomes an item of that name with no item template yet (a stub item), and its card opens;
// "it can go from there". Only that one: other items' stubs of the same
// name stay as they are ("if I upgrade one important old well I don't want to make all of them items").
// Made a feature (owner, 7 Dec: "need an option to make it a feature (and in this case do ask if other
// identical stubs are to be transformed)"): a feature of the world by that name (an existing one on
// items, if there is one; else a new one with no fields yet), put on the item in place of the stub, and
// on the chosen others too.
// Build log "7 Dec 2026: World — one sort of feature; names on the instance; stub features".

import type { Item, Thing } from "../items/items";
import { activateFeature, appliesTo } from "./features";
import { featuresIn, newFeature, newThing, thingsIn } from "./world";

function thingOf(items: Item[], key: string): Thing | undefined {
  return items.find((i): i is Thing => i.kind === "thing" && i.key === key);
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function stubFeaturesOf(items: Item[], key: string): string[] {
  return thingOf(items, key)?.stubFeatures ?? [];
}

function withStubs(items: Item[], key: string, stubs: string[]): Item[] {
  return items.map((i) => {
    if (i.kind !== "thing" || i.key !== key) return i;
    const out: Thing = { ...i, stubFeatures: stubs };
    if (!stubs.length) delete out.stubFeatures;
    return out;
  });
}

// Adds a stub feature by name; one already there by that name (case aside) is refused.
export function addStubFeature(items: Item[], key: string, name: string): { items: Item[]; problem?: string } {
  const clean = name.trim();
  if (!clean) return { items, problem: "a stub feature needs a name" };
  const stubs = stubFeaturesOf(items, key);
  if (stubs.some((s) => same(s, clean))) return { items, problem: `${clean} is already here` };
  return { items: withStubs(items, key, [...stubs, clean]) };
}

export function removeStubFeature(items: Item[], key: string, name: string): Item[] {
  return withStubs(items, key, stubFeaturesOf(items, key).filter((s) => s !== name));
}

// Makes one stub feature an item: a stub item of that name, and the stub feature goes. It isn't put
// anywhere (with no item template, no tree takes it yet): its card opens to go from there. Its key back.
export function stubFeatureToItem(items: Item[], world: string, key: string, name: string): { items: Item[]; thing?: string; problem?: string } {
  if (!stubFeaturesOf(items, key).includes(name)) return { items, problem: "it isn't there" };
  const made = newThing(items, world, name, []);
  return { items: [...removeStubFeature(items, key, name), made], thing: made.key };
}

// The other items in the world with a stub of this name (case aside), to ask about.
export function othersWithStub(items: Item[], world: string, key: string, name: string): Thing[] {
  return thingsIn(items, world).filter((t) => t.key !== key && (t.stubFeatures ?? []).some((s) => same(s, name)));
}

// Makes the stub a feature on `key` and on each of `others` (item keys), taking their stubs off. An item
// the feature can't go on (a clash, or refused) keeps its stub and is named in `problems`. Returns the
// feature's key, and whether it was made new (so its card can open for fields).
export function stubFeatureToFeature(items: Item[], world: string, key: string, name: string, others: string[] = []): { items: Item[]; feature?: string; made: boolean; problems: string[] } {
  if (!stubFeaturesOf(items, key).includes(name)) return { items, made: false, problems: ["it isn't there"] };
  const existing = featuresIn(items, world, "feature").find((f) => same(f.name, name) && appliesTo(items, f, "items"));
  const feature = existing ?? newFeature(items, world, name, "feature", { on: ["items"] });
  let out = existing ? items : [...items, feature];
  const problems: string[] = [];
  for (const holder of [key, ...others]) {
    const thing = thingOf(out, holder);
    const stub = thing?.stubFeatures?.find((s) => same(s, name));
    if (!thing || !stub) continue;
    const done = activateFeature(out, holder, feature.key);
    if (done.refused.length || done.clashes.length) {
      problems.push(`${thing.name} keeps ${stub} as a stub: ${done.refused.length ? done.refused.map((m) => m.why).join("; ") : "it clashes with a feature already there"}`);
      continue;
    }
    out = removeStubFeature(done.items, holder, stub);
  }
  return { items: out, feature: feature.key, made: !existing, problems };
}
