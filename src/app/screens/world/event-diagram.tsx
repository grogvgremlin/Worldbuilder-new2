// An event's route on a diagram of its own (owner, 12 Dec: "the show on a diagram section should either
// open it locally (preferable on laptop) or have the back option back into the card (whether edit or front
// of)"): the networks the route uses, the route picked in a side bar; Back to the card, or to editing it.
import { useEffect, useState } from "react";
import type { WorldEvent } from "../../../items/items";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { TreeDiagram } from "./TreeDiagram";
import { endRoutePick, keepPicked, openDiagramOnNetworks, startRoutePick } from "./route-pick";

export function EventDiagramScreen({ data, nav, eventKey }: { data: AppData; nav: Nav; eventKey: string }) {
  const event = data.items.find((i): i is WorldEvent => i.kind === "event" && i.key === eventKey);
  // The route picked for this event, starting from the one it has (before the diagram first draws).
  const [ready] = useState(() => {
    if (!event) return false;
    startRoutePick(event.world, event.key);
    keepPicked(event.world, event.journey?.places ?? []);
    openDiagramOnNetworks(data.items, event.world, event.journey);
    return true;
  });
  useEffect(() => () => endRoutePick(), []);
  if (!event || !ready) return <p className="hint">This event isn't in the world any more.</p>;
  const save = async (items: typeof data.items) => data.setItems(items);
  const toEditing = () => (nav.back(), nav.replace({ name: "event", key: event.key, edit: true }));
  return (
    <section className="event-diagram">
      <p className="buttons event-diagram-back">
        <button className="link" onClick={() => nav.back()}>‹ Back to the card</button>
        <button className="link" onClick={toEditing}>‹ Back to editing it</button>
        <span className="sub">{event.name}</span>
      </p>
      <TreeDiagram data={data} nav={nav} world={event.world} save={save} local={{ event: event.key, onDone: () => nav.back() }} />
    </section>
  );
}
