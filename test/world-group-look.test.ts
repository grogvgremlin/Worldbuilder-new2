// World: a group's frame on the Diagram (owner, 30 Nov): what a member brings from a tree drawn as
// that tree (labelled), a member brought from two trees as two roots joined by a dotted line, or every
// member once; groups in the group joined to their members by dotted lines.
import { describe, expect, it } from "vitest";
import type { Item, LinkKind, Thing } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { addToGroup, membersOf } from "../src/world/groups";
import { firstTree, setParent } from "../src/world/places";
import { groupLayout, moveFrames, moveGroupBoxes } from "../src/world/diagram";
import { memberOfBox } from "../src/world/views";

const W = "mine";
function world() {
  let items: Item[] = newWorld([], "Mine", "starter");
  const place = thingKindsIn(items, W)[0].key;
  const thing = (key: string, name: string): Thing => ({ key: `${W}.${key}`, kind: "thing", world: W, name, kinds: [place], fields: [] });
  const [stirland, wurtbad, wood, valley] = [thing("stirland", "Stirland"), thing("wurtbad", "Wurtbad"), thing("wood", "Great Forest"), thing("valley", "Valley")];
  const terrain: LinkKind = { key: `${W}.link-kind.terrain`, kind: "link-kind", world: W, name: "terrain", direction: "one-way", hierarchy: "one parent" };
  items = [...items, stirland, wurtbad, wood, valley, terrain];
  const tree = firstTree(items, W)!;
  items = setParent(items, W, wurtbad.key, stirland.key, tree).items;
  items = setParent(items, W, wood.key, stirland.key, terrain.key).items;
  const group = linkKindsIn(items, W).find((k) => k.hierarchy === "several parents")!.key;
  items = addToGroup(items, W, stirland.key, group, valley.key, { brings: "contents", trees: [tree, terrain.key] }).items;
  return { items, tree, terrain: terrain.key, valley: valley.key, stirland: stirland.key };
}

describe("a group's frame", () => {
  it("as trees: a member brought from two trees is two labelled roots, joined by a dotted line", () => {
    const w = world();
    const { boxes, rings, notes, treeOf } = groupLayout(w.items, W, [w.valley], "across");
    const stirlands = boxes.filter((b) => memberOfBox(b.key) === w.stirland);
    expect(stirlands.length).toBe(2);
    expect(notes.map((n) => n.text)).toEqual(['tree "in"', 'tree "terrain"']);
    expect(rings).toEqual([{ boxes: stirlands.map((b) => b.key), why: "repeat", name: "Stirland" }]);
    expect(stirlands.map((b) => treeOf.get(b.key))).toEqual([w.tree, w.terrain]);
    expect(boxes.filter((b) => b.parent).map((b) => b.thing?.name).sort()).toEqual(["Great Forest", "Wurtbad"]);
  });

  it("as items: every member once, no lines", () => {
    const w = world();
    const kind = membersOf(w.items, W, w.valley)[0].linkKind.key; // set on the group kind (one template)
    const items = w.items.map((i) => (i.key === kind && i.kind === "link-kind" ? { ...i, groupLook: { broughtTrees: "as items" as const } } : i));
    const { boxes, rings } = groupLayout(items, W, [w.valley], "across");
    expect(boxes.map((b) => b.thing?.name).sort()).toEqual(["Great Forest", "Stirland", "Wurtbad"]);
    expect(rings).toEqual([]);
  });

  it("the Diagram can draw it otherwise than its own setting", () => {
    const w = world();
    const { boxes } = groupLayout(w.items, W, [w.valley], "down", () => ({ trees: false, repeatLines: true, nestedLines: true, borderLine: "dashed" as const }));
    expect(boxes.length).toBe(3);
  });

  it("rings stay in their frame: an item in two groups is not ringed across them", () => {
    const w = world();
    const group = linkKindsIn(w.items, W).find((k) => k.hierarchy === "several parents")!.key;
    const other: Thing = { key: `${W}.other`, kind: "thing", world: W, name: "Other", kinds: [], fields: [] };
    const items = addToGroup([...w.items, other], W, w.stirland, group, other.key).items;
    const { rings } = groupLayout(items, W, [w.valley, other.key], "across");
    expect(rings.every((r) => r.boxes.every((b) => b.startsWith(`${w.valley}::`)) || r.boxes.every((b) => b.startsWith(`${other.key}::`)))).toBe(true);
    expect(rings.length).toBe(1);
  });

  it("a box arranged by hand stays where it was put in its frame, and the frame grows round it", () => {
    const w = world();
    const before = groupLayout(w.items, W, [w.valley], "across");
    const box = before.boxes.find((b) => b.thing?.name === "Wurtbad")!;
    const items = moveGroupBoxes(w.items, W, before, [box.key], 400, 0, "across");
    const after = groupLayout(items, W, [w.valley], "across");
    expect(after.boxes.find((b) => b.key === box.key)!.x).toBe(box.x + 400);
    expect(after.frames[0].w).toBeGreaterThan(before.frames[0].w + 300);
    expect(groupLayout(items, W, [w.valley], "down").boxes.find((b) => b.key === box.key)!.x).not.toBe(box.x + 400); // each way round its own
  });
});

describe("a frame dragged by its name (owner, 1 Dec)", () => {
  it("is kept where it was dropped, its boxes with it", () => {
    const w = world();
    const before = groupLayout(w.items, W, [w.valley], "across");
    const items = moveFrames(w.items, W, before, [w.valley], 250, 120, "across");
    const after = groupLayout(items, W, [w.valley], "across");
    expect([after.frames[0].x, after.frames[0].y]).toEqual([before.frames[0].x + 250, before.frames[0].y + 120]);
    expect(after.boxes[0].x - before.boxes[0].x).toBe(250);
  });
});

describe("a group's look kept before 30 Nov moves to its group kind (one template per kind)", () => {
  it("the first group's setting goes to its kind; the group keeps none", async () => {
    const { upgradeItems } = await import("../src/items/race-dimensions");
    const w = world();
    const kind = membersOf(w.items, W, w.valley)[0].linkKind.key;
    const old = w.items.map((i) => (i.key === w.valley ? ({ ...i, groupLook: { broughtTrees: "as items" } } as unknown as Item) : i));
    const up = upgradeItems(old);
    expect((up.find((i) => i.key === kind) as LinkKind).groupLook).toEqual({ broughtTrees: "as items" });
    expect("groupLook" in (up.find((i) => i.key === w.valley) as Thing)).toBe(false);
  });
});

describe("a group in the group, ringed (owner, 1 Dec: lines from the parent, not a chain)", () => {
  it("lists the group's own box first", async () => {
    const { addToGroup: add, membersOf: members } = await import("../src/world/groups");
    const items = newWorld([], "Averland borders", "sample");
    const W2 = "averland-borders";
    const key = (n: string) => (items.find((i) => i.kind === "thing" && i.name === n) as Thing).key;
    const valley = key("Aver valley"), town = key("Zweibrücken");
    const kind = members(items, W2, valley)[0].linkKind.key;
    const without = items.filter((i) => !(i.kind === "link" && i.from === town && i.to === valley));
    const withMembers = add(without, W2, town, kind, valley, { brings: "members" }).items;
    const ring = groupLayout(withMembers, W2, [valley], "across").rings.find((r) => r.why === "nested")!;
    expect([ring.boxes[0], ring.hub]).toEqual([`${valley}::${town}`, `${valley}::${town}`]);
  });
});
