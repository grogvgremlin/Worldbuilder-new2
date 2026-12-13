// Places with a size (owner, 13 Dec): "Things connect at the edge." … "treat an item with size as a network
// in terms of a journey - the same options, etc. features drive things." … the size is the place's value of
// the field its connectors measure by ("1 is fine"). Journeys end at the edge for now; a place without a
// size is a point. Build log "13 Dec: size on items and places (agreed)".
import { describe, expect, it } from "vitest";
import type { Feature, Item, Journey, LinkKind, Thing } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn } from "../src/world/models";
import { activateFeature, setFeatureValue } from "../src/world/features";
import { crossedAs, crossingKey } from "../src/world/crossings";
import { linkOf } from "../src/world/lookups";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;
const stops = ["averheim", "kleindorf", "hof"];

function world() {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const thing = (name: string): Thing => ({ key: key(name), kind: "thing", world: W, name, kinds: [place], fields: [] });
  let items: Item[] = [...start, ...stops.map(thing)];
  const road = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const links: string[] = [];
  [10, 5].forEach((length, i) => {
    const made = join(items, W, key(stops[i]), road, key(stops[i + 1]));
    items = setLinkValue(made.items, made.link!, "length", String(length));
    links.push(made.link!);
  });
  items = addReadyMadeModels(items, W);
  const mud: Feature = { key: `${W}.feature.mud`, kind: "feature", world: W, form: "feature", name: "Mud", fields: [{ name: "speed" }] };
  items = [...items, mud];
  const speed = modelsIn(items, W).find((m) => m.name === "Speed")!;
  const sized = (size: string) => items.map((i) => (i.key === key("kleindorf") ? { ...(i as Thing), fields: [{ field: "length", value: size }] } : i));
  return { items, links, mud: mud.key, sized, journey: (extra: Partial<Journey> = {}): Journey => ({ places: stops.map(key), links, model: speed.key, ...extra }) };
}

const total = (items: Item[], j: Journey) => workOutJourney(items, j).end!;

describe("a place with a size", () => {
  it("passing through, it's crossed edge to edge: a leg of its own", () => {
    const w = world();
    const point = workOutJourney(w.items, w.journey());
    const r = workOutJourney(w.sized("2"), w.journey());
    expect(r.legs.map((l) => [l.from, l.to, l.crossing])).toEqual([
      [key("averheim"), key("kleindorf"), undefined],
      [key("kleindorf"), key("kleindorf"), key("kleindorf")],
      [key("kleindorf"), key("hof"), undefined],
    ]);
    expect(r.legs[1].length).toBe(2);
    expect(r.end! - point.end!).toBeCloseTo(r.legs[1].end! - r.legs[1].start!, 9);
    expect(r.legs[1].end! - r.legs[1].start!).toBeCloseTo((point.legs[0].end! - point.legs[0].start!) * 2 / 10, 6); // the same speed as the road: 2 of 10
    expect(r.arrivals.map((a) => a.place)).toEqual(stops.map(key)); // reached at its edge, once
  });

  it("without a size, or 0, a point: as before", () => {
    const w = world();
    expect(total(w.sized("0"), w.journey())).toBeCloseTo(total(w.items, w.journey()), 9);
    expect(workOutJourney(w.sized("0"), w.journey()).legs).toHaveLength(2);
  });

  it("where it starts or ends, not crossed: it ends at the edge", () => {
    const w = world();
    const items = w.sized("2");
    expect(workOutJourney(items, { ...w.journey(), places: [key("averheim"), key("kleindorf")], links: [w.links[0]] }).legs).toHaveLength(1);
    expect(workOutJourney(items, { ...w.journey(), places: [key("kleindorf"), key("hof")], links: [w.links[1]] }).legs).toHaveLength(1);
  });

  it("its features drive the crossing, and only it", () => {
    const w = world();
    let items = activateFeature(w.sized("2"), key("kleindorf"), w.mud).items;
    items = setFeatureValue(items, key("kleindorf"), w.mud, "speed", "*0.5");
    const plain = workOutJourney(w.sized("2"), w.journey());
    const muddy = workOutJourney(items, w.journey());
    const took = (r: ReturnType<typeof workOutJourney>, n: number) => r.legs[n].end! - r.legs[n].start!;
    expect(took(muddy, 1)).toBeCloseTo(took(plain, 1) * 2, 6);
    expect(took(muddy, 0)).toBeCloseTo(took(plain, 0), 9);
    expect(took(muddy, 2)).toBeCloseTo(took(plain, 2), 9);
  });

  it("the same options as a connector on the journey: its own length here", () => {
    const w = world();
    const r = workOutJourney(w.sized("2"), w.journey({ stretches: [{ link: crossingKey(key("kleindorf")), values: [{ input: "length", value: "4" }] }] }));
    expect(r.legs[1].length).toBe(4);
  });

  it("a wait there is taken once, before crossing", () => {
    const w = world();
    const r = workOutJourney(w.sized("2"), w.journey({ stops: [{ place: key("kleindorf"), wait: "3" }] }));
    expect(r.legs.map((l) => l.wait)).toEqual([0, 3, 0]);
    expect(r.legs[1].start! - r.legs[0].end!).toBeCloseTo(3, 9);
    expect(r.legs[2].start!).toBeCloseTo(r.legs[1].end!, 9);
  });
});

// Owner, 13 Dec: "treat nodes with size like this network type … with the override at the node level … (for
// a journey, the network first, overridden by item card, overridden by journey item setting.)" Then: "We had a
// three step waterfall. I wouldn't want arrival by boat translate into moving across the town by boat??": the
// item template's, the item's, the journey's; never how it was reached.
describe("which network type a place is crossed as", () => {
  const withStreets = () => {
    const w = world();
    const streets: LinkKind = { key: `${W}.link-kind.streets`, kind: "link-kind", world: W, name: "streets", direction: "both ways", hierarchy: "none", strictness: "warn", fields: [{ name: "length", measures: true }] } as LinkKind;
    const lanes: LinkKind = { ...streets, key: `${W}.link-kind.lanes`, name: "lanes" };
    const items = [...w.sized("2"), streets, lanes];
    const town = (items.find((i) => i.key === key("kleindorf")) as Thing).kinds[0];
    return { ...w, items, streets: streets.key, lanes: lanes.key, town };
  };
  const road = (w: ReturnType<typeof withStreets>) => linkOf(w.items, w.links[0])!.linkKind;
  const as = (items: Item[], j: Journey) => crossedAs(items, j, key("kleindorf"));

  it("with nothing set: the journey's own settings, not the network it was reached by", () => {
    const w = withStreets();
    expect(as(w.items, w.journey())).toEqual({ from: "none" });
    const r = workOutJourney(w.items, w.journey({ networks: [{ networkType: road(w), values: [{ input: "length", value: "4" }] }] }));
    expect(r.legs[1].crossing).toBe(key("kleindorf"));
    expect(r.legs[1].length).toBe(2); // the road's settings don't reach inside
    expect(r.legs[0].length).toBe(4);
  });

  it("as its item template says; the item's own over that; the journey's over both", () => {
    const w = withStreets();
    let items = w.items.map((i) => (i.key === w.town ? { ...i, crossedAs: w.streets } : i)) as Item[];
    expect(as(items, w.journey())).toEqual({ networkType: w.streets, from: "template" });
    expect(workOutJourney(items, w.journey()).legs[1].link?.linkKind).toBe(w.streets);
    items = items.map((i) => (i.key === key("kleindorf") ? { ...i, crossedAs: w.lanes } : i)) as Item[];
    expect(as(items, w.journey())).toEqual({ networkType: w.lanes, from: "item" });
    expect(as(items, w.journey({ stretches: [{ link: crossingKey(key("kleindorf")), crossedAs: w.streets }] }))).toEqual({ networkType: w.streets, from: "journey" });
    // one no longer there is passed over
    items = items.map((i) => (i.key === key("kleindorf") ? { ...i, crossedAs: `${W}.link-kind.gone` } : i)) as Item[];
    expect(as(items, w.journey()).from).toBe("template");
  });

  it("a network type set on a network type isn't read (#288's mistake)", () => {
    const w = withStreets();
    const items = w.items.map((i) => (i.key === road(w) ? { ...i, crossedAs: w.streets } : i)) as Item[];
    expect(as(items, w.journey())).toEqual({ from: "none" });
  });

  it("the journey's settings for that network type then apply inside it", () => {
    const w = withStreets();
    const items = w.items.map((i) => (i.key === key("kleindorf") ? { ...i, crossedAs: w.streets } : i)) as Item[];
    const plain = workOutJourney(items, w.journey());
    const set = workOutJourney(items, w.journey({ networks: [{ networkType: w.streets, values: [{ input: "length", value: "4" }] }] }));
    expect(plain.legs[1].length).toBe(2);
    expect(set.legs[1].length).toBe(4);
    expect(set.legs[0].length).toBe(plain.legs[0].length); // the road's own aren't touched
  });
});
