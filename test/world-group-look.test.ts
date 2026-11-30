// World: a group's frame on the Diagram (owner, 30 Nov): what a member brings from a tree drawn as
// that tree (labelled), a member brought from two trees as two roots joined by a dotted line, or every
// member once; groups in the group joined to their members by dotted lines.
import { describe, expect, it } from "vitest";
import type { Item, LinkKind, Thing } from "../src/items/items";
import { linkKindsIn, newWorld, thingKindsIn } from "../src/world/world";
import { addToGroup } from "../src/world/groups";
import { firstTree, setParent } from "../src/world/places";
import { groupLayout } from "../src/world/diagram";
import { memberOfBox } from "../src/world/network";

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
    const { boxes, lines, notes } = groupLayout(w.items, W, [w.valley], "across");
    const stirlands = boxes.filter((b) => memberOfBox(b.key) === w.stirland);
    expect(stirlands.length).toBe(2);
    expect(notes.map((n) => n.text)).toEqual(['tree "in"', 'tree "terrain"']);
    expect(lines).toEqual([{ from: stirlands[0].key, to: stirlands[1].key, why: "repeat" }]);
    expect(boxes.filter((b) => b.parent).map((b) => b.thing?.name).sort()).toEqual(["Great Forest", "Wurtbad"]);
  });

  it("as items: every member once, no lines", () => {
    const w = world();
    const items = w.items.map((i) => (i.key === w.valley ? { ...(i as Thing), groupLook: { broughtTrees: "as items" as const } } : i));
    const { boxes, lines } = groupLayout(items, W, [w.valley], "across");
    expect(boxes.map((b) => b.thing?.name).sort()).toEqual(["Great Forest", "Stirland", "Wurtbad"]);
    expect(lines).toEqual([]);
  });

  it("the Diagram can draw it otherwise than its own setting", () => {
    const w = world();
    const { boxes } = groupLayout(w.items, W, [w.valley], "down", () => ({ trees: false, repeatLines: true, nestedLines: true }));
    expect(boxes.length).toBe(3);
  });
});
