// Blocks (owner, 20 Dec; build log "20 Dec: waits until, blocks, and conditions on what something is", point
// 2): a feature's Open when. Coming to it the traveller waits until it's open; one that can never open stops
// the journey there (owner: block, and park switching transport). src/world/blocks.ts, journeys.ts.
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25 (40 in all); Speed's default 10.
import { describe, expect, it } from "vitest";
import type { Feature, Item, Journey, Link, Thing, ThingKind } from "../src/items/items";
import { Item as ItemSchema } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn } from "../src/world/models";
import { addAlong } from "../src/world/along";
import { openWhenOf } from "../src/world/blocks";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;
const stops = ["averheim", "kleindorf", "hof", "streissen"];

function world() {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const cart: ThingKind = { key: `${W}.thing-kind.cart`, kind: "thing-kind", world: W, name: "Cart", fields: [] };
  const thing = (name: string, kinds = [place]): Thing => ({ key: key(name), kind: "thing", world: W, name, kinds, fields: [] });
  let items: Item[] = [...start, cart, ...stops.map((n) => thing(n)), thing("bob"), thing("bessie", [cart.key])];
  const road = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const links: string[] = [];
  [10, 5, 25].forEach((length, i) => {
    const made = join(items, W, key(stops[i]), road, key(stops[i + 1]));
    items = setLinkValue(made.items, made.link!, "length", String(length));
    links.push(made.link!);
  });
  items = addReadyMadeModels(items, W);
  const feature = (name: string, openWhen: string, extra: Partial<Feature> = {}): Feature => ({ key: `${W}.feature.${name.toLowerCase().replace(/ /g, "-")}`, kind: "feature", world: W, form: "feature", name, on: ["items", "connectors"], fields: [], openWhen, ...extra });
  const pass = feature("Mountain Pass", "not (transport is Cart)");
  const gate = feature("Town gate", "mod(t, 1) >= 0.25");
  const bridge = feature("Drawbridge", "mod(t, 1) >= 0.5", { sitsOn: true, sitsAs: "range" });
  items = [...items, pass, gate, bridge];
  const speed = modelsIn(items, W).find((m) => m.name === "Speed")!;
  return {
    get items() { return items; },
    set items(next: Item[]) { items = next; },
    links, pass, gate, bridge,
    onLink(n: number, f: string) {
      items = items.map((i) => (i.key === links[n] ? ({ ...(i as Link), features: [f] }) : i));
    },
    atPlace(name: string, f: string) {
      items = items.map((i) => (i.key === key(name) ? ({ ...(i as Thing), features: [f] }) : i));
    },
    journey: (extra: Partial<Journey> = {}): Journey => ({ places: stops.map(key), links, what: key("bob"), model: speed.key, ...extra }),
  };
}

describe("blocks", () => {
  it("Open when is stored on the feature, and read through a flavour", () => {
    const w = world();
    expect(ItemSchema.safeParse(w.pass).success).toBe(true);
    const narrow: Feature = { key: `${W}.feature.narrow`, kind: "feature", world: W, form: "feature", name: "Narrow pass", flavourOf: w.pass.key, fields: [] };
    w.items = [...w.items, narrow];
    expect(openWhenOf(w.items, narrow.key)).toBe("not (transport is Cart)");
  });

  it("closed for good: the journey stops at the pass, said, and what follows isn't reached", () => {
    const w = world();
    w.onLink(1, w.pass.key);
    // On foot: open.
    expect(workOutJourney(w.items, w.journey()).end).toBeCloseTo(4);
    const r = workOutJourney(w.items, w.journey({ transport: key("bessie") }));
    expect(r.end).toBeUndefined();
    const flag = r.flags.find((f) => f.level === "break")!;
    expect(flag.leg).toBe(1);
    expect(flag.why).toBe("Mountain Pass (kleindorf to hof): closed, open when the transport isn't a Cart (nothing it reads changes while waiting). Choose another transport for this stretch.");
    expect(r.legs[0].end).toBeCloseTo(1); // reached Kleindorf
    expect(r.legs[1].end).toBeUndefined();
    expect(r.arrivals.map((a) => a.time)).toEqual([0, 1, undefined, undefined]);
    // Another transport on that stretch alone: through (the cart is left before it).
    const r2 = workOutJourney(w.items, w.journey({ transport: key("bessie"), stretches: [{ link: w.links[1], transport: key("bob") }] }));
    expect(r2.end).toBeCloseTo(4);
  });

  it("closed until a time: waits where it sets off along the connector", () => {
    const w = world();
    w.onLink(1, w.gate.key);
    const r = workOutJourney(w.items, w.journey());
    // At Kleindorf at 1 (open: mod 0 < 0.25? no: closed until 1.25).
    expect(r.legs[1].wait).toBeCloseTo(0.25, 3);
    expect(r.legs[1].block).toMatchObject({ features: ["Town gate"], until: { met: true } });
    expect(r.end).toBeCloseTo(4.25, 3);
  });

  it("a place's feature: waits at the gate on arriving (owner, 20 Dec: \"Check it when arriving\")", () => {
    const w = world();
    w.atPlace("hof", w.gate.key);
    const r = workOutJourney(w.items, w.journey());
    // Hof at 1.5: open (≥ 0.25). Then: a gate that opens at half past.
    expect(r.legs[2].wait).toBe(0);
    w.items = w.items.map((i) => (i.key === w.gate.key ? { ...(i as Feature), openWhen: "mod(t, 1) < 0.25" } : i));
    const r2 = workOutJourney(w.items, w.journey());
    expect(r2.legs[2].wait).toBeCloseTo(0.5, 3); // all waited at Hof, the gate included
    expect(r2.nodes[2].block?.features).toEqual(["Town gate"]);
    // Going straight past it: not read.
    const r3 = workOutJourney(w.items, w.journey({ stops: [{ place: key("hof"), interact: "no" }] }));
    expect(r3.legs[2].wait).toBe(0);
  });

  it("only where it's come to: a connector's block once, not again on each part of it", () => {
    const w = world();
    // The gate on all of the last connector, shut at Hof (1.5) until the hour.
    w.items = w.items.map((i) => (i.key === w.gate.key ? { ...(i as Feature), openWhen: "mod(t, 1) < 0.25" } : i));
    w.onLink(2, w.gate.key);
    // The connector cut by a range with an Open when that's always so.
    const made = addAlong(w.items, w.links[2], { feature: w.bridge.key, measuredFrom: key("hof"), fields: [{ field: "length", value: "10" }], end: { from: key("hof"), fields: [{ field: "length", value: "20" }] } });
    w.items = made.items.map((i) => (i.key === w.bridge.key ? { ...(i as Feature), openWhen: "t >= 0" } : i));
    const r = workOutJourney(w.items, w.journey());
    expect(r.legs.filter((l) => l.route === 2).length).toBe(3);
    expect(r.legs.filter((l) => l.block).map((l) => l.block!.features)).toEqual([["Town gate"]]);
  });

  it("a range: waits where it starts", () => {
    const w = world();
    // The drawbridge from 10 to 20 along the last connector (25) from Hof: reached at 1.5 + 1 = 2.5, open (≥ 0.5).
    const made = addAlong(w.items, w.links[2], { feature: w.bridge.key, measuredFrom: key("hof"), fields: [{ field: "length", value: "10" }], end: { from: key("hof"), fields: [{ field: "length", value: "20" }] } });
    w.items = made.items;
    const r = workOutJourney(w.items, w.journey());
    const last = r.legs.filter((l) => l.route === 2);
    expect(last.map((l) => l.share!.map((x) => +x.toFixed(2)))).toEqual([[0, 0.4], [0.4, 0.8], [0.8, 1]]);
    expect(last.map((l) => +l.wait.toFixed(3))).toEqual([0, 0, 0]);
    // Opens on the hour instead: reached at 2.5, waits 0.5.
    w.items = w.items.map((i) => (i.key === w.bridge.key ? { ...(i as Feature), openWhen: "mod(t, 1) < 0.25" } : i));
    const r2 = workOutJourney(w.items, w.journey());
    const last2 = r2.legs.filter((l) => l.route === 2);
    expect(last2.map((l) => +l.wait.toFixed(3))).toEqual([0, 0.5, 0]);
    expect(r2.end).toBeCloseTo(4.5, 3);
  });

  it("on arriving, the transport it came by", () => {
    const w = world();
    w.atPlace("kleindorf", w.pass.key);
    // By cart only to Kleindorf: it can't get in.
    const r = workOutJourney(w.items, w.journey({ stretches: [{ link: w.links[0], transport: key("bessie") }] }));
    expect(r.end).toBeUndefined();
    expect(r.flags.find((f) => f.level === "break")?.why).toMatch(/^Mountain Pass \(kleindorf\): closed/);
    // By cart only from Kleindorf: in on foot.
    const r2 = workOutJourney(w.items, w.journey({ stretches: [{ link: w.links[1], transport: key("bessie") }] }));
    expect(r2.end).toBeCloseTo(4);
  });

  it("the last place too: a gate shut at the end is waited at; one that never opens, not reached", () => {
    const w = world();
    w.items = w.items.map((i) => (i.key === w.gate.key ? { ...(i as Feature), openWhen: "t >= 4.5" } : i));
    w.atPlace("streissen", w.gate.key);
    const r = workOutJourney(w.items, w.journey());
    expect(r.end).toBeCloseTo(4.5, 3);
    expect(r.endBlock?.features).toEqual(["Town gate"]);
    w.atPlace("streissen", w.pass.key);
    const r2 = workOutJourney(w.items, w.journey({ transport: key("bessie") }));
    expect(r2.end).toBeUndefined();
    expect(r2.arrivals.at(-1)?.time).toBeUndefined();
  });

  it("the first place isn't checked: it sets off from inside", () => {
    const w = world();
    w.atPlace("averheim", w.pass.key);
    expect(workOutJourney(w.items, w.journey({ transport: key("bessie") })).end).toBeCloseTo(4);
  });

  it("the traveller: closed to this traveller", () => {
    const w = world();
    w.items = w.items.map((i) => (i.key === w.pass.key ? { ...(i as Feature), openWhen: "traveller is not Bob" } : i));
    w.onLink(0, w.pass.key);
    const r = workOutJourney(w.items, w.journey());
    expect(r.flags.find((f) => f.level === "break")?.why).toMatch(/Mountain Pass \(averheim to kleindorf\): closed, open when the traveller isn't Bob .*Closed to this traveller\./);
  });

  it("a point on a connector: waits at the point itself, part way along (owner, 20 Dec: \"B\")", () => {
    const w = world();
    const ferry: Feature = { key: `${W}.feature.ferry`, kind: "feature", world: W, form: "feature", name: "Ferry", on: ["items", "connectors"], sitsOn: true, fields: [], openWhen: "mod(t, 1) < 0.25" };
    w.items = [...w.items, ferry];
    // The ferry 10 along the last connector (25) from Hof: reached at 1.5 + 1 = 2.5; it goes on the hour.
    const made = addAlong(w.items, w.links[2], { feature: ferry.key, measuredFrom: key("hof"), fields: [{ field: "length", value: "10" }] });
    expect(made.problem).toBeUndefined();
    w.items = made.items;
    const r = workOutJourney(w.items, w.journey());
    const last = r.legs.filter((l) => l.route === 2);
    expect(last.map((l) => l.share!.map((x) => +x.toFixed(2)))).toEqual([[0, 0.4], [0.4, 1]]);
    expect(last.map((l) => +l.wait.toFixed(3))).toEqual([0, 0.5]);
    expect(last[1].block?.features).toEqual(["Ferry"]);
    expect(r.end).toBeCloseTo(4.5, 3);
    // Not a stop: no arrival there.
    expect(r.arrivals.length).toBe(4);
    // Never open: it gets to the ferry and no further.
    w.items = w.items.map((i) => (i.key === ferry.key ? { ...(i as Feature), openWhen: "transport is not Cart" } : i));
    const r2 = workOutJourney(w.items, w.journey({ transport: key("bessie") }));
    const last2 = r2.legs.filter((l) => l.route === 2);
    expect(last2[0].end).toBeCloseTo(2.5, 3);
    expect(last2[1].end).toBeUndefined();
    expect(r2.flags.find((f) => f.level === "break")?.why).toMatch(/^Ferry \(/);
  });
});
