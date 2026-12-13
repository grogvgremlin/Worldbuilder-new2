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
});
