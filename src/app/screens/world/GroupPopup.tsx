// "Create Container" for several selected items, on the map and the Diagram (owner, 26–28 Nov; was
// "Group / move into"):
//   1. Move into, in the current tree: a container they go inside (one at a time); a selected item that
//      already holds things is suggested first.
//   2. Group: an existing group (a selected group suggested first), or a new one made through its card
//      (owner: "go to the card and return"); grouped as soon as it's named.
//   What they bring into a group: as themselves; as seen in the current branch (what each holds in this
//   tree); or what each holds in the trees chosen. Only what the group takes comes in; a warning names
//   what it won't take.
// Core: src/world/bulk.ts, src/world/groups.ts.
import { useState } from "react";
import type { Item, Thing } from "../../../items/items";
import { broughtRefused, groupKindsFor, groupsIn, type Brings } from "../../../world/groups";
import { GroupKindChoice } from "./brings-popup";
import { groupKindFor, groupSelected, moveSelectedInto, suggestions, type BulkResult } from "../../../world/bulk";
import { firstTree, pathOf } from "../../../world/places";
import { refusal, linkKindsOf } from "../../../world/kinds";
import { linkKindsIn, thingsIn } from "../../../world/world";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { whenMade } from "./pending";

type BringsChoice = "themselves" | "branch" | "trees";

export function GroupPopup({ data, nav, world, selected, tree, apply, onClose }: { data: AppData; nav: Nav; world: string; selected: string[]; tree?: string; apply: (items: Item[]) => Promise<void>; onClose: () => void }) {
  const treeKey = tree ?? firstTree(data.items, world);
  const treeName = linkKindsIn(data.items, world).find((k) => k.key === treeKey)?.name ?? "the tree";
  const trees = linkKindsOf(data.items, world, "one parent");
  const [bring, setBring] = useState<BringsChoice>("themselves");
  const [chosenTrees, setChosenTrees] = useState<string[]>(treeKey ? [treeKey] : []);
  const suggest = suggestions(data.items, world, selected, treeKey);
  const others = (target: string) => selected.filter((k) => k !== target).length;
  const groups = groupsIn(data.items, world).filter((g) => !selected.includes(g.key));
  const containers = thingsIn(data.items, world)
    .filter((t) => !selected.includes(t.key) && (!treeKey || !refusal(data.items, world, treeKey, "to", t.key)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const label = (t: Thing) => pathOf(data.items, world, t.key, treeKey).map((p) => p.name).join(" › ");
  // What each brings into a group, the same for all selected.
  const broughtTrees = bring === "themselves" ? [] : bring === "branch" ? (treeKey ? [treeKey] : []) : chosenTrees;
  const scopes = new Map<string, Brings>(broughtTrees.length ? selected.map((k) => [k, { brings: "contents", trees: broughtTrees }]) : []);
  // Which group kind they go in by, when more than one takes them all (owner, 30 Nov).
  const kindKeys = groupKindsFor(data.items, world, selected).map((k) => k.key);
  const [chosenKind, setChosenKind] = useState("");
  const groupKind = linkKindsOf(data.items, world, "several parents").find((k) => k.key === (kindKeys.includes(chosenKind) ? chosenKind : kindKeys[0])) ?? linkKindsOf(data.items, world, "several parents")[0];
  const refused = groupKind && broughtTrees.length ? broughtRefused(data.items, world, selected, broughtTrees, groupKind.key) : [];
  const run = async (result: BulkResult) => {
    if (result.done > 0) await apply(result.items);
    if (result.problems.length) alert(`${result.done} done. Not done:\n${result.problems.join("\n")}`);
    onClose();
  };
  // A new group through its card: once named, the selected go in it, bringing what was chosen.
  const newGroup = () => {
    const keys = selected;
    const brings = scopes;
    const kind = groupKind?.key;
    const token = whenMade((items, key) => groupSelected(items, world, keys, key, kind, brings).items);
    onClose();
    nav.open({ name: "new-item", world, kind: groupKindFor(data.items, world, kind), title: `A new group, with the ${keys.length} selected in it`, token });
  };

  return (
    <div className="popup-back" onClick={onClose}>
      <div className="popup create-container" onClick={(e) => e.stopPropagation()}>
        <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
        <h2>Create Container · {selected.length} selected</h2>

        <h3>Move into, in "{treeName}"</h3>
        <p className="sub">One container at a time: they leave where they were in this tree.</p>
        {suggest.containers.map((c) => (
          <div key={c.key} className="buttons"><button className="primary" onClick={() => run(moveSelectedInto(data.items, world, selected, c.key, treeKey))}>Move the other {others(c.key)} into {c.name}</button></div>
        ))}
        <select value="" onChange={(e) => e.target.value && run(moveSelectedInto(data.items, world, selected, e.target.value, treeKey))}>
          <option value="">Choose a container…</option>
          {containers.map((t) => <option key={t.key} value={t.key}>{label(t)}</option>)}
        </select>

        <h3>Group</h3>
        <p className="sub">Many at once: they stay where they are, and keep their other groups.</p>
        <GroupKindChoice data={data} world={world} kinds={kindKeys} value={groupKind?.key ?? ""} onChange={setChosenKind} />
        <div className="field-group sub">What they bring</div>
        <div className="choices">
          <label className="choice"><input type="radio" checked={bring === "themselves"} onChange={() => setBring("themselves")} /> As themselves</label>
          <label className="choice"><input type="radio" checked={bring === "branch"} onChange={() => setBring("branch")} /> As seen in this branch (what each holds in "{treeName}")</label>
          <label className="choice"><input type="radio" checked={bring === "trees"} onChange={() => setBring("trees")} /> What each holds in these trees:</label>
          {bring === "trees" && (
            <div className="chips">
              {trees.map((k) => <button key={k.key} className={chosenTrees.includes(k.key) ? "on" : ""} onClick={() => setChosenTrees(chosenTrees.includes(k.key) ? chosenTrees.filter((t) => t !== k.key) : [...chosenTrees, k.key])}>{k.name}</button>)}
            </div>
          )}
          {broughtTrees.length > 0 && <p className="sub">It follows later changes: what's added there later comes into the group too.</p>}
          {refused.length > 0 && <p className="sub warn">⚠ The group won't take {refused.length}: {refused.slice(0, 6).map((t) => t.name).join(", ")}{refused.length > 6 ? " …" : ""}. They're left out.</p>}
        </div>
        {suggest.groups.map((g) => (
          <div key={g.key} className="buttons"><button className="primary" onClick={() => run(groupSelected(data.items, world, selected, g.key, groupKind?.key, scopes))}>Put the other {others(g.key)} in the group {g.name}</button></div>
        ))}
        {groups.length > 0 && (
          <select value="" onChange={(e) => e.target.value && run(groupSelected(data.items, world, selected, e.target.value, groupKind?.key, scopes))}>
            <option value="">Into a group…</option>
            {groups.map((g) => <option key={g.key} value={g.key}>{g.name}</option>)}
          </select>
        )}
        <div className="buttons"><button onClick={newGroup}>+ New group…</button></div>
      </div>
    </div>
  );
}
