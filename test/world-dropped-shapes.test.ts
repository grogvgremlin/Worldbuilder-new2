// Fields and shapes the World no longer has (owner, 12 Dec: "drop them"; "only the world builder
// portion"): a save still holding one doesn't load. The owner rebuilds their sample worlds rather than
// converting them (rebuild/world-state-of-play.md §3.1, §3.5).

import { describe, expect, it } from "vitest";
import { Item as ItemSchema } from "../src/items/items";

const W = "mine";
const kind = { key: `${W}.kind.person`, kind: "thing-kind", world: W, name: "Person", fields: [] };
const bob = { key: `${W}.thing.bob`, kind: "thing", world: W, name: "Bob", kinds: [kind.key], fields: [] };

describe("dropped from the World", () => {
  it("can move and transport type: gone from items and templates (the pick pop-up by template does the job)", () => {
    expect(ItemSchema.safeParse(kind).success).toBe(true);
    expect(ItemSchema.safeParse(bob).success).toBe(true);
    expect(ItemSchema.safeParse({ ...kind, canMove: true }).success).toBe(false);
    expect(ItemSchema.safeParse({ ...kind, transportType: "Cart" }).success).toBe(false);
    expect(ItemSchema.safeParse({ ...bob, canMove: false }).success).toBe(false);
    expect(ItemSchema.safeParse({ ...bob, transportType: "Barge" }).success).toBe(false);
  });

  it("a model package from before its top box (has, setup), a model's unit, a stretch split as true or false", () => {
    const pkg = { key: `${W}.model.walk`, kind: "model", world: W, name: "Walk", measure: "package", rate: "", inputs: [] };
    expect(ItemSchema.safeParse({ ...pkg, box: { models: [`${W}.model.speed`] } }).success).toBe(true);
    expect(ItemSchema.safeParse({ ...pkg, has: [`${W}.model.speed`] }).success).toBe(false);
    expect(ItemSchema.safeParse({ ...pkg, setup: { id: "m1", model: `${W}.model.speed` } }).success).toBe(false);
    const speed = { key: `${W}.model.speed`, kind: "model", world: W, name: "Speed", measure: "length", rate: "speed", inputs: [] };
    expect(ItemSchema.safeParse(speed).success).toBe(true);
    expect(ItemSchema.safeParse({ ...speed, unit: "day" }).success).toBe(false);
    const event = (split: unknown) => ({ key: `${W}.event.trip`, kind: "event", world: W, name: "Trip", journey: { places: [], links: [], stretches: [{ link: `${W}.link.1`, split }] } });
    expect(ItemSchema.safeParse(event("yes")).success).toBe(true);
    expect(ItemSchema.safeParse(event("no")).success).toBe(true);
    expect(ItemSchema.safeParse(event(true)).success).toBe(false);
    expect(ItemSchema.safeParse(event(false)).success).toBe(false);
  });

  it("an input's reads as plain text, from before reads took several (10 Dec): a list only", () => {
    const model = (reads: unknown) => ({ key: `${W}.model.speed`, kind: "model", world: W, name: "Speed", measure: "length", rate: "pace", inputs: [{ name: "pace", reads }] });
    expect(ItemSchema.safeParse(model(["speed", "walking pace"])).success).toBe(true);
    expect(ItemSchema.safeParse(model("speed")).success).toBe(false);
  });
});
