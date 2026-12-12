// A world to a file and back, and a copy of a world (owner, 1 Dec).
import { describe, expect, it } from "vitest";
import YAML from "yaml";
import type { Item, Link, Thing } from "../src/items/items";
import { copyWorld, newWorld, thingsIn, worldItems } from "../src/world/world";
import { addWorld, readWorldFile, worldFile } from "../src/packages/world-file";
import { writeFullYaml } from "../src/packages/full-yaml";

const text = (d: { bytes: Uint8Array }) => new TextDecoder().decode(d.bytes);
const sample = () => newWorld([], "Averland borders", "sample");

describe("a world to a file and back", () => {
  it("reads back exactly what was written", () => {
    const items = sample();
    const file = worldFile(items, "averland-borders");
    expect(file.fileName).toBe("Averland borders.world.yaml");
    const read = readWorldFile(text(file));
    expect(read.problems).toEqual([]);
    expect(read.world).toBe("averland-borders");
    expect(read.items).toHaveLength(items.length);
    expect(new Set(read.items.map((i) => i.key))).toEqual(new Set(items.map((i) => i.key)));
  });

  it("is in readable sections", () => {
    const parsed = YAML.parse(text(worldFile(sample(), "averland-borders")));
    expect(Object.keys(parsed)).toEqual(["format", "world", "thingKinds", "linkKinds", "features", "things", "links", "models", "events", "eventTemplates", "fieldPackages"]);
  });

  it("carries features, presets and packages (owner, 5 Dec), and what's activated on items", async () => {
    const { newFeature } = await import("../src/world/world");
    const { activateFeature } = await import("../src/world/features");
    let items = sample();
    const walls = newFeature(items, "averland-borders", "Walls", "feature", { fields: [{ name: "height" }] });
    items = [...items, walls];
    const town = thingsIn(items, "averland-borders")[0].key;
    items = activateFeature(items, town, walls.key).items;
    const read = readWorldFile(text(worldFile(items, "averland-borders")));
    expect(read.problems).toEqual([]);
    expect(read.items.find((i) => i.key === walls.key)).toEqual(walls);
    expect((read.items.find((i) => i.key === town) as Thing).features).toEqual([walls.key]);
  });

  it("takes JSON, and a backup's items list holding one world", () => {
    const items = sample();
    const json = JSON.stringify(YAML.parse(text(worldFile(items, "averland-borders"))));
    expect(readWorldFile(json).items).toHaveLength(items.length);
    expect(readWorldFile(writeFullYaml(items)).world).toBe("averland-borders");
  });

  it("refuses a file with no world, or two", () => {
    expect(readWorldFile("things: []").problems).toContain("no world in it");
    const two = [...sample(), ...newWorld(sample(), "Other", "starter").filter((i) => !i.key.startsWith("averland-borders"))];
    expect(readWorldFile(writeFullYaml(two)).problems.at(-1)).toMatch(/more than one world/);
  });

  it("a world already here: added as a copy beside it, or replacing it", () => {
    const items = sample();
    const read = readWorldFile(text(worldFile(items, "averland-borders")));
    const copy = addWorld(items, read.items, read.world!, "copy");
    expect(copy.key).toBe("averland-borders-imported");
    expect(thingsIn(copy.items, copy.key)).toHaveLength(thingsIn(items, "averland-borders").length);
    const replaced = addWorld(items, read.items, read.world!, "replace");
    expect(replaced.items).toHaveLength(items.length);
  });
});

describe("a copy of a world", () => {
  it("has every item under the new key, every reference moved, and the original untouched", () => {
    const items = sample();
    const { items: after, key } = copyWorld(items, "averland-borders", "Averland, 2524");
    expect(key).toBe("averland-2524");
    const copied = worldItems(after, key);
    expect(copied).toHaveLength(worldItems(items, "averland-borders").length);
    expect(copied.every((i) => i.key === key || i.key.startsWith(`${key}.`))).toBe(true);
    const links = copied.filter((i): i is Link => i.kind === "link");
    expect(links.every((l) => [l.from, l.to, l.linkKind].every((k) => k.startsWith(`${key}.`)))).toBe(true);
    const things = copied.filter((i): i is Thing => i.kind === "thing");
    expect(things.every((t) => t.kinds.every((k) => k.startsWith(`${key}.`)))).toBe(true);
    expect(copied.find((i) => i.key === key)!.name).toBe("Averland, 2524");
    expect(worldItems(after, "averland-borders")).toEqual(worldItems(items, "averland-borders"));
  });
});
