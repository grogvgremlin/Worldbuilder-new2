// What something is, in formulas (owner, 20 Dec: "Name who then is, with here"; build log "20 Dec: waits
// until, blocks, and conditions on what something is", point 3): `traveller is Dwarf`, `transport is Cart`,
// `here is Town`, and `mod`. The map: Averheim → Kleindorf 10 → Hof 5 → Streissen 25 (40 in all).
// src/world/formula.ts, src/world/what-it-is.ts.
import { describe, expect, it } from "vitest";
import type { Item, Journey, Model, Thing, ThingKind } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn } from "../src/world/models";
import { formulaWords, hasConditions, isKey, namesIn, readFormula, workOut } from "../src/world/formula";
import { thingIs } from "../src/world/what-it-is";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;
const kindKey = (name: string) => `${W}.thing-kind.${name}`;

const value = (text: string, values: Record<string, number> = {}) => {
  const read = readFormula(text);
  if (!read.formula) throw new Error(read.problem);
  return workOut(read.formula, values);
};

function world() {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const kind = (name: string, flavourOf?: string): ThingKind => ({ key: kindKey(name), kind: "thing-kind", world: W, name, fields: [], ...(flavourOf ? { flavourOf } : {}) });
  const thing = (name: string, kinds = [place], extra: Partial<Thing> = {}): Thing => ({ key: key(name), kind: "thing", world: W, name, kinds, fields: [], ...extra });
  let items: Item[] = [
    ...start,
    kind("person"), { ...kind("dwarf", kindKey("person")), name: "Dwarf" }, { ...kind("mountain", kindKey("dwarf")), name: "Mountain dwarf" },
    { ...kind("person"), name: "Person" }, { ...kind("cart"), name: "Cart" }, { ...kind("town", place), name: "Town" },
    thing("averheim", [kindKey("town")]), thing("kleindorf"), thing("hof", [kindKey("town")]), thing("streissen"),
    thing("bob", [kindKey("mountain")], { tags: ["mounted"] }), thing("bessie", [kindKey("cart")]),
  ].filter((i, n, all) => all.findIndex((x) => x.key === i.key) === n);
  // Person was written twice above (once unnamed): keep the named one.
  items = items.map((i) => (i.key === kindKey("person") ? { ...i, name: "Person" } : i));
  const road = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const stops = ["averheim", "kleindorf", "hof", "streissen"];
  const links: string[] = [];
  [10, 5, 25].forEach((length, i) => {
    const made = join(items, W, key(stops[i]), road, key(stops[i + 1]));
    items = setLinkValue(made.items, made.link!, "length", String(length));
    links.push(made.link!);
  });
  items = addReadyMadeModels(items, W);
  const travel = (rate: string): Model => ({ key: `${W}.model.test`, kind: "model", world: W, name: "Test pace", measure: "length", rate, inputs: [] });
  const journey = (model: Model, extra: Partial<Journey> = {}): Journey => ({ places: stops.map(key), links, what: key("bob"), model: model.key, ...extra });
  return { items, travel, journey, links, road };
}

describe("who is what, in a formula", () => {
  it("reads traveller, transport and here, with is and is not, and names in quotes", () => {
    const f = readFormula('traveller is Dwarf and transport is not Cart or here is "Free city"').formula!;
    expect(f).toBeTruthy();
    expect(value("traveller is Dwarf", { [isKey("traveller", "Dwarf")]: 1 })).toBe(1);
    expect(value("traveller is not Dwarf", { [isKey("traveller", "dwarf")]: 1 })).toBe(0);
    expect(value('here is "Free city"', { [isKey("here", "free city")]: 1 })).toBe(1);
    expect(value("if(transport is Cart, 5, 10)", { [isKey("transport", "Cart")]: 0 })).toBe(10);
    // Not answered: unknown, as a missing name is.
    expect(value("traveller is Dwarf")).toBeNaN();
  });

  it("isn't a name read (no input asked for), but is a condition", () => {
    expect(namesIn(readFormula("if(traveller is Dwarf, speed, 0)").formula!)).toEqual(["speed"]);
    expect(hasConditions("speed * (transport is Cart)")).toBe(true);
  });

  it("here and traveller are still plain names where no is follows", () => {
    expect(value("here + 1", { here: 2 })).toBe(3);
  });

  it("says what's wrong", () => {
    expect(readFormula("traveller is").problem).toMatch(/after "traveller is", what it might be/);
    expect(readFormula("here is adjacent to").problem).toMatch(/a name with spaces goes in quotes: here is "adjacent to"/);
    expect(readFormula('"Dwarf"').problem).toMatch(/words in quotes go after is/);
  });

  it("in words: a kind with a or an, an item's own name without, the answer when known", () => {
    expect(formulaWords("if(traveller is Dwarf, speed, speed * 0.5)")).toBe("speed if the traveller is a Dwarf, else speed × 0.5");
    expect(formulaWords("transport is not Elk")).toBe("the transport isn't an Elk");
    expect(formulaWords("traveller is Dwarf and not transport is Cart")).toBe("the traveller is a Dwarf and the transport isn't a Cart");
    expect(formulaWords("traveller is Bob", {}, { proper: (n) => n === "Bob" })).toBe("the traveller is Bob");
    expect(formulaWords("here is Town", { [isKey("here", "Town")]: 1 })).toBe("here is a Town (yes)");
  });

  it("mod: the remainder, for a time of day", () => {
    expect(value("mod(t, 1)", { t: 2.25 })).toBeCloseTo(0.25);
    expect(value("mod(t, 1) >= 0.25", { t: 3.1 })).toBe(0);
    expect(value("mod(-1, 3)")).toBe(2);
  });
});

describe("what something is", () => {
  it("an item is its name, its templates and those above them, any case, and its tags", () => {
    const { items } = world();
    expect(["Bob", "bob", "Mountain dwarf", "mountain  DWARF", "Dwarf", "Person", "mounted"].map((n) => thingIs(items, key("bob"), n))).toEqual([true, true, true, true, true, true, true]);
    expect(thingIs(items, key("bob"), "Cart")).toBe(false);
  });

  it("the traveller: a dwarf goes at full speed, anyone else at half", () => {
    const w = world();
    const m = w.travel("if(traveller is Dwarf, 10, 5)");
    const items = [...w.items, m];
    expect(workOutJourney(items, w.journey(m)).end).toBeCloseTo(4);
    expect(workOutJourney(items, w.journey(m, { what: key("bessie") })).end).toBeCloseTo(8);
    expect(workOutJourney(items, w.journey(m)).legs[0].rateText).toBe("10 if the traveller is a Dwarf (yes), else 5");
  });

  it("the transport, this leg's: the trip's, or a stretch's own", () => {
    const w = world();
    const m = w.travel("if(transport is Cart, 5, 10)");
    const items = [...w.items, m];
    expect(workOutJourney(items, w.journey(m)).end).toBeCloseTo(4);
    expect(workOutJourney(items, w.journey(m, { transport: key("bessie") })).end).toBeCloseTo(8);
    // Only the last stretch (25) by cart: 15 at 10, 25 at 5.
    const result = workOutJourney(items, w.journey(m, { stretches: [{ link: w.links[2], transport: key("bessie") }] }));
    expect(result.end).toBeCloseTo(1.5 + 5);
  });

  it("here: the place, for a wait; the connector (its network type) on the move", () => {
    const w = world();
    const travel = w.travel('if(here is "adjacent to", 10, 1)');
    const wait: Model = { key: `${W}.model.town-wait`, kind: "model", world: W, name: "Town wait", measure: "wait", rate: "if(here is Town, 1, 0)", inputs: [] };
    const items = [...w.items, travel, wait];
    const result = workOutJourney(items, w.journey(travel, { waitModel: wait.key }));
    // Hof is a town (a wait of 1); Kleindorf isn't; Averheim is where it sets off (no wait model there).
    expect(result.nodes.map((n) => n.wait)).toEqual([0, 0, 1]);
    expect(result.end).toBeCloseTo(4 + 1);
  });

  it("in a running total's formula too", () => {
    const w = world();
    const m = w.travel("10 + weariness * 0"); // reads weariness, so it's carried
    const tiring: Model = { key: `${W}.model.tiring`, kind: "model", world: W, name: "Dwarf tiring", measure: "carried", carries: "weariness", rate: "if(traveller is Dwarf, 1, 3)", inputs: [] };
    const items = [...w.items, m, tiring];
    const result = workOutJourney(items, w.journey(m, { models: [m.key, tiring.key] }));
    expect(result.carried.end?.[tiring.key]).toBeCloseTo(4);
  });
});
