// A flavour network type reads as its parent unless set (owner, 6 Dec: "flavour connector not taking the
// properties of the parent… it definitely the routing"): its direction and colour follow its parent's,
// from when it's made a flavour, and when the parent changes later.
import { describe, expect, it } from "vitest";
import type { Item, LinkKind } from "../src/items/items";
import { newLinkKind, newWorld } from "../src/world/world";
import { directionOf, linkKindAsRead, setLinkFlavourOf } from "../src/world/kinds";
import { linkKindStyle, withColoursKept } from "../src/world/links";

const W = "mine";
function routeAndRiver(): Item[] {
  let items: Item[] = newWorld([], "Mine", "blank");
  const route = newLinkKind(items, W, "Route", "none", { direction: "both ways" });
  items = withColoursKept(items, W, route);
  const river = newLinkKind(items, W, "River", "none", { flavourOf: route.key });
  return withColoursKept(items, W, river);
}
const kind = (items: Item[], name: string) => items.find((i): i is LinkKind => i.kind === "link-kind" && i.name === name)!;

describe("a flavour network type follows its parent", () => {
  it("made as a flavour, it runs as its parent does and stores no direction of its own", () => {
    const items = routeAndRiver();
    expect(kind(items, "River").direction).toBeUndefined();
    expect(directionOf(items, kind(items, "River").key)).toBe("both ways");
    expect(linkKindAsRead(items, kind(items, "River").key)?.direction).toBe("both ways");
  });

  it("draws in its parent's colour: none is pinned on it", () => {
    const items = routeAndRiver();
    expect(kind(items, "River").colour).toBeUndefined();
    expect(linkKindStyle(items, W, kind(items, "River")).colour).toBe(linkKindStyle(items, W, kind(items, "Route")).colour);
    expect(linkKindStyle(items, W, kind(items, "River")).arrow).toBe(false);
  });

  it("follows a later change to its parent", () => {
    const items = routeAndRiver().map((i) => (i.kind === "link-kind" && i.name === "Route" ? { ...i, direction: "one-way" as const, colour: "#000000" } : i));
    expect(directionOf(items, kind(items, "River").key)).toBe("one-way");
    expect(linkKindStyle(items, W, kind(items, "River")).colour).toBe("#000000");
  });

  it("made a flavour later, it drops its own direction and colour and takes its parent's", () => {
    let items: Item[] = newWorld([], "Mine", "blank");
    items = withColoursKept(items, W, newLinkKind(items, W, "Route", "none", { direction: "both ways" }));
    items = withColoursKept(items, W, newLinkKind(items, W, "River", "none"));
    expect(kind(items, "River").direction).toBe("one-way");
    items = setLinkFlavourOf(items, kind(items, "River").key, kind(items, "Route").key).items;
    expect(kind(items, "River").direction).toBeUndefined();
    expect(kind(items, "River").colour).toBeUndefined();
    expect(directionOf(items, kind(items, "River").key)).toBe("both ways");
  });

  it("set its own way, it keeps it; out of its parent, it keeps the way it ran", () => {
    let items = routeAndRiver().map((i) => (i.kind === "link-kind" && i.name === "River" ? { ...i, direction: "one-way" as const } : i));
    expect(directionOf(items, kind(items, "River").key)).toBe("one-way");
    items = items.map((i) => (i.kind === "link-kind" && i.name === "River" ? { ...i, direction: undefined } : i));
    items = setLinkFlavourOf(items, kind(items, "River").key, null).items;
    expect(kind(items, "River").direction).toBe("both ways");
  });
});
