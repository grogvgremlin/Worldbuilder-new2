// Generic items (owner, 12 Dec: "item templates need the option to become generic stubs - for example for
// journeys, building a horse for every journey doesn't really work"; "Yup, let's try that").
// src/world/generic-items.ts. The map: Averheim → Kleindorf, 12 long.
import { describe, expect, it } from "vitest";
import type { Item, Journey, Thing, ThingKind } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join, setLinkValue } from "../src/world/links";
import { workOutJourney } from "../src/world/journeys";
import { addReadyMadeModels, modelsIn } from "../src/world/models";
import { setTemplateValue } from "../src/world/template-values";
import { genericTemplates, holderOf, isGeneric } from "../src/world/generic-items";

const W = "mine";
const key = (name: string) => `${W}.thing.${name}`;

function world() {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  const thing = (name: string): Thing => ({ key: key(name), kind: "thing", world: W, name, kinds: [place], fields: [] });
  const horse: ThingKind = { key: `${W}.thing-kind.horse`, kind: "thing-kind", world: W, name: "Horse", fields: [{ name: "speed" }], generic: true };
  const warhorse: ThingKind = { key: `${W}.thing-kind.warhorse`, kind: "thing-kind", world: W, name: "Warhorse", flavourOf: horse.key, fields: [] };
  let items: Item[] = [...start, thing("averheim"), thing("kleindorf"), horse, warhorse];
  items = setTemplateValue(items, horse.key, horse.key, "speed", "6");
  items = setTemplateValue(items, warhorse.key, horse.key, "speed", "4");
  const road = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const made = join(items, W, key("averheim"), road, key("kleindorf"));
  items = addReadyMadeModels(setLinkValue(made.items, made.link!, "length", "12"), W);
  const speed = modelsIn(items, W).find((m) => m.name === "Speed")!.key;
  const journey = (extra: Partial<Journey>): Journey => ({ places: [key("averheim"), key("kleindorf")], links: [made.link!], model: speed, ...extra });
  return { items, horse, warhorse, journey };
}

describe("generic items", () => {
  it("a generic template and its flavours are generic; a flavour can say otherwise", () => {
    const { items, horse, warhorse } = world();
    expect([isGeneric(items, horse), isGeneric(items, warhorse)]).toEqual([true, true]);
    expect(genericTemplates(items, W).map((k) => k.name)).toEqual(["Horse", "Warhorse"]);
    const own = items.map((i) => (i.key === warhorse.key ? { ...warhorse, generic: false } : i));
    expect(genericTemplates(own, W).map((k) => k.name)).toEqual(["Horse"]);
  });

  it("as transport, a horse is read through its template's values: 12 at 6 takes 2; a warhorse at 4, 3", () => {
    const { items, horse, warhorse, journey } = world();
    expect(workOutJourney(items, journey({ transport: horse.key })).end).toBeCloseTo(2, 3);
    expect(workOutJourney(items, journey({ transport: warhorse.key })).end).toBeCloseTo(3, 3);
    // Any number of journeys at once: nothing about it is placed or stored.
    expect(holderOf(items, horse.key)).toMatchObject({ name: "Horse", kinds: [horse.key], fields: [] });
    expect(items.some((i) => i.kind === "thing" && i.name === "Horse")).toBe(false);
  });

  it("a template that isn't generic isn't read as an item", () => {
    const { items, horse } = world();
    const plain = items.map((i) => (i.key === horse.key ? { ...horse, generic: undefined } : i));
    expect(holderOf(plain, horse.key)).toBeUndefined();
  });
});
