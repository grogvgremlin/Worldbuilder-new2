// A route picked on the Diagram, or shown there (owner, 9 Dec: "The specified route should be able to
// be selected on a diagram showing the networks, likewise it should be able to be built from diagrams.
// The route is nodes plus edges."). Kept while the app is open, as the Diagram's other choices are.
//   - Picking: an event's card sends you to the Diagram, showing its networks; you tap the places in
//     order (or the connectors), then "Use as the route" puts them on the event.
//   - Showing: the route's places come up selected, in order.
// Building a route from the Diagram with no event waiting makes a new event with it.
import type { Item, Journey } from "../../../items/items";
import { linkKindsIn } from "../../../world/world";
import { remember } from "./remembered";

// `event` absent: a new journey, made when the route is used (owner, 9 Dec: "natively on the diagram a
// button to define an event rather than going into kinds - similar to connect"). `places`: those
// tapped so far, kept while you open a connector's card and come back.
let picking: { world: string; event?: string; places: string[] } | null = null;
let toShow: { world: string; places: string[] } | null = null;

export function startRoutePick(world: string, event?: string) {
  picking = { world, ...(event ? { event } : {}), places: [] };
}

// A route being picked in this world, if any: for an event, or (no event) a new one.
export function routePickFor(world: string): { event?: string; places: string[] } | undefined {
  return picking?.world === world ? picking : undefined;
}

// The places tapped so far, kept while picking.
export function keepPicked(world: string, places: string[]) {
  if (picking?.world === world) picking.places = places;
}

export function endRoutePick() {
  picking = null;
}

export function showRoute(world: string, places: string[]) {
  toShow = { world, places };
}

// The places to show selected as the Diagram opens (once).
export function takeRouteToShow(world: string): string[] | undefined {
  if (toShow?.world !== world) return picking?.world === world && picking.places.length ? picking.places : undefined;
  const places = toShow.places;
  toShow = null;
  return places;
}

// The Diagram set to show networks: those the route uses, else every network type; and opened.
export function openDiagramOnNetworks(items: Item[], world: string, journey?: Journey) {
  const types = linkKindsIn(items, world).filter((k) => k.hierarchy === "none");
  const used = new Set((journey?.links ?? []).map((k) => items.find((i) => i.key === k)).filter((l) => l?.kind === "link").map((l) => (l as { linkKind: string }).linkKind));
  const shown = types.filter((t) => used.has(t.key));
  remember(`${world}|view-type`, "network");
  remember(`${world}|view-networks`, (shown.length ? shown : types).map((t) => t.key));
  remember(`${world}|tab`, "diagram");
}
