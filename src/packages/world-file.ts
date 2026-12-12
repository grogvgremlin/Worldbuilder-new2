// A world to a file and back (owner, 1 Dec: "drop the world out into a file … and take the same files
// to create a world"). One YAML file per world, in sections a person can read and edit offline: the
// world (with its Diagram placings), its kinds of item, its link kinds, its features (owner, 5 Dec),
// its items, its links, its models and events (owner, 9 Dec). Every item in its stored form, full field names. Reading takes this file, the same as JSON, or a full
// backup's `items:` list holding one world.
// Data structure: rebuild/data-structure.md §0 (stored records readable and shippable).

import YAML from "yaml";
import type { Item, Sandbox } from "../items/items";
import { checkItems } from "./full-yaml";
import { newWorldKey, rekeyWorld, removeWorld, worldItems } from "../world/world";
import type { Download } from "../library/upload";

export const WORLD_FORMAT = "worldbuilder world 1";

export function worldFile(items: Item[], world: string): Download {
  const all = worldItems(items, world);
  const sandbox = all.find((i): i is Sandbox => i.key === world && i.kind === "sandbox");
  const of = (kind: string) => all.filter((i) => i.kind === kind);
  const text = [
    `# A Worldbuilder world: ${sandbox?.name ?? world}. Edit freely; World → Import a world reads it back.`,
    YAML.stringify({ format: WORLD_FORMAT, world: sandbox, thingKinds: of("thing-kind"), linkKinds: of("link-kind"), features: of("feature"), things: of("thing"), links: of("link"), models: of("model"), events: of("event"), eventTemplates: of("event-template"), fieldPackages: of("field-package") }, { lineWidth: 0 }),
  ].join("\n");
  const name = (sandbox?.name ?? world).replace(/[^\w\- ]+/g, "").trim() || "world";
  return { fileName: `${name}.world.yaml`, type: "application/yaml", bytes: new TextEncoder().encode(text) };
}

// A world read from a file: its items, checked, and the world's key; or what's wrong with it.
export function readWorldFile(text: string): { items: Item[]; world?: string; problems: string[] } {
  let parsed: Record<string, unknown>;
  try {
    parsed = (YAML.parse(text) ?? {}) as Record<string, unknown>;
  } catch (e) {
    return { items: [], problems: [`not YAML or JSON: ${(e as Error).message}`] };
  }
  const raws = Array.isArray(parsed.items)
    ? parsed.items
    : [parsed.world, ...["thingKinds", "linkKinds", "features", "things", "links", "models", "events", "eventTemplates", "fieldPackages"].flatMap((k) => (Array.isArray(parsed[k]) ? (parsed[k] as unknown[]) : []))].filter(Boolean);
  const { items, problems } = checkItems(raws);
  const sandboxes = items.filter((i): i is Sandbox => i.kind === "sandbox" && !!i.world);
  if (sandboxes.length !== 1) return { items: [], problems: [...problems, sandboxes.length ? "it holds more than one world: export one world at a time" : "no world in it"] };
  const world = sandboxes[0].key;
  return { items: worldItems(items, world), world, problems };
}

// Adds a world read from a file. If a world with its key is here already: replaced, or (by default)
// added as a copy beside it under a new key.
export function addWorld(items: Item[], read: Item[], world: string, clash: "copy" | "replace"): { items: Item[]; key: string } {
  if (!items.some((i) => i.key === world)) return { items: [...items, ...read], key: world };
  if (clash === "replace") return { items: [...removeWorld(items, world), ...read], key: world };
  const name = `${read.find((i) => i.key === world)?.name ?? world} (imported)`;
  const key = newWorldKey(items, name);
  return { items: [...items, ...rekeyWorld(read, world, key, name)], key };
}
