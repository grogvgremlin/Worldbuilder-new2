// Spans (owner, 13 Dec): something along a connector can run to a point, not just sit at one: "it can
// measure to a sat on or a distance point"; "adding something at 35% on a 33% paved road shouldn't assume
// the past value is wrong". Its features act on the part it covers. Build log "13 Dec: modifiers at every
// level, variables on features, persistence, spans".
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25; Speed's default 10.
import { describe, expect, it } from "vitest";
import type { Feature, Item, Journey, Thing } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn } from "../src/world/models";
import { addAlong, changeAlong, removeAlong } from "../src/world/along";
import { linkOf } from "../src/world/lookups";
import { positionFlags, spanOnStretch } from "../src/world/positions";
import { characteristicsOf, featuresOnStretch } from "../src/world/journey-inputs";
import { keepSpansAt } from "../src/world/spans";
import { alongOf } from "../src/world/along";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;
const stops = ["averheim", "kleindorf", "hof", "streissen"];

function world() {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const thing = (name: string): Thing => ({ key: key(name), kind: "thing", world: W, name, kinds: [place], fields: [] });
  let items: Item[] = [...start, ...stops.map(thing)];
  const road = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const links: string[] = [];
  [10, 5, 25].forEach((length, i) => {
    const made = join(items, W, key(stops[i]), road, key(stops[i + 1]));
    items = setLinkValue(made.items, made.link!, "length", String(length));
    links.push(made.link!);
  });
  items = addReadyMadeModels(items, W);
  const mud: Feature = { key: `${W}.feature.mud`, kind: "feature", world: W, form: "feature", name: "Mud", sitsOn: true, fields: [{ name: "speed" }] };
  const inn: Feature = { key: `${W}.feature.inn`, kind: "feature", world: W, form: "feature", name: "Inn", sitsOn: true, fields: [{ name: "rest" }] };
  items = [...items, mud, inn];
  const speed = modelsIn(items, W).find((m) => m.name === "Speed")!;
  return {
    get items() { return items; },
    set items(next: Item[]) { items = next; },
    links,
    // Something along the first connector, measured from Averheim.
    along(entry: { feature?: string; text?: string; at?: string; to?: string; toAt?: string; speed?: string }) {
      const made = addAlong(items, links[0], {
        ...(entry.feature ? { feature: entry.feature } : { text: entry.text ?? "Bell" }),
        measuredFrom: key("averheim"),
        ...(entry.at ? { fields: [{ field: "length", value: entry.at }] } : {}),
        ...(entry.to ? { to: entry.to } : {}),
        ...(entry.toAt ? { toFields: [{ field: "length", value: entry.toAt }] } : {}),
        ...(entry.speed ? { values: [{ field: "speed", value: entry.speed }] } : {}),
      });
      items = made.items;
      return made.key;
    },
    mud: mud.key,
    inn: inn.key,
    journey: (extra: Partial<Journey> = {}): Journey => ({ places: stops.map(key), links, model: speed.key, ...extra }),
    back: (): Journey => ({ places: [key("kleindorf"), key("averheim")], links: [links[0]], model: speed.key }),
  };
}

const took = (r: ReturnType<typeof workOutJourney>, n: number) => r.legs[n].end! - r.legs[n].start!;
const first = (w: ReturnType<typeof world>) => linkOf(w.items, w.links[0])!;

describe("a span along a connector", () => {
  it("mud from 2 to 6: half speed there only", () => {
    const w = world();
    const k = w.along({ feature: w.mud, at: "2", toAt: "6", speed: "*0.5" });
    expect(spanOnStretch(w.items, W, first(w), k)).toEqual({ from: 0.2, to: 0.6 });
    const r = workOutJourney(w.items, w.journey());
    expect(took(r, 0)).toBeCloseTo(0.2 + 0.8 + 0.4, 2);
    expect(took(r, 1)).toBeCloseTo(0.5, 6); // not on the next stretch
    for (const i of w.items.filter((i) => i.kind === "link")) expect(ItemSchema.safeParse(i).success).toBe(true);
  });

  it("the same travelled the other way", () => {
    const w = world();
    w.along({ feature: w.mud, at: "2", toAt: "6", speed: "*0.5" });
    expect(took(workOutJourney(w.items, w.back()), 0)).toBeCloseTo(1.4, 2);
  });

  it("acts on part of it, not on the connector's value as a whole", () => {
    const w = world();
    w.along({ feature: w.mud, at: "2", toAt: "6", speed: "*0.5" });
    expect(featuresOnStretch(w.items, first(w)).map((f) => f.where)).toEqual(["along part of it (20% to 60%)"]);
    expect(characteristicsOf(w.items, first(w), "from to").find((c) => c.name === "speed")).toBeUndefined();
  });

  it("one covering it all is as anything along it", () => {
    const w = world();
    w.along({ feature: w.mud, at: "0", toAt: "10", speed: "*0.5" });
    expect(featuresOnStretch(w.items, first(w))[0].span).toBeUndefined();
    expect(took(workOutJourney(w.items, w.journey()), 0)).toBeCloseTo(2, 6);
  });
});

describe("where a span ends", () => {
  it("to something on the road: it follows it", () => {
    const w = world();
    const bell = w.along({ text: "The Bell", at: "6" });
    const k = w.along({ feature: w.mud, at: "2", to: bell, speed: "*0.5" });
    expect(spanOnStretch(w.items, W, first(w), k)).toEqual({ from: 0.2, to: 0.6 });
    w.items = changeAlong(w.items, bell, {});
    const moved = w.items.map((i) => (i.kind === "link" && i.key === w.links[0] ? { ...i, along: i.along!.map((e) => (e.text === "The Bell" ? { ...e, fields: [{ field: "length", value: "8" }] } : e)) } : i));
    expect(spanOnStretch(moved, W, linkOf(moved, w.links[0])!, k)).toEqual({ from: 0.2, to: 0.8 });
    expect(took(workOutJourney(moved, w.journey()), 0)).toBeCloseTo(0.2 + 1.2 + 0.2, 2);
  });

  it("to an end of the connector", () => {
    const w = world();
    const k = w.along({ feature: w.mud, at: "5", to: key("kleindorf"), speed: "*0.5" });
    expect(spanOnStretch(w.items, W, first(w), k)).toEqual({ from: 0.5, to: 1 });
  });

  it("its end taken away: it stays where it last was, flagged", () => {
    const w = world();
    const bell = w.along({ text: "The Bell", at: "6" });
    const k = w.along({ feature: w.mud, at: "2", to: bell, toAt: "6", speed: "*0.5" });
    w.items = removeAlong(w.items, bell);
    expect(spanOnStretch(w.items, W, first(w), k)).toEqual({ from: 0.2, to: 0.6 });
    expect(positionFlags(w.items, W).map((f) => f.why).join(" | ")).toMatch(/ran to .*isn't on .* any more: it ends where it was/);
  });

  it("taken away after it moved: kept where it was last, not where it was first chosen", () => {
    const w = world();
    const bell = w.along({ text: "The Bell", at: "6" });
    const k = w.along({ feature: w.mud, at: "2", to: bell, toAt: "6", speed: "*0.5" });
    const moved = w.items.map((i) => (i.kind === "link" && i.key === w.links[0] ? { ...i, along: i.along!.map((e) => (e.text === "The Bell" ? { ...e, fields: [{ field: "length", value: "8" }] } : e)) } : i));
    const gone = removeAlong(keepSpansAt(moved, bell), bell);
    expect(alongOf(gone, w.links[0]).find((e) => e.feature)?.toFields).toEqual([{ field: "length", value: "8" }]);
    expect(spanOnStretch(gone, W, linkOf(gone, w.links[0])!, k)).toEqual({ from: 0.2, to: 0.8 });
  });

  it("a distance end never moves: something added at 35% leaves a 33% end where it is", () => {
    const w = world();
    const k = w.along({ feature: w.mud, at: "0", toAt: "33%", speed: "*0.5" });
    const before = spanOnStretch(w.items, W, first(w), k);
    w.along({ feature: w.inn, at: "35%" });
    expect(spanOnStretch(w.items, W, first(w), k)).toEqual(before);
    expect(before!.to).toBeCloseTo(0.33, 9);
  });
});

describe("a span along a road", () => {
  it("runs over two of its stretches: each takes its part", () => {
    const w = world();
    const road: Thing = { key: key("old road"), kind: "thing", world: W, name: "Old road", kinds: [], fields: [] };
    w.items = [...w.items.map((i) => (i.kind === "link" && w.links.slice(0, 2).includes(i.key) ? { ...i, partOf: [road.key] } : i)), road];
    const made = addAlong(w.items, road.key, { feature: w.mud, measuredFrom: key("averheim"), fields: [{ field: "length", value: "8" }], toFields: [{ field: "length", value: "12" }], values: [{ field: "speed", value: "*0.5" }] });
    w.items = made.items;
    expect(spanOnStretch(w.items, W, first(w), made.key)).toEqual({ from: 0.8, to: 1 });
    const second = spanOnStretch(w.items, W, linkOf(w.items, w.links[1])!, made.key)!;
    expect(second.from).toBe(0);
    expect(second.to).toBeCloseTo(0.4, 9);
    expect(spanOnStretch(w.items, W, linkOf(w.items, w.links[2])!, made.key)).toBeNull();
    const r = workOutJourney(w.items, w.journey());
    const route = (n: number) => r.legs.filter((l) => l.route === n).reduce((t, l) => t + l.end! - l.start!, 0);
    expect(route(0)).toBeCloseTo(0.8 + 0.4, 2);
    expect(route(1)).toBeCloseTo(0.4 + 0.3, 2);
  });
});

describe("spans on the journey", () => {
  it("split part way: each section takes its part of the span", () => {
    const w = world();
    w.along({ text: "The Bell", at: "4" });
    w.along({ feature: w.mud, at: "2", toAt: "6", speed: "*0.5" });
    const r = workOutJourney(w.items, w.journey({ splitAll: true }));
    const first = r.legs.filter((l) => l.route === 0);
    expect(first.map((l) => l.share)).toEqual([[0, 0.2], [0.2, 0.4], [0.4, 1]]); // at the Mud's start and the Bell
    expect(first.reduce((n, l) => n + l.end! - l.start!, 0)).toBeCloseTo(1.4, 2);
  });

  it("a change that persists is made on crossing into it", () => {
    const w = world();
    w.along({ feature: w.mud, at: "5", toAt: "10", speed: "+5 persists" });
    const r = workOutJourney(w.items, w.journey());
    expect(took(r, 0)).toBeCloseTo(0.5 + 5 / 15, 2);
    expect(took(r, 1)).toBeCloseTo(5 / 15, 2); // and goes on with it
  });

  it("a change per time counts from entering it", () => {
    const w = world();
    w.along({ feature: w.mud, at: "5", toAt: "10", speed: "+1 per time" });
    const r = workOutJourney(w.items, w.journey());
    expect(took(r, 0)).toBeCloseTo(0.5 + (-10 + Math.sqrt(110)), 2); // 10t + t²/2 = 5 from there
  });
});
