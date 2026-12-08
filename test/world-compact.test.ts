// The Diagram's Compact view (owner, 8 Dec: "returns things at the same level to the same level …
// clustering non-branching items into a number … wide").
import { describe, expect, it } from "vitest";
import { compactLayout, type Box } from "../src/world/diagram";

const box = (key: string, parent: string | null): Box => ({ key, thing: null, parent, x: 999, y: 999, holds: 0, hidden: 0 });
// root ─ a ─ a1, a2, a3, a4, a5 (leaves)
//      └ b ─ b1 ─ b11
const boxes = [box("root", null), box("a", "root"), box("b", "root"), ...["a1", "a2", "a3", "a4", "a5"].map((k) => box(k, "a")), box("b1", "b"), box("b11", "b1")];

describe("compact", () => {
  it("each level in one line, hand placing gone", () => {
    const out = new Map(compactLayout(boxes, "across", 3).map((b) => [b.key, b]));
    expect(out.get("a")!.x).toBe(out.get("b")!.x);
    expect(out.get("b1")!.x).toBe(out.get("a1")!.x);
    expect(out.get("b11")!.x).toBeGreaterThan(out.get("b1")!.x);
    expect([...out.values()].every((b) => b.x !== 999 && b.y !== 999)).toBe(true);
  });

  it("leaves packed 3 to a row; a parent centred on its rows", () => {
    const out = new Map(compactLayout(boxes, "across", 3).map((b) => [b.key, b]));
    const [a1, a2, a3, a4] = ["a1", "a2", "a3", "a4"].map((k) => out.get(k)!);
    expect(a1.y).toBe(a2.y);
    expect(a2.y).toBe(a3.y);
    expect(a4.y).toBeGreaterThan(a1.y);
    expect(a4.x).toBe(a1.x);
    expect(a2.x).toBeGreaterThan(a1.x);
    expect(out.get("a")!.y).toBe((a1.y + a4.y) / 2);
  });

  it("down: the same, turned", () => {
    const out = new Map(compactLayout(boxes, "down", 2).map((b) => [b.key, b]));
    expect(out.get("a")!.y).toBe(out.get("b")!.y);
    expect(out.get("a1")!.x).toBe(out.get("a2")!.x);
    expect(out.get("a2")!.y).toBeGreaterThan(out.get("a1")!.y);
    expect(out.get("a3")!.y).toBe(out.get("a1")!.y);
  });
});
