// An event in layers (owner, 12 Dec): "I have the top box on an event card, this is basically the packages,
// so let's make them equivalent. Then I have down to networks and items. This is the templates." A package is
// the top box; a template the lower part, pointing at a package; an event follows a template; each level
// keeps its own differences. src/world/event-layers.ts.
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25 (40 in all), all by "adjacent to".
import { describe, expect, it } from "vitest";
import type { EventTemplate, Item, Journey, Model, ModelSlot, Thing } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn } from "../src/world/models";
import { journeyLiveSetup, setSlotInput, setupOfPackage } from "../src/world/model-setup";
import { applyChoice, applyChoices, copyToTemplate, ownOverTemplate, hasDifferences, differsHere, effectiveJourney, followersOf, linkedToPackage, linkedToTemplate, lowerOf, ownPatch, samePackages, sameTemplates, templateJourneyFrom, topBoxOf } from "../src/world/event-layers";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;

function world() {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const thing = (name: string): Thing => ({ key: key(name), kind: "thing", world: W, name, kinds: [place], fields: [] });
  let items: Item[] = [...start, ...["averheim", "kleindorf", "hof", "streissen", "bob"].map(thing)];
  const road = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const stops = ["averheim", "kleindorf", "hof", "streissen"];
  const links: string[] = [];
  [10, 5, 25].forEach((length, i) => {
    const made = join(items, W, key(stops[i]), road, key(stops[i + 1]));
    items = setLinkValue(made.items, made.link!, "length", String(length));
    links.push(made.link!);
  });
  items = addReadyMadeModels(items, W);
  const model = (name: string) => modelsIn(items, W).find((m) => m.name === name)!;
  const journey = (extra: Partial<Journey> = {}): Journey => ({ places: stops.map(key), links, ...extra });
  const set = (next: Item[]) => (items = next);
  return { get items() { return items; }, set, model, journey, road };
}

// A package holding a top box: the weary speed, slowing 2, slices of 1/16, a rest at stops.
function boxed(w: ReturnType<typeof world>): Model {
  const plain = w.model("Speed with weariness");
  const setup = setSlotInput(setupOfPackage(w.items, plain)!, "m1", "slowing", { value: "2" });
  const pkg: Model = { key: `${W}.model.weary-walker`, kind: "model", world: W, name: "Weary walker", measure: "package", rate: "", inputs: [],
    box: { setup, setupFollows: false, models: [w.model("Speed, slowed by weariness").key, w.model("Weariness, carried").key], waitModel: w.model("Rest at stops").key, values: [{ input: "rest", value: "1" }], slice: "1/16", splitAll: true } };
  w.set([...w.items, pkg]);
  return pkg;
}

function template(w: ReturnType<typeof world>, pkg: string, extra: Partial<Journey> = {}): EventTemplate {
  const t: EventTemplate = { key: `${W}.event-template.messenger`, kind: "event-template", world: W, name: "Lone messenger", journey: { places: [], links: [], setupFrom: pkg, what: key("bob"), networks: [{ networkType: w.road, transport: key("bob") }], ...extra } };
  w.set([...w.items, t]);
  return t;
}

const flat = (setup: ModelSlot | undefined, name: string) => setup?.inputs?.find((i) => i.name === name)?.value;
const replace = (items: Item[], next: Item) => items.map((i) => (i.key === next.key ? next : i));

describe("a package is the top box", () => {
  it("an event taking it gets the whole top box: set-up, wait, values, slices, stops on the way", () => {
    const w = world();
    const pkg = boxed(w);
    const eff = effectiveJourney(w.items, w.journey({ setupFrom: pkg.key }));
    expect(flat(eff.setup, "slowing")).toBe("2");
    expect([eff.waitModel, eff.slice, eff.splitAll]).toEqual([w.model("Rest at stops").key, "1/16", true]);
    expect(eff.values).toEqual([{ input: "rest", value: "1" }]);
    // Worked out the same as the box written out on the event itself.
    const own = workOutJourney(w.items, w.journey({ ...pkg.box }));
    expect(workOutJourney(w.items, w.journey({ setupFrom: pkg.key })).end).toBeCloseTo(own.end!, 6);
  });

  it("what the event sets itself is a difference; the same as the package isn't kept", () => {
    const w = world();
    const pkg = boxed(w);
    const j = w.journey({ setupFrom: pkg.key });
    expect(ownPatch(w.items, j, { slice: "1/16", splitAll: true })).toEqual({ slice: undefined, splitAll: undefined });
    expect(ownPatch(w.items, j, { slice: "1/4", splitAll: false })).toEqual({ slice: "1/4", splitAll: false });
    expect(ownPatch(w.items, j, { values: [{ input: "rest", value: "1" }, { input: "slowing", value: "5" }] })).toEqual({ values: [{ input: "slowing", value: "5" }] });
    const mine = { ...j, slice: "1/4", splitAll: false };
    expect(differsHere(w.items, mine, "slice")).toBe(true);
    expect(differsHere(w.items, mine, "waitModel")).toBe(false);
    expect(effectiveJourney(w.items, mine).splitAll).toBe(false);
  });

  it("a change to the package reaches the event; the event's differences stay", () => {
    const w = world();
    const pkg = boxed(w);
    const j = w.journey({ setupFrom: pkg.key, slice: "1/4" });
    w.set(replace(w.items, { ...pkg, box: { ...pkg.box, slice: "1/2", splitAll: false } }));
    const eff = effectiveJourney(w.items, j);
    expect([eff.slice, eff.splitAll]).toEqual(["1/4", false]);
  });

  it("no wait model, set on the event, wins over the package's", () => {
    const w = world();
    const pkg = boxed(w);
    const none = workOutJourney(w.items, w.journey({ setupFrom: pkg.key, waitModel: "" }));
    const rest = workOutJourney(w.items, w.journey({ setupFrom: pkg.key }));
    expect(rest.nodes.map((n) => n.wait)).toEqual([0, 1, 1]); // a rest of 1 at Kleindorf and Hof
    expect(none.nodes.map((n) => n.wait)).toEqual([0, 0, 0]);
  });

  it("the top box saved as a package, then linked: works out the same, following it", () => {
    const w = world();
    const pkg = boxed(w);
    const j = w.journey({ setupFrom: pkg.key, slice: "1/4", values: [{ input: "rest", value: "2" }] });
    const saved: Model = { key: `${W}.model.mine`, kind: "model", world: W, name: "Mine", measure: "package", rate: "", inputs: [], box: topBoxOf(w.items, j) };
    w.set([...w.items, saved]);
    const linked = { ...j, ...linkedToPackage(saved.key) };
    expect(linked.slice).toBeUndefined();
    expect(workOutJourney(w.items, linked).end).toBeCloseTo(workOutJourney(w.items, j).end!, 6);
  });
});

describe("a template is the lower part, and points at a package", () => {
  it("an event following it gets what moves, the network type's settings and the package's top box", () => {
    const w = world();
    const pkg = boxed(w);
    const t = template(w, pkg.key);
    const eff = effectiveJourney(w.items, w.journey({ template: t.key }));
    expect(eff.what).toBe(key("bob"));
    expect(eff.networks).toEqual([{ networkType: w.road, transport: key("bob") }]);
    expect([eff.slice, flat(eff.setup, "slowing")]).toEqual(["1/16", "2"]);
  });

  it("each level's differences: the template's on the package, the event's on the template", () => {
    const w = world();
    const pkg = boxed(w);
    const t = template(w, pkg.key, { setupDiffs: [{ slot: "m1", name: "lowest", input: { name: "lowest", value: "3" } }], slice: "1/8" });
    const j = w.journey({ template: t.key, setupDiffs: [{ slot: "m1", name: "slowing", input: { name: "slowing", value: "4" } }] });
    const live = journeyLiveSetup(w.items, j);
    expect([flat(live, "slowing"), flat(live, "lowest")]).toEqual(["4", "3"]);
    expect(effectiveJourney(w.items, j).slice).toBe("1/8");
    // The package changes: what neither level set comes through.
    const setup = setSlotInput(pkg.box!.setup!, "m1", "base_speed", { value: "20" });
    w.set(replace(w.items, { ...pkg, box: { ...pkg.box, setup } }));
    expect(flat(journeyLiveSetup(w.items, j), "base_speed")).toBe("20");
  });

  it("a network type's settings merge field by field; the event keeps only what differs", () => {
    const w = world();
    const pkg = boxed(w);
    const t = template(w, pkg.key);
    const j = w.journey({ template: t.key });
    const patch = ownPatch(w.items, j, { networks: [{ networkType: w.road, transport: key("bob"), split: "no" }], what: key("bob") });
    expect(patch).toEqual({ networks: [{ networkType: w.road, split: "no" }], what: undefined });
    const eff = effectiveJourney(w.items, { ...j, ...patch });
    expect(eff.networks).toEqual([{ networkType: w.road, transport: key("bob"), split: "no" }]);
  });

  it("an event can pick its own package over the template's: the top box follows that, the lower part the template", () => {
    const w = world();
    const pkg = boxed(w);
    const t = template(w, pkg.key);
    const eff = effectiveJourney(w.items, w.journey({ template: t.key, setupFrom: w.model("Speed (vanilla)").key }));
    expect(eff.what).toBe(key("bob"));
    expect(eff.slice).toBeUndefined();
    expect(flat(eff.setup, "slowing")).toBeUndefined();
  });

  it("an event's lower part saved as a template, then linked: the same, following it", () => {
    const w = world();
    const pkg = boxed(w);
    const j = w.journey({ setupFrom: pkg.key, what: key("bob"), kinds: [{ kind: thingKindsIn(w.items, W)[0].key, wait: "2" }] });
    const t: EventTemplate = { key: `${W}.event-template.saved`, kind: "event-template", world: W, name: "Saved", journey: { places: [], links: [], ...lowerOf(w.items, j), setupFrom: pkg.key } };
    w.set([...w.items, t]);
    const linked = { ...j, ...linkedToTemplate(t.key) };
    expect(linked.what).toBeUndefined();
    expect(workOutJourney(w.items, linked).end).toBeCloseTo(workOutJourney(w.items, j).end!, 6);
    expect(followersOf([...w.items, { key: "e", kind: "event", world: W, name: "E", journey: linked }], t.key).map((i) => i.key)).toEqual(["e"]);
  });

  it("an event following a template saved as a template: still following the package, with every difference", () => {
    const w = world();
    const pkg = boxed(w);
    const t = template(w, pkg.key, { setupDiffs: [{ slot: "m1", name: "lowest", input: { name: "lowest", value: "3" } }], slice: "1/8" });
    const j = w.journey({ template: t.key, splitAll: false, setupDiffs: [{ slot: "m1", name: "slowing", input: { name: "slowing", value: "4" } }] });
    const saved = templateJourneyFrom(w.items, j);
    expect(saved.setupFrom).toBe(pkg.key);
    expect([saved.slice, saved.splitAll, saved.what]).toEqual(["1/8", false, key("bob")]);
    const t2: EventTemplate = { ...t, key: `${W}.event-template.two`, name: "Two", journey: saved };
    w.set([...w.items, t2]);
    const linked = { ...j, ...linkedToTemplate(t2.key) };
    const live = journeyLiveSetup(w.items, linked);
    expect([flat(live, "slowing"), flat(live, "lowest")]).toEqual(["4", "3"]);
    expect(workOutJourney(w.items, linked).end).toBeCloseTo(workOutJourney(w.items, j).end!, 6);
  });
});

describe("the same as a package or template already there (owner, 12 Dec: offer to link)", () => {
  it("a top box set by hand that works out as a package's is found; once linked, it isn't offered again", () => {
    const w = world();
    const pkg = boxed(w);
    const byHand = w.journey({ ...structuredClone(pkg.box) });
    expect(samePackages(w.items, byHand, W).map((p) => p.key)).toEqual([pkg.key]);
    expect(samePackages(w.items, { ...byHand, slice: "1/2" }, W)).toEqual([]);
    expect(samePackages(w.items, w.journey({ setupFrom: pkg.key }), W)).toEqual([]);
    // Set back by hand to match it, after following another.
    const set = { ...structuredClone(pkg.box), setupFrom: undefined };
    expect(samePackages(w.items, w.journey(set), W).map((p) => p.key)).toEqual([pkg.key]);
  });

  it("an event set up as a template's lower part and top box is found", () => {
    const w = world();
    const pkg = boxed(w);
    const t = template(w, pkg.key);
    const byHand = w.journey({ setupFrom: pkg.key, what: key("bob"), networks: [{ networkType: w.road, transport: key("bob") }] });
    expect(sameTemplates(w.items, byHand, W).map((x) => x.key)).toEqual([t.key]);
    expect(sameTemplates(w.items, { ...byHand, what: undefined }, W)).toEqual([]);
    expect(sameTemplates(w.items, w.journey({ template: t.key }), W)).toEqual([]);
  });
});

describe("when a package or template changes, each follower as chosen (owner, 12 Dec: 'some configurability')", () => {
  it("keeping its differences, dropping them, or kept as it was", () => {
    const w = world();
    const pkg = boxed(w);
    const t = template(w, pkg.key, { slice: "1/8" });
    const e = { key: "e", kind: "event" as const, world: W, name: "E", journey: w.journey({ template: t.key, what: key("hof"), splitAll: false }) };
    w.set([...w.items, e]);
    const before = w.items;
    expect(hasDifferences(before, e, t.key)).toBe(true);
    // The template changes: slices of 1/2, no rest.
    const after = replace(before, { ...t, journey: { ...t.journey, slice: "1/2", what: undefined } });
    const kept = applyChoice(before, e, t.key, "keep-differences");
    expect(effectiveJourney(after, (kept as typeof e).journey).slice).toBe("1/2");
    expect(effectiveJourney(after, (kept as typeof e).journey).what).toBe(key("hof"));
    const exact = applyChoice(before, e, t.key, "exact") as typeof e;
    expect([exact.journey.template, exact.journey.what, exact.journey.splitAll]).toEqual([t.key, undefined, undefined]);
    const was = applyChoice(before, e, t.key, "as-it-was") as typeof e;
    const eff = effectiveJourney(after, was.journey);
    expect([was.journey.template, eff.slice, eff.what, eff.splitAll]).toEqual([undefined, "1/8", key("hof"), false]);
    expect(workOutJourney(after, was.journey).end).toBeCloseTo(workOutJourney(before, e.journey).end!, 6);
  });

  it("a template following a package, kept as it was: the package's box written onto it", () => {
    const w = world();
    const pkg = boxed(w);
    const t = template(w, pkg.key);
    const was = applyChoice(w.items, t, pkg.key, "as-it-was") as EventTemplate;
    expect(was.journey.setupFrom).toBeUndefined();
    expect([was.journey.slice, was.journey.what]).toEqual(["1/16", key("bob")]);
  });
});

// One pop-up for every followers' question (clean-up, 12 Dec; owner: "converge where possible"): a plain
// model's followers are the events that use it, with the same three choices.
describe("when a plain model changes, the events using it as chosen", () => {
  it("lists the events using it; keeping their differences, dropping them, or kept as it was on a copy", () => {
    const w = world();
    const speed = w.model("Speed");
    const diff = { slot: "m1", name: "base_speed", input: { name: "base_speed", value: "12" } };
    const mk = (k: string, extra: Partial<Journey>) => ({ key: k, kind: "event" as const, world: W, name: k, journey: w.journey({ setupFrom: speed.key, models: [speed.key], ...extra }) });
    const e1 = mk("e1", { setupDiffs: [diff] });
    const e2 = mk("e2", {});
    w.set([...w.items, e1, e2]);
    const before = w.items;
    expect(followersOf(before, speed.key).map((f) => f.key)).toEqual(["e1", "e2"]); // events only: not the package holding it
    expect([hasDifferences(before, e1, speed.key), hasDifferences(before, e2, speed.key)]).toEqual([true, false]);
    // The model changes: twice as fast.
    const after = replace(before, { ...speed, rate: "base_speed * 2" });
    expect(applyChoices(before, after, speed.key, {})).toEqual(after); // every one keeps its differences: nothing to change
    const done = applyChoices(before, after, speed.key, { e1: "exact", e2: "as-it-was" });
    const now = (k: string) => done.find((i) => i.key === k) as typeof e1;
    expect(now("e1").journey.setupDiffs).toEqual([]);
    const copy = done.find((i) => i.kind === "model" && i.name === "Speed (as it was)") as Model;
    expect(copy.rate).toBe("base_speed");
    expect([now("e2").journey.setupFrom, now("e2").journey.setupFollows]).toEqual([copy.key, false]);
    expect(workOutJourney(done, now("e2").journey).end).toBeCloseTo(workOutJourney(before, e2.journey).end!, 6);
    expect(workOutJourney(done, now("e1").journey).end).toBeCloseTo(workOutJourney(before, e2.journey).end! / 2, 6);
  });
});

describe("an event's differences copied up to its template (owner, 12 Dec: 'give the option to port to the template')", () => {
  it("the template takes what moves, a network type's change, values and a slice; the event follows it, the same", () => {
    const w = world();
    const pkg = boxed(w);
    const t = template(w, pkg.key);
    const j = w.journey({ template: t.key, what: key("hof"), networks: [{ networkType: w.road, split: "no" }], values: [{ input: "rest", value: "3" }], slice: "1/4" });
    expect(ownOverTemplate(w.items, j)).toEqual(["what", "networks", "values", "slice"]);
    const before = effectiveJourney(w.items, j);
    const end = workOutJourney(w.items, j).end;
    const done = copyToTemplate(w.items, j)!;
    const after = replace(w.items, done.template);
    expect(ownOverTemplate(after, done.journey)).toEqual([]);
    expect(done.journey.template).toBe(t.key);
    // The template still follows its package, keeping only what differs from it.
    expect(done.template.journey.setupFrom).toBe(pkg.key);
    expect(done.template.journey.values).toEqual([{ input: "rest", value: "3" }]);
    expect(done.template.journey.waitModel).toBeUndefined();
    const eff = effectiveJourney(after, done.journey);
    expect([eff.what, eff.networks, eff.values, eff.slice]).toEqual([before.what, before.networks, before.values, before.slice]);
    expect(workOutJourney(after, done.journey).end).toBeCloseTo(end!, 6);
  });

  it("an event with its own package: only its lower part goes up; its package stays its own", () => {
    const w = world();
    const pkg = boxed(w);
    const t = template(w, pkg.key);
    const vanilla = w.model("Speed (vanilla)").key;
    const j = w.journey({ template: t.key, setupFrom: vanilla, transport: key("hof") });
    expect(ownOverTemplate(w.items, j)).toEqual(["transport"]);
    const done = copyToTemplate(w.items, j)!;
    expect([done.template.journey.transport, done.template.journey.setupFrom]).toEqual([key("hof"), pkg.key]);
    expect([done.journey.transport, done.journey.setupFrom]).toEqual([undefined, vanilla]);
  });

  it("nothing of its own, or no template: nothing to copy", () => {
    const w = world();
    const pkg = boxed(w);
    const t = template(w, pkg.key);
    expect(copyToTemplate(w.items, w.journey({ template: t.key }))).toBeUndefined();
    expect(copyToTemplate(w.items, w.journey({ what: key("hof") }))).toBeUndefined();
  });
});
