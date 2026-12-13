// World: a model saved with an input's `reads` as one name (before 10 Dec) isn't read; it's flagged red,
// with any event using it, so the owner can remove them (owner, 13 Dec: "Give it a red one").
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import type { Item, Model, WorldEvent } from "../src/items/items";
import { olderModelOf, olderShape } from "../src/world/models";
import { workOutJourney } from "../src/world/journeys";

const W = "new-world";
const fixture = () => JSON.parse(readFileSync(new URL("./fixtures/events-world.json", import.meta.url), "utf8")) as Item[];

describe("a model in an older shape", () => {
  it("is flagged, with the events that use it, and working them out doesn't fail", () => {
    const items = fixture().map((i) => (i.kind === "model" && i.name === "Speed" ? ({ ...i, inputs: i.inputs.map((x) => ({ ...x, reads: "speed" })) } as unknown as Model) : i));
    const speed = items.find((i): i is Model => i.kind === "model" && i.name === "Speed")!;
    expect(olderShape(speed)).toMatch(/older shape .*reads one name/);
    const event = items.find((i): i is WorldEvent => i.kind === "event")!;
    expect(olderModelOf(items, W, event.journey)?.key).toBe(speed.key);
    expect(() => workOutJourney(items, event.journey!)).not.toThrow();
  });

  it("a model as it's saved now isn't flagged", () => {
    const items = fixture();
    for (const m of items.filter((i): i is Model => i.kind === "model")) expect(olderShape(m)).toBeUndefined();
    const event = items.find((i): i is WorldEvent => i.kind === "event")!;
    expect(olderModelOf(items, W, event.journey)).toBeUndefined();
  });
});
