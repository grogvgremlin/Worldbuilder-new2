// Any list in tree order with depths, and several templates' lines each once (src/world/kinds.ts;
// clean-up, 20 Dec: item templates and link kinds each walked their own tree).
import { describe, expect, it } from "vitest";
import type { Item, ThingKind } from "../src/items/items";
import { flavourTree, kindLines } from "../src/world/kinds";

const W = "mine";
const kind = (name: string, flavourOf?: string): ThingKind => ({ key: `${W}.kind.${name}`, kind: "thing-kind", world: W, name, fields: [], ...(flavourOf ? { flavourOf: `${W}.kind.${flavourOf}` } : {}) });

describe("flavourTree", () => {
  it("each followed by those under it, with depth; one under something missing at the top; a loop not reached", () => {
    const list = [{ key: "a" }, { key: "b", up: "a" }, { key: "c", up: "b" }, { key: "d", up: "gone" }, { key: "x", up: "y" }, { key: "y", up: "x" }, { key: "e", up: "a" }];
    const got = flavourTree(list, (k) => k.up);
    expect(got.map((g) => `${g.kind.key}${g.depth}`)).toEqual(["a0", "b1", "c2", "e1", "d0"]);
  });

  it("each level in the order given", () => {
    const list = [{ key: "b" }, { key: "a" }, { key: "z", up: "a" }, { key: "y", up: "a" }];
    const got = flavourTree(list, (k) => k.up, (level) => [...level].sort((p, q) => p.key.localeCompare(q.key)));
    expect(got.map((g) => g.kind.key)).toEqual(["a", "y", "z", "b"]);
  });
});

describe("kindLines", () => {
  it("each template's line, nearest first, each template once", () => {
    const items: Item[] = [kind("person"), kind("dwarf", "person"), kind("noble", "person"), kind("thane", "noble")];
    expect(kindLines(items, W, [`${W}.kind.dwarf`, `${W}.kind.thane`]).map((k) => k.name)).toEqual(["dwarf", "person", "thane", "noble"]);
  });
});
