// What can move and what is a transport (owner, 10 Dec): src/world/movers.ts.

import { describe, expect, it } from "vitest";
import type { Item, Thing, ThingKind } from "../src/items/items";
import { newWorld } from "../src/world/world";
import { canMove, moverChoices, transportChoices, transportTypeOf, transportTypesIn } from "../src/world/movers";

const W = "mine";

// Person can move, Soldier a flavour of it; Cart is a transport. Bob a Person, Hans a Soldier who
// can't (he's on guard), Bessie a Cart, Nuln a plain place.
function world() {
  const person: ThingKind = { key: `${W}.kind.person`, kind: "thing-kind", world: W, name: "Person", fields: [], canMove: true };
  const soldier: ThingKind = { key: `${W}.kind.soldier`, kind: "thing-kind", world: W, name: "Soldier", flavourOf: person.key, fields: [] };
  const cart: ThingKind = { key: `${W}.kind.cart`, kind: "thing-kind", world: W, name: "Cart", fields: [], transportType: "Cart" };
  const place: ThingKind = { key: `${W}.kind.place`, kind: "thing-kind", world: W, name: "Place", fields: [] };
  const thing = (name: string, kind: string, extra: Partial<Thing> = {}): Thing => ({ key: `${W}.thing.${name.toLowerCase()}`, kind: "thing", world: W, name, kinds: [kind], fields: [], ...extra });
  const items: Item[] = [...newWorld([], "Mine", "starter"), person, soldier, cart, place,
    thing("Bob", person.key), thing("Hans", soldier.key, { canMove: false }), thing("Gus", soldier.key), thing("Bessie", cart.key), thing("Nuln", place.key), thing("Barge", place.key, { transportType: "Barge" })];
  return items;
}
const named = (items: Item[], name: string) => items.find((i) => i.kind === "thing" && i.name === name) as Thing;

describe("can move", () => {
  it("comes from the item, else its templates, nearest first", () => {
    const items = world();
    expect(canMove(items, named(items, "Bob"))).toBe(true);
    expect(canMove(items, named(items, "Gus"))).toBe(true); // Soldier says nothing: Person's
    expect(canMove(items, named(items, "Hans"))).toBe(false); // his own No wins
    expect(canMove(items, named(items, "Nuln"))).toBe(false);
  });

  it("lists those that can move first, then every other item", () => {
    const choices = moverChoices(world(), W);
    expect(choices.filter((c) => c.group === "Can move").map((c) => c.name)).toEqual(["Bob", "Gus"]);
    expect(choices.filter((c) => c.group === "Other items").map((c) => c.name)).toEqual(["Barge", "Bessie", "Hans", "Nuln"]);
  });
});

describe("transport type", () => {
  it("comes from the item, else its templates; listed first with the type", () => {
    const items = world();
    expect(transportTypeOf(items, named(items, "Bessie"))).toBe("Cart");
    expect(transportTypeOf(items, named(items, "Barge"))).toBe("Barge");
    expect(transportTypeOf(items, named(items, "Bob"))).toBe("");
    const choices = transportChoices(items, W);
    expect(choices.filter((c) => c.group === "Transport").map((c) => c.name)).toEqual(["Barge (Barge)", "Bessie (Cart)"]);
    expect(transportTypesIn(items, W)).toEqual(["Barge", "Cart"]);
  });

  it("with none marked, every item is listed as before, without headings", () => {
    const items = world().filter((i) => i.kind !== "thing-kind" || i.name !== "Cart").map((i) => (i.kind === "thing" ? { ...i, transportType: undefined } : i));
    expect(transportChoices(items, W).every((c) => !c.group)).toBe(true);
  });
});
