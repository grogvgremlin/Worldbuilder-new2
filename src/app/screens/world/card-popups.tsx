// The item card's pop-ups for trees and groups (owner, 30 Nov: "it should just be add to group
// (button), create group (button) … which pops out the options, suitably populated"; "an 'add to a
// tree' which opens a dropdown of available ones, linked to another dd which has options for where it
// can slot in. Trees which are strict not add shouldn't show").
//   - TreePopup: which tree (those that would take it and it isn't in yet), then where in it (the top,
//     or a container that tree takes). Given a tree, it moves the item within that tree.
//   - GroupJoinPopup: one pop-up, three uses, named by `mode`:
//       "into"   this item into a group (groups a group kind takes it and them in);
//       "new"    this item into a new group, made through its own card;
//       "member" an item into this group (items a group kind takes in it).
//     Then which group kind (when more than one fits both), and what the item brings (when it holds
//     things or has members).
// Long lists get a box to narrow them (big worlds). Design: design/world-structure.md §3–4.
// Core: src/world/places.ts (setParent), src/world/groups.ts (addToGroup, groupKindsFor).
import { useState, type ReactNode } from "react";
import type { Item, Thing } from "../../../items/items";
import { descendantsOf, isInScope, pathOf, setParent } from "../../../world/places";
import { addToGroup, broughtOptions, groupKindsFor, groupsIn, groupsOf, membersOf, type Brings } from "../../../world/groups";
import { groupKindFor } from "../../../world/bulk";
import { kindsForNewItems, linkKindsOf, refusal } from "../../../world/kinds";
import { thingsIn } from "../../../world/world";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { GroupKindChoice } from "./brings-popup";
import { whenMade } from "./pending";

type Choice = { key: string; name: string };

// A dropdown that, when long, has a box above it to narrow it by name.
function PickOne({ choices, value, onChange, empty }: { choices: Choice[]; value: string; onChange: (key: string) => void; empty: string }) {
  const [text, setText] = useState("");
  const q = text.trim().toLowerCase();
  const shown = choices.filter((c) => !q || c.name.toLowerCase().includes(q) || c.key === value);
  return (
    <>
      {choices.length > 12 && <input className="filter" placeholder="Type to narrow the list" value={text} onChange={(e) => setText(e.target.value)} />}
      <select className="tree-select" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{empty}</option>
        {shown.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
      </select>
    </>
  );
}

function Popup({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="popup-back" onClick={onClose}>
      <div className="popup" onClick={(e) => e.stopPropagation()}>
        <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

const TOP = "(top)";

export function TreePopup({ data, thing, tree: given, apply, onClose }: { data: AppData; thing: Thing; tree?: string; apply: (items: Item[]) => Promise<void>; onClose: () => void }) {
  const world = thing.world;
  // Trees it could go in: not refused by a strict tree, and not in already (unless moving in one).
  const trees = linkKindsOf(data.items, world, "one parent").filter((k) => k.key === given || (!refusal(data.items, world, k.key, "from", thing.key) && !isInScope(data.items, world, thing.key, k.key)));
  const [tree, setTree] = useState(given ?? (trees.length === 1 ? trees[0].key : ""));
  const [where, setWhere] = useState("");
  const inside = new Set(tree ? descendantsOf(data.items, world, thing.key, tree).map((t) => t.key) : []);
  const spots: Choice[] = !tree ? [] : [
    { key: TOP, name: "(at the top of the tree)" },
    ...thingsIn(data.items, world)
      .filter((t) => t.key !== thing.key && !inside.has(t.key) && !refusal(data.items, world, tree, "to", t.key))
      .map((t) => ({ key: t.key, name: pathOf(data.items, world, t.key, tree).map((p) => p.name).join(" › ") }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  ];
  const add = async () => {
    const result = setParent(data.items, world, thing.key, where === TOP ? null : where, tree);
    if (result.problem) return alert(result.problem);
    await apply(result.items);
    onClose();
  };
  const treeName = trees.find((k) => k.key === tree)?.name ?? "";
  return (
    <Popup title={given ? `Move ${thing.name} in "${treeName}"` : `Add ${thing.name} to a tree`} onClose={onClose}>
      {trees.length === 0 && <p className="sub">It's in every tree that would take it.</p>}
      {!given && trees.length > 0 && (
        <>
          <div className="sub field-group">Tree</div>
          <PickOne choices={trees.map((k) => ({ key: k.key, name: k.name }))} value={tree} onChange={(k) => (setTree(k), setWhere(""))} empty="Which tree…" />
        </>
      )}
      {tree && (
        <>
          <div className="sub field-group">Where in it</div>
          <PickOne choices={spots} value={where} onChange={setWhere} empty="Where…" />
        </>
      )}
      <div className="buttons">
        <button className="primary" disabled={!tree || !where} onClick={add}>{given ? "Move" : "Add"}</button>
        <button onClick={onClose}>Cancel</button>
      </div>
    </Popup>
  );
}

export type JoinMode = "into" | "new" | "member";

export function GroupJoinPopup({ data, nav, thing, mode, apply, onClose }: { data: AppData; nav: Nav; thing: Thing; mode: JoinMode; apply: (items: Item[]) => Promise<void>; onClose: () => void }) {
  const world = thing.world;
  const [picked, setPicked] = useState("");
  const [chosenKind, setChosenKind] = useState("");
  const [brings, setBrings] = useState<Brings | undefined>(undefined);
  const [everything, setEverything] = useState(false); // "into": any item that could be a group, not only groups
  const name = (key: string) => thingsIn(data.items, world).find((t) => t.key === key)?.name ?? key;
  // Who goes in what: the member and the group, as far as they're known yet.
  const member = mode === "member" ? picked : thing.key;
  const group = mode === "into" ? picked : mode === "member" ? thing.key : "";
  // What can be picked: only pairs some group kind takes (the union of both items' kinds).
  const inAlready = new Set(mode === "into" ? groupsOf(data.items, world, thing.key).map((g) => g.thing.key) : membersOf(data.items, world, thing.key).map((m) => m.thing.key));
  const pool = mode === "into" && !everything ? groupsIn(data.items, world) : thingsIn(data.items, world);
  const choices: Choice[] = mode === "new" ? [] : pool
    .filter((t) => t.key !== thing.key && !inAlready.has(t.key))
    .filter((t) => groupKindsFor(data.items, world, [mode === "into" ? thing.key : t.key], mode === "into" ? t.key : thing.key).length > 0)
    .map((t) => ({ key: t.key, name: t.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const kinds = member ? groupKindsFor(data.items, world, [member], group || undefined).map((k) => k.key) : [];
  const kind = kinds.includes(chosenKind) ? chosenKind : kinds[0] ?? "";
  const trees = linkKindsOf(data.items, world, "one parent").map((k) => ({ key: k.key, name: k.name }));
  const options = member ? broughtOptions(data.items, world, member, trees) : [];
  const treesNow = brings?.brings === "contents" ? brings.trees : [];
  const toggleTree = (key: string) => {
    const next = treesNow.includes(key) ? treesNow.filter((t) => t !== key) : [...treesNow, key];
    setBrings(next.length ? { brings: "contents", trees: next } : undefined);
  };
  const add = async () => {
    if (mode === "new") {
      // Through its own card: once named, this item goes in it, bringing what was chosen.
      const token = whenMade((items, key) => addToGroup(items, world, thing.key, kind, key, brings).items);
      onClose();
      return nav.open({ name: "new-item", world, kind: groupKindFor(data.items, world, kind), only: kindsForNewItems(data.items, world, [kind], ["to"]), title: `A new group, with ${thing.name} in it`, token });
    }
    const result = addToGroup(data.items, world, member, kind, group, brings);
    if (result.problem) return alert(result.problem);
    await apply(result.items);
    onClose();
  };
  const title = mode === "into" ? `Add ${thing.name} to a group` : mode === "new" ? `A new group with ${thing.name} in it` : `Add a member to ${thing.name}`;
  return (
    <Popup title={title} onClose={onClose}>
      {mode !== "new" && (
        <>
          {choices.length === 0 && <p className="sub">{mode === "into" ? (everything ? "No item would take it as a group: a group kind's card says what it takes." : "No group it can go in yet.") : "Nothing the group kinds take is left to add."}</p>}
          {choices.length > 0 && <PickOne choices={choices} value={picked} onChange={(k) => (setPicked(k), setBrings(undefined))} empty={mode === "into" ? "Which group…" : "Which item…"} />}
          {/* Groups are items with members; an empty one (just made), or any other item, is offered on asking. */}
          {mode === "into" && <label className="choice"><input type="checkbox" checked={everything} onChange={() => (setEverything(!everything), setPicked(""))} /> Show every item that could be a group</label>}
        </>
      )}
      {mode === "new" && kinds.length === 0 && <p className="sub">No group kind takes it: a group kind's card says what it takes.</p>}
      {member && <GroupKindChoice data={data} world={world} kinds={kinds} value={kind} onChange={setChosenKind} />}
      {member && options.length > 0 && (
        <div className="field-group-block">
          <div className="sub field-group">{name(member)} brings</div>
          <div className="chips">
            <button className={!brings ? "on" : ""} onClick={() => setBrings(undefined)}>Itself alone</button>
            {options.map((o) =>
              o.scope.brings === "members" ? (
                <button key={o.label} className={brings?.brings === "members" ? "on" : ""} onClick={() => setBrings({ brings: "members" })}>{o.label}</button>
              ) : (
                <button key={o.label} className={treesNow.includes(o.scope.trees[0]) ? "on" : ""} onClick={() => toggleTree((o.scope as { trees: string[] }).trees[0])}>{o.label}</button>
              ),
            )}
          </div>
          <p className="sub">What it brings follows later changes: a town added there later is in the group too.</p>
        </div>
      )}
      <div className="buttons">
        <button className="primary" disabled={!member || !kind || (mode !== "new" && !group)} onClick={add}>{mode === "new" ? "Create the group" : "Add"}</button>
        <button onClick={onClose}>Cancel</button>
      </div>
    </Popup>
  );
}
