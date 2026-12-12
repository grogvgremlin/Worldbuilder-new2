// A world's settings (owner, 12 Dec): "Cap/floor are just examples of variables that I'd want to be base
// available on a blank world"; "yes, everything gets" (existing worlds too); "Anything that could go to world
// building to core settings should move into there (eg the default 1/256)". src/world/world-settings.ts.
import { describe, expect, it } from "vitest";
import type { Item, Journey, Model, Thing } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { modelsIn, workOutJourney } from "../src/world/journeys";
import { setWorldSettings, STARTING_VARIABLES, worldSettings, withWorldVariables } from "../src/world/world-settings";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;

// Averheim → Kleindorf, 10 long; a model "Capped" whose speed is min(cap, base_speed).
function world() {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const thing = (name: string): Thing => ({ key: key(name), kind: "thing", world: W, name, kinds: [place], fields: [] });
  let items: Item[] = [...start, thing("averheim"), thing("kleindorf")];
  const road = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const made = join(items, W, key("averheim"), road, key("kleindorf"));
  items = setLinkValue(made.items, made.link!, "length", "10");
  const capped: Model = { key: `${W}.model.capped`, kind: "model", world: W, name: "Capped", measure: "length", rate: "min(cap, base_speed)", inputs: [{ name: "base_speed", default: "20" }] };
  items = [...items, capped];
  const journey = (extra: Partial<Journey> = {}): Journey => ({ places: [key("averheim"), key("kleindorf")], links: [made.link!], setupFrom: capped.key, ...extra });
  return { items, journey };
}

describe("a world's settings", () => {
  it("every world has the starting set, new or from before, until it changes them", () => {
    const { items } = world();
    expect(worldSettings(items, W).variables.map((v) => v.name)).toEqual(STARTING_VARIABLES.map((v) => v.name));
    expect(worldSettings(items, W).slice).toBe("1/256");
    const changed = setWorldSettings(items, W, { variables: [{ name: "cap", value: "4" }] });
    expect(worldSettings(changed, W).variables).toEqual([{ name: "cap", value: "4" }]);
  });

  it("a formula reads a world variable without an input; an event can set its own value for it", () => {
    const { items, journey } = world();
    expect(workOutJourney(items, journey()).end).toBeCloseTo(10 / 20, 6); // cap 100: base speed 20
    const capped = setWorldSettings(items, W, { variables: [{ name: "cap", value: "5" }] });
    const r = workOutJourney(capped, journey());
    expect(r.end).toBeCloseTo(2, 6);
    expect(r.legs[0].inputs.find((i) => i.input === "cap")?.from).toBe("world");
    expect(r.flags.filter((f) => /cap/.test(f.why))).toEqual([]);
    expect(workOutJourney(capped, journey({ values: [{ input: "cap", value: "10" }] })).end).toBeCloseTo(1, 6);
  });

  it("only models that read a variable get it, and never stored", () => {
    const { items } = world();
    const read = withWorldVariables(items, W);
    expect(modelsIn(read, W)[0].inputs.map((i) => i.name)).toEqual(["base_speed", "cap"]);
    expect(modelsIn(items, W)[0].inputs.map((i) => i.name)).toEqual(["base_speed"]);
  });

  it("the default slice and how long before giving up come from the settings", () => {
    const { items, journey } = world();
    expect(workOutJourney(items, journey()).legs[0].slicing).toMatchObject({ size: 1 / 256, from: "world" });
    const coarse = setWorldSettings(items, W, { slice: "1/4" });
    expect(workOutJourney(coarse, journey()).legs[0].slicing).toMatchObject({ size: 0.25, from: "world" });
    expect(workOutJourney(coarse, journey({ slice: "1/8" })).legs[0].slicing).toMatchObject({ size: 0.125, from: "event" });
    const stuck = setWorldSettings(items, W, { variables: [{ name: "cap", value: "0" }], giveUp: "50" });
    const r = workOutJourney(stuck, journey());
    expect(r.end).toBeUndefined();
    expect(r.legs[0].track!.at(-1)!.t).toBeLessThanOrEqual(50.01);
  });
});
