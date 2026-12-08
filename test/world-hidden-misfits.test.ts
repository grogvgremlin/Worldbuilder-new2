// Items a strict tree doesn't take, left holding things in it, stay in sight, flagged (owner, 8 Dec: a
// copied branch moved in and given up on; "the items in the original tree show an error but they're
// never visible … in the tree where it says there's an error").
import { describe, expect, it } from "vitest";
import type { Item, LinkKind, Thing } from "../src/items/items";
import { newThingKind, newWorld } from "../src/world/world";
import { firstTree, topPlaces, descendantsOf } from "../src/world/places";
import { flagsIn } from "../src/world/kinds";

const W = "mine";
function world() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const province = newThingKind(items, W, "Provincial Area");
  items = [...items, province];
  const title = newThingKind(items, W, "Feudal Title");
  const town = newThingKind(items, W, "Town");
  items = [...items, title, town];
  const thing = (k: string, kind: string): Thing => ({ key: `${W}.${k}`, kind: "thing", world: W, name: k, kinds: [kind], fields: [] });
  const admin: LinkKind = { key: `${W}.link-kind.admin`, kind: "link-kind", world: W, name: "Administrative Area", direction: "one-way", hierarchy: "one parent", scope: [province.key], inScope: [`${W}.seibbach`] };
  const link = (from: string, to: string): Item => ({ key: `${W}.link.${from}-${to}`, kind: "link", world: W, name: "", from: `${W}.${from}`, linkKind: admin.key, to: `${W}.${to}` });
  // Siebbach (a title) holds Durm (a town) in the admin tree: left from a branch copied in.
  items = [...items, thing("seibbach", province.key), thing("siebbach", title.key), thing("durm", town.key), admin, link("durm", "siebbach")];
  return { items, admin: admin.key, key: (k: string) => `${W}.${k}` };
}

describe("a strict tree with items it doesn't take", () => {
  it("an item holding things in the tree is drawn at the top, so what it holds and its flags can be reached", () => {
    const w = world();
    expect(flagsIn(w.items, W).some((f) => f.link?.from === w.key("durm"))).toBe(true);
    const tops = topPlaces(w.items, W, w.admin).map((t) => t.key);
    expect(tops).toContain(w.key("siebbach"));
    expect(descendantsOf(w.items, W, w.key("siebbach"), w.admin).map((t) => t.key)).toEqual([w.key("durm")]);
    expect(tops).toContain(w.key("seibbach"));
    void firstTree;
  });
});
