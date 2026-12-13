// A group's frame on the Diagram (TreeDiagram.tsx): its border, the pop-up when its name tab is tapped,
// and the menu for how groups are drawn in this view (owner, 30 Nov – 1 Dec). Moved out of
// TreeDiagram.tsx (clean-up, 12 Dec), word for word.

import type { Thing } from "../../../items/items";
import type { GroupLook } from "../../../world/diagram";
import { containerOf } from "../../../world/containers";
import { linkKindsOf, takesText } from "../../../world/kinds";
import { thingKindsIn } from "../../../world/world";
import type { AppData } from "../../app-data";

// A frame's border from its group kind (owner, 1 Dec: border options in the template).
export function frameBorder(look: GroupLook): { stroke?: string; strokeDasharray: string } {
  return { stroke: look.borderColour, strokeDasharray: look.borderLine === "solid" ? "none" : look.borderLine === "dotted" ? "2 4" : "6 4" };
}

// A group's name tab tapped (owner, 1 Dec): what it is and how it's drawn, from its card, with this
// frame's own switches for the view.
export function FrameInfo({ data, group, look, onChange, onOpen, onClose }: { data: AppData; group: Thing; look: GroupLook; onChange: (patch: Partial<GroupLook>) => void; onOpen: () => void; onClose: () => void }) {
  const world = group.world;
  const kind = containerOf(data.items, world, group.key).kinds[0];
  const kindName = linkKindsOf(data.items, world).find((k) => k.key === kind)?.name;
  const itemKinds = group.kinds.map((k) => thingKindsIn(data.items, world).find((t) => t.key === k)?.name ?? k).join(", ");
  return (
    <div className="frame-info">
      <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
      <div className="title">{group.name} <span className="sub">· {itemKinds}{kindName ? ` · group by "${kindName}"` : ""}</span> <button className="link" onClick={onOpen}>Open card</button></div>
      {kind && <div className="sub">Takes {takesText(data.items, world, kind, "from")}</div>}
      <div className="frame-switches">
        <nav className="segments small">
          <button className={look.trees ? "on" : ""} onClick={() => onChange({ trees: true })}>As trees</button>
          <button className={!look.trees ? "on" : ""} onClick={() => onChange({ trees: false })}>As items</button>
        </nav>
        <label className="choice"><input type="checkbox" checked={look.repeatLines} onChange={() => onChange({ repeatLines: !look.repeatLines })} /> Ring copies</label>
        <label className="choice"><input type="checkbox" checked={look.nestedLines} onChange={() => onChange({ nestedLines: !look.nestedLines })} /> Highlight groups</label>
      </div>
    </div>
  );
}

// How groups are drawn here (owner, 30 Nov: "just a diagram view option"): starts from each group's
// own setting (its card, Diagram settings); changed here, for this view only, until put back.
export function GroupLookMenu({ look, changed, onChange, onReset, onClose }: { look: GroupLook; changed: boolean; onChange: (patch: Partial<GroupLook>) => void; onReset: () => void; onClose: () => void }) {
  return (
    <>
      <div className="menu-catcher" onClick={onClose} />
      <div className="filter-panel view-choices">
        <label className="choice"><input type="checkbox" checked={look.repeatLines} onChange={() => onChange({ repeatLines: !look.repeatLines })} /> Ring an item's copies</label>
        <label className="choice"><input type="checkbox" checked={look.nestedLines} onChange={() => onChange({ nestedLines: !look.nestedLines })} /> Highlight groups</label>
        <p className="sub">{changed ? "Changed for this view." : "Each group's own setting (its group kind's Formatting)."}</p>
        {changed && <button className="link" onClick={onReset}>Back to each group's own setting</button>}
      </div>
    </>
  );
}
