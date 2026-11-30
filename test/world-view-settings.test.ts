// World: settings a view follows (owner, 29 Nov): new items made in a tree's or network's view take
// only the kinds it takes, unless its card allows any; and adding a network type never changes the
// colour another shows.
import { describe, expect, it } from "vitest";
import type { Item, LinkKind, ThingKind } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { kindsForNewItems } from "../src/world/kinds";
import { linkKindStyle, withColoursKept } from "../src/world/links";

const W = "mine";
function world() {
  const items: Item[] = newWorld([], "Mine", "starter");
  const place = thingKindsIn(items, W)[0].key;
  const person: ThingKind = { key: `${W}.kind.person`, kind: "thing-kind", world: W, name: "Person", fields: [] };
  const roads: LinkKind = { key: `${W}.link-kind.roads`, kind: "link-kind", world: W, name: "roads", direction: "both-ways", hierarchy: "none", scope: [place] };
  return { items: [...items, person, roads], place, person: person.key, roads: roads.key };
}

describe("new items made in a view", () => {
  it("take only the kinds the view takes, by default", () => {
    const { items, place, roads } = world();
    expect(kindsForNewItems(items, W, [roads], ["from", "to"])).toEqual([place]);
  });

  it("take any kind when the view's card allows any", () => {
    const { items, roads } = world();
    const any = items.map((i) => (i.key === roads ? { ...(i as LinkKind), newItems: "any" as const } : i));
    expect(kindsForNewItems(any, W, [roads], ["from", "to"])).toBeUndefined();
  });

  it("a view that takes everything offers every kind", () => {
    const { items, place, person } = world();
    const open: LinkKind = { key: `${W}.link-kind.open`, kind: "link-kind", world: W, name: "open", direction: "both-ways", hierarchy: "none" };
    expect(kindsForNewItems([...items, open], W, [open.key], ["from", "to"])?.sort()).toEqual([place, person].sort());
  });
});

describe("a new network type's colour", () => {
  it("leaves the colours the others show as they were, and takes one none of them uses", () => {
    const { items, roads } = world();
    const before = linkKindStyle(items, W, linkKindsIn(items, W).find((k) => k.key === roads)!).colour;
    const added: LinkKind = { key: `${W}.link-kind.alliances`, kind: "link-kind", world: W, name: "alliances", direction: "both-ways", hierarchy: "none" };
    const after = withColoursKept(items, W, added);
    const kinds = linkKindsIn(after, W);
    expect(linkKindStyle(after, W, kinds.find((k) => k.key === roads)!).colour).toBe(before);
    expect(kinds.find((k) => k.key === added.key)!.colour).not.toBe(before);
  });
});
