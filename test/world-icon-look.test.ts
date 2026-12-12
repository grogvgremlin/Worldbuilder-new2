// The one icon look (owner, 12 Dec): an item takes its template's mark unless it has its own,
// and an old journey dot (a symbol and a colour) still reads.
import { describe, expect, it } from "vitest";
import { Journey, type Item, type Thing, type ThingKind } from "../src/items/items";
import { iconOf, lookOf } from "../src/world/kinds";

const W = "w";
const place: ThingKind = { key: `${W}.kind.place`, kind: "thing-kind", world: W, name: "Place", fields: [], icon: "📍", look: { shape: "pin", colour: "#cc0000" } };
const city: ThingKind = { key: `${W}.kind.city`, kind: "thing-kind", world: W, name: "City", flavourOf: place.key, fields: [] };

describe("icon looks", () => {
  it("an item takes its template's (or the template's parent's) mark until it has its own", () => {
    const town = { key: `${W}.town`, kind: "thing", world: W, name: "Town", kinds: [city.key] } as unknown as Thing;
    const items: Item[] = [place, city, town];
    expect(iconOf(items, town)).toBe("📍");
    expect(lookOf(items, town)).toEqual({ shape: "pin", colour: "#cc0000" });
    const own = { ...town, look: { shape: "shield" as const } };
    expect(lookOf(items, own)).toEqual({ shape: "shield" });
  });

  it("a journey's dot from before (a symbol and a colour) still reads, and takes a shape now", () => {
    const j = { places: [], links: [], dot: { symbol: "B", colour: "#ff0000" } };
    expect(Journey.parse(j).dot).toEqual({ symbol: "B", colour: "#ff0000" });
    expect(Journey.parse({ ...j, dot: { shape: "diamond", border: "#000000", line: "thick" } }).dot?.shape).toBe("diamond");
  });
});
