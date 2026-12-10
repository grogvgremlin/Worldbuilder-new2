// Template groups and tucked templates (owner, 11 Dec), and the Diagram list's Everything else.
// src/world/kind-groups.ts, src/world/views.ts (elsewhereOf).
import { describe, expect, it } from "vitest";
import type { Item, Sandbox, Thing, ThingKind } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { join } from "../src/world/links";
import { addKindGroup, addToKindGroup, flavoursInOrder, groupsOfKind, kindGroupsOf, moveToKindGroup, removeFromKindGroup, removeKindGroup, renameKindGroup, setTucked } from "../src/world/kind-groups";
import { elsewhereOf } from "../src/world/views";

const W = "mine";

// Settlement > Town > Market town; Landscape.
function world() {
  const k = (name: string, flavourOf?: string): ThingKind => ({ key: `${W}.kind.${name}`, kind: "thing-kind", world: W, name, fields: [], ...(flavourOf ? { flavourOf: `${W}.kind.${flavourOf}` } : {}) });
  const items: Item[] = [...newWorld([], "Mine", "blank"), k("settlement"), k("town", "settlement"), k("market", "town"), k("landscape")];
  return items;
}
const key = (name: string) => `${W}.kind.${name}`;

describe("template groups", () => {
  it("are made, named once, renamed and removed; stored on the world", () => {
    let items = world();
    const made = addKindGroup(items, W, "Places");
    items = made.items;
    expect(addKindGroup(items, W, "places").problem).toMatch(/already/);
    expect(addKindGroup(items, W, " ").problem).toMatch(/name/);
    items = renameKindGroup(items, W, made.key!, "Settlements");
    expect(kindGroupsOf(items, W)).toEqual([{ key: made.key, name: "Settlements", kinds: [] }]);
    items = removeKindGroup(items, W, made.key!);
    expect((items.find((i) => i.key === W) as Sandbox).kindGroups).toBeUndefined();
  });

  it("a template can be in several; moved between them; taken out", () => {
    let items = world();
    const a = addKindGroup(items, W, "Places");
    const b = addKindGroup(a.items, W, "Trade");
    items = addToKindGroup(b.items, W, a.key!, [key("town"), key("town")]);
    items = addToKindGroup(items, W, b.key!, [key("town")]);
    expect(groupsOfKind(items, W, key("town")).map((g) => g.name)).toEqual(["Places", "Trade"]);
    items = moveToKindGroup(items, W, a.key!, b.key!, key("landscape"));
    items = moveToKindGroup(items, W, b.key!, a.key!, key("town"));
    expect(kindGroupsOf(items, W).map((g) => g.kinds)).toEqual([[key("town")], [key("landscape")]]);
    items = removeFromKindGroup(items, W, a.key!, key("town"));
    expect(groupsOfKind(items, W, key("town"))).toEqual([]);
  });

  it("a parent's flavours, all the way down, are what it asks to bring", () => {
    expect(flavoursInOrder(world(), W, key("settlement")).map((k) => k.name)).toEqual(["town", "market"]);
  });

  it("a removed template drops out of its groups", () => {
    const a = addKindGroup(world(), W, "Places");
    const items = addToKindGroup(a.items, W, a.key!, [key("town")]).filter((i) => i.key !== key("town"));
    expect(kindGroupsOf(items, W)[0].kinds).toEqual([]);
  });

  it("a template can be tucked away and brought back", () => {
    let items = setTucked(world(), key("settlement"), true);
    expect(thingKindsIn(items, W).find((k) => k.key === key("settlement"))!.tucked).toBe(true);
    items = setTucked(items, key("settlement"), false);
    expect("tucked" in thingKindsIn(items, W).find((k) => k.key === key("settlement"))!).toBe(false);
  });
});

describe("the Diagram list's Everything else", () => {
  it("lists what's in none of the list's sections, saying where it is", () => {
    let items = newWorld([], "Mine", "starter");
    const w = items.find((i) => i.kind === "sandbox")!.key;
    const place = thingKindsIn(items, w)[0].key;
    const thing = (name: string): Thing => ({ key: `${w}.thing.${name}`, kind: "thing", world: w, name, kinds: [place], fields: [] });
    items = [...items, thing("a"), thing("b"), thing("c")];
    const road = linkKindsIn(items, w).find((k) => k.name === "adjacent to")!.key;
    items = join(items, w, `${w}.thing.a`, road, `${w}.thing.b`).items;
    const shown = new Set([`${w}.thing.c`]);
    expect(elsewhereOf(items, w, shown).map((e) => [e.thing.name, e.where])).toEqual([["a", "network adjacent to"], ["b", "network adjacent to"]]);
  });
});
