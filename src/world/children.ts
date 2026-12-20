// World: what hangs off a card (owner, 6 Dec: "cards should note their child cards (all types)").
// One reading for every sort of card, each group of children labelled by how they hang off it:
//   - an item: what's inside it in each tree; as a group, its members; as a link container, its
//     connectors;
//   - an item template: its flavours (one level down; its items are listed on its card already);
//   - a feature group: what's in it; a feature: its presets; a package: what it has;
//   - a link kind: its flavours, and the trees derived from it.
// Direct children only: each opens its own card, which notes its own.
import type { Item, Link, LinkKind, Thing, ThingKind } from "../items/items";
import { membersOf } from "./groups";
import { childrenOf } from "./places";
import { linkKindsIn, thingKindsIn } from "./world";
import { itemOf } from "./lookups";

type Children = { label: string; keys: string[] };

export function madeFromThis(items: Item[], key: string): Children[] {
  const card = itemOf(items, key);
  if (!card) return [];
  const out: Children[] =
    card.kind === "thing" ? ofItem(items, card)
    : card.kind === "thing-kind" ? ofTemplate(items, card)
    : card.kind === "link-kind" ? ofLinkKind(items, card)
    : card.kind === "feature" ? ofFeature(items, key, card.form, card.has ?? [])
    : [];
  return out.filter((c) => c.keys.length > 0);
}

function ofItem(items: Item[], thing: Thing): Children[] {
  const trees = linkKindsIn(items, thing.world).filter((k) => k.hierarchy === "one parent");
  const inside = trees.map((t) => ({ label: `Inside it · ${t.name}`, keys: childrenOf(items, thing.world, thing.key, t.key).map((c) => c.key) }));
  const members = { label: "Members", keys: membersOf(items, thing.world, thing.key).map((m) => m.thing.key) };
  const connectors = { label: "Connectors in it", keys: items.filter((i): i is Link => i.kind === "link" && (i.partOf ?? []).includes(thing.key)).map((l) => l.key) };
  return [...inside, members, connectors];
}

function ofTemplate(items: Item[], kind: ThingKind): Children[] {
  return [
    // Its items are listed on its card already ("Items from this template"), so only its flavours here.
    { label: "Flavours", keys: thingKindsIn(items, kind.world).filter((k) => k.flavourOf === kind.key).map((k) => k.key) },
  ];
}

function ofLinkKind(items: Item[], kind: LinkKind): Children[] {
  const kinds = linkKindsIn(items, kind.world);
  return [
    { label: "Flavours", keys: kinds.filter((k) => k.flavourOf === kind.key).map((k) => k.key) },
    { label: "Derived from it", keys: kinds.filter((k) => k.basedOn === kind.key).map((k) => k.key) },
  ];
}

function ofFeature(items: Item[], key: string, form: string, has: string[]): Children[] {
  if (form === "group") return [{ label: "Of this type", keys: items.filter((i) => i.kind === "feature" && (i.in === key || !!i.alsoIn?.includes(key))).map((i) => i.key) }];
  if (form === "feature") return [{ label: "Presets", keys: items.filter((i) => i.kind === "feature" && i.form === "preset" && i.of === key).map((i) => i.key) }];
  if (form === "package") return [{ label: "In this package", keys: has }];
  return [];
}
