// Waits until (owner, 20 Dec; build log "20 Dec: waits until, blocks, and conditions on what something is",
// point 1): a condition beside a wait (a stop on the event, an item type's, a span's stop). A set wait first,
// then until it holds (owner: "A"), the waiting models running, checked slice by slice. Never: given up, said.
// The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25 (40 in all), at 10 a unit.
import { describe, expect, it } from "vitest";
import type { Item, Journey, Model, Thing } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels } from "../src/world/models";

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
  const travel: Model = { key: `${W}.model.pace`, kind: "model", world: W, name: "Pace", measure: "length", rate: "10 + weariness * 0", inputs: [] };
  // Weariness: 1 a unit on the move, 0.5 off a unit waiting.
  const tiring: Model = { key: `${W}.model.tiring`, kind: "model", world: W, name: "Tiring", measure: "carried", carries: "weariness", rate: "1", waiting: "-0.5", inputs: [] };
  items = [...items, travel, tiring];
  const journey = (extra: Partial<Journey> = {}): Journey => ({ places: stops.map(key), links, what: key("bob"), models: [travel.key, tiring.key], ...extra });
  return { items, journey, place, links, tiring };
}

describe("waits until", () => {
  it("a time: waits at Kleindorf (reached at 1) until the next dawn, mod(t, 1) >= 0.25", () => {
    const w = world();
    const r = workOutJourney(w.items, w.journey({ stops: [{ place: key("kleindorf"), until: "mod(t, 1) >= 0.25" }] }));
    expect(r.nodes[1].wait).toBeCloseTo(0.25, 3);
    expect(r.nodes[1].until).toMatchObject({ text: "mod(t, 1) >= 0.25", met: true });
    expect(r.end).toBeCloseTo(4.25, 3);
  });

  it("the traveller's own state: rests at Kleindorf until weariness < 0.5 (reached at 1, it falls 0.5 a unit)", () => {
    const w = world();
    const r = workOutJourney(w.items, w.journey({ stops: [{ place: key("kleindorf"), until: "weariness < 0.5" }] }));
    expect(r.nodes[1].wait).toBeCloseTo(1, 2);
    expect(r.carried.at.find((a) => a.index === 1)?.left?.[w.tiring.key]).toBeCloseTo(0.5, 2);
  });

  it("a set wait first, then until (owner: A)", () => {
    const w = world();
    // Waits 0.5 (weariness 1 → 0.75), then until it's under 0.5: 0.5 more.
    const r = workOutJourney(w.items, w.journey({ stops: [{ place: key("kleindorf"), wait: "0.5", until: "weariness < 0.5" }] }));
    expect(r.nodes[1].wait).toBeCloseTo(1, 2);
    // Already so after the set wait: no more.
    const r2 = workOutJourney(w.items, w.journey({ stops: [{ place: key("kleindorf"), wait: "2", until: "weariness < 0.5" }] }));
    expect(r2.nodes[1].wait).toBeCloseTo(2, 5);
  });

  it("already so on arriving: no wait", () => {
    const w = world();
    const r = workOutJourney(w.items, w.journey({ stops: [{ place: key("kleindorf"), until: "weariness < 5" }] }));
    expect(r.nodes[1].wait).toBe(0);
    expect(r.end).toBeCloseTo(4);
  });

  it("set on an item type: every place of it", () => {
    const w = world();
    const r = workOutJourney(w.items, w.journey({ kinds: [{ kind: w.place, until: "mod(t, 1) = 0" }] }));
    // Averheim at 0 (already so), Kleindorf at 1 (so), Hof at 1.5 → 2: 0.5.
    expect(r.nodes.map((n) => Math.round(n.wait * 1000) / 1000)).toEqual([0, 0, 0.5]);
  });

  it("never so: given up, the flag says what it waited for, and nothing after it is reached", () => {
    const w = world();
    // Weariness doesn't change while waiting here (no waiting rate).
    const items = w.items.map((i) => (i.key === w.tiring.key ? { ...(i as Model), waiting: undefined } : i));
    const r = workOutJourney(items, w.journey({ stops: [{ place: key("hof"), until: "weariness > 100" }] }));
    expect(r.flags.find((f) => f.level === "break")?.why).toMatch(/hof: waited until weariness > 100, which never came/);
    expect(r.end).toBeUndefined();
    expect(r.arrivals.at(-1)?.time).toBeUndefined();
    // Said as soon as nothing it reads changes.
    expect(r.flags.find((f) => f.level === "break")?.why).toMatch(/nothing it reads changes while waiting/);
    // A time that never comes: the limit.
    const r2 = workOutJourney(items, w.journey({ stops: [{ place: key("hof"), until: "t < 0" }] }));
    expect(r2.flags.find((f) => f.level === "break")?.why).toMatch(/given up after 10000/);
  });

  it("a condition that can't be read, or reads what isn't there, is said and not waited for", () => {
    const w = world();
    const r = workOutJourney(w.items, w.journey({ stops: [{ place: key("kleindorf"), until: "weariness <" }] }));
    expect(r.flags.find((f) => /can't be read/.test(f.why))?.level).toBe("warn");
    const r2 = workOutJourney(w.items, w.journey({ stops: [{ place: key("kleindorf"), until: "tide > 2" }] }));
    expect(r2.flags.find((f) => /tide/.test(f.why))?.why).toMatch(/kleindorf: waits until tide > 2, but tide isn't found there: not waited for/);
    expect(r2.end).toBeCloseTo(4);
  });

  it("reads the place's own fields, and what it is", () => {
    const w = world();
    const items = w.items.map((i) => (i.key === key("kleindorf") ? { ...(i as Thing), fields: [{ field: "opens", value: "1.5" }] } : i));
    const r = workOutJourney(items, w.journey({ stops: [{ place: key("kleindorf"), until: "t >= opens" }] }));
    expect(r.nodes[1].wait).toBeCloseTo(0.5, 3);
    const r2 = workOutJourney(w.items, w.journey({ stops: [{ place: key("kleindorf"), until: "here is Hof or t >= 3" }] }));
    expect(r2.nodes[1].wait).toBeCloseTo(2, 3);
  });

  it("in words on the place: until …", () => {
    const w = world();
    const r = workOutJourney(w.items, w.journey({ stops: [{ place: key("kleindorf"), until: "weariness < 0.5" }] }));
    expect(r.nodes[1].until?.words).toBe("weariness is under 0.5");
  });
});
