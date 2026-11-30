// Taking something out of a group that came in with a group in it (owner, 30 Nov: "if then removing
// something create a new group with the new scope (if the same scope exists ask to merge or keep
// seperate)"). Zweibrücken is in Aver valley with its members; taking its west bank out of Aver valley
// makes a new group of Zweibrücken's members less the west bank, and Aver valley brings that instead.
// Zweibrücken itself is unchanged. A group that holds exactly the same already can be used instead.
// Only asked when two or more are left; one left, the outer group takes it alone (collapseNestedGroup).
// Core: src/world/groups.ts (splitNestedGroup, groupWithScope).
import { useState } from "react";
import type { Item } from "../../../items/items";
import { groupWithScope, scopeWithout, splitNestedGroup, swapNestedGroup, type Membership } from "../../../world/groups";
import { thingsIn } from "../../../world/world";
import type { AppData } from "../../app-data";

export function SplitPopup({ data, world, group, nested, out, apply, onClose }: { data: AppData; world: string; group: string; nested: Membership; out: string[]; apply: (items: Item[]) => Promise<void>; onClose: () => void }) {
  const name = (key: string) => thingsIn(data.items, world).find((t) => t.key === key)?.name ?? key;
  const outNames = out.map(name).join(", ");
  const [newName, setNewName] = useState(`${nested.thing.name} without ${outNames}`);
  const scope = scopeWithout(data.items, world, nested.thing.key, out);
  const same = groupWithScope(data.items, world, scope, [nested.thing.key, group]);
  const separate = async () => {
    if (!newName.trim()) return;
    await apply(splitNestedGroup(data.items, world, group, nested, out, newName.trim()).items);
    onClose();
  };
  const merge = async () => {
    await apply(swapNestedGroup(data.items, world, group, nested, same!.key));
    onClose();
  };
  return (
    <div className="popup-back" onClick={onClose}>
      <div className="popup" onClick={(e) => e.stopPropagation()}>
        <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
        <h2>Take {outNames} out of {name(group)}</h2>
        <p className="sub">{outNames} came into {name(group)} as {out.length === 1 ? "a member" : "members"} of {nested.thing.name}. {name(group)} takes a new group instead: {nested.thing.name}'s members less {outNames} ({scope.length}). {nested.thing.name} itself is unchanged.</p>
        {same && (
          <div className="field-group-block">
            <p><b>{same.name}</b> holds exactly these already.</p>
            <div className="buttons"><button className="primary" onClick={merge}>Merge: use {same.name}</button></div>
          </div>
        )}
        <div className="sub">{same ? "Or keep separate: a new group named" : "The new group's name"}</div>
        <input style={{ width: "100%", boxSizing: "border-box" }} value={newName} onChange={(e) => setNewName(e.target.value)} />
        <div className="buttons">
          <button className={same ? "" : "primary"} disabled={!newName.trim()} onClick={separate}>{same ? "Keep separate" : "Make the group"}</button>
          <button onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
