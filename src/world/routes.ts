// A journey's route (owner, 9 Dec: "The route is nodes plus edges"): built from places or connectors
// tapped on the Diagram, or along a road; walked the other way; and a node's name. Moved out of
// journeys.ts (clean-up, 12 Dec), word for word.


import type { Item, Link } from "../items/items";
import { alongLinks, plainLinksBetween } from "./links";
import { alongName, isAlongKey } from "./along";
import { linkOf, itemName } from "./lookups";

// A node's name: an item's, or an entry along a connector's (The Bell).
export function routeName(items: Item[], key: string): string {
  if (isAlongKey(key)) return alongName(items, key);
  return itemName(items, key);
}

// --- Building a route (owner, 9 Dec: "selected on a diagram showing the networks … built from
// diagrams. The route is nodes plus edges.") ----------------------------------------------------------

// The connectors joining two places (any network type, or only these), either way round.
export function connectorsBetween(items: Item[], world: string, a: string, b: string, kinds?: string[]): Link[] {
  return plainLinksBetween(items, world, a, b).filter((l) => !kinds || kinds.includes(l.linkKind));
}

// A route through places in order (tapped on the Diagram): between each two, the connector joining
// them (of the network types shown, if any is), else none (a gap, flagged).
export function routeFromPlaces(items: Item[], world: string, places: string[], kinds?: string[]): { places: string[]; links: string[] } {
  const links = places.slice(1).map((to, i) => {
    const between = connectorsBetween(items, world, places[i], to, kinds);
    return (between[0] ?? connectorsBetween(items, world, places[i], to)[0])?.key ?? "";
  });
  return { places, links };
}

// A route along connectors in order (tapped on the Diagram, or a road's stretches): the places are
// read off their ends. Where two in a row don't meet, a gap is left between them.
export function routeFromLinks(items: Item[], linkKeys: string[], start?: string): { places: string[]; links: string[] } {
  const links = linkKeys.map((k) => linkOf(items, k)).filter((l): l is Link => !!l);
  if (links.length === 0) return { places: start ? [start] : [], links: [] };
  const meets = (l: Link, k: string) => l.from === k || l.to === k;
  // Where it starts: the given place, else the first connector's end that the second doesn't touch.
  const first = links[0];
  let at = start && meets(first, start) ? start : links[1] && meets(links[1], first.from) && !meets(links[1], first.to) ? first.to : first.from;
  const places = [at];
  const keys: string[] = [];
  for (const l of links) {
    if (!meets(l, at)) {
      // A gap: jump to this connector's nearer end (the one the next touches stays the far end).
      const next = links[links.indexOf(l) + 1];
      const near = next && meets(next, l.from) && !meets(next, l.to) ? l.to : l.from;
      places.push(near);
      keys.push("");
      at = near;
    }
    at = l.from === at ? l.to : l.from;
    places.push(at);
    keys.push(l.key);
  }
  return { places, links: keys };
}

// A route along a road (a link container): its stretches end to end, as the road reads.
export function routeFromRoad(items: Item[], world: string, road: string): { places: string[]; links: string[] } {
  const run = alongLinks(items, world, road).pieces[0]?.runs[0];
  return run ? { places: run.points, links: run.links.map((l) => l.key) } : { places: [], links: [] };
}

// The same route walked the other way.
export function reversedRoute(route: { places: string[]; links: string[] }): { places: string[]; links: string[] } {
  return { places: [...route.places].reverse(), links: [...route.links].reverse() };
}
