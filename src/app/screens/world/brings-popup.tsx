// What items bring into a group, asked as they're added on the Diagram (owner, 30 Nov: "I dragged
// Stirland into a group - I didn't get the option to bring any of its trees in … needs to pop up").
// Each item that holds things (in any tree) or has members gets its choices: alone, everything
// inside it in a tree (one or several), or its members. The rest go in alone. Changed later on the
// item's card (Groups it's in).
// Design: design/world-structure.md §4 (groups, many-to-many); rules-overlay.md §6 (named scopes:
// a group that took a container with its contents follows later changes). Core: src/world/groups.ts.
import { useState } from "react";
import type { Item } from "../../../items/items";
import { broughtOptions, broughtRefused, type Brings } from "../../../world/groups";
import { thingsIn } from "../../../world/world";
import type { AppData } from "../../app-data";
import { linkKindsOf } from "../../../world/kinds";

// Whether any of them has something to bring beyond itself.
export function needsBringsChoice(items: Item[], world: string, keys: string[]): boolean {
  const trees = linkKindsOf(items, world, "one parent").map((k) => ({ key: k.key, name: k.name }));
  return keys.some((k) => broughtOptions(items, world, k, trees).length > 0);
}

// One item's choice: "alone", "members", or the trees whose contents it brings.
type Choice = { alone: true } | { members: true } | { trees: string[] };

// `kinds`: the group kinds that fit; more than one, the owner picks (owner, 30 Nov).
export function BringsPopup({ data, world, keys, group, kinds, onAdd, onClose }: { data: AppData; world: string; keys: string[]; group: string; kinds: string[]; onAdd: (scopes: Map<string, Brings>, kind: string) => void; onClose: () => void }) {
  const [kind, setKind] = useState(kinds[0] ?? linkKindsOf(data.items, world, "several parents")[0]?.key ?? "");
  const trees = linkKindsOf(data.items, world, "one parent").map((k) => ({ key: k.key, name: k.name }));
  const asking = keys.filter((k) => broughtOptions(data.items, world, k, trees).length > 0);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const name = (key: string) => thingsIn(data.items, world).find((t) => t.key === key)?.name ?? key;
  const choiceOf = (key: string): Choice => choices[key] ?? { alone: true };
  const set = (key: string, c: Choice) => setChoices({ ...choices, [key]: c });
  const toggleTree = (key: string, tree: string) => {
    const now = choiceOf(key);
    const list = "trees" in now ? now.trees : [];
    const next = list.includes(tree) ? list.filter((t) => t !== tree) : [...list, tree];
    set(key, next.length ? { trees: next } : { alone: true });
  };
  const scopes = new Map<string, Brings>();
  for (const key of asking) {
    const c = choiceOf(key);
    if ("members" in c) scopes.set(key, { brings: "members" });
    if ("trees" in c) scopes.set(key, { brings: "contents", trees: c.trees });
  }
  const refused = kind ? asking.flatMap((k) => { const c = choiceOf(k); return "trees" in c ? broughtRefused(data.items, world, [k], c.trees, kind) : []; }) : [];
  return (
    <div className="popup-back" onClick={onClose}>
      <div className="popup" onClick={(e) => e.stopPropagation()}>
        <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
        <h2>Into {name(group)}{asking.length ? `: what ${keys.length === 1 ? "it brings" : "they bring"}` : ""}</h2>
        <GroupKindChoice data={data} world={world} kinds={kinds} value={kind} onChange={setKind} />
        {asking.length > 0 && <p className="sub">Brought in, what it holds follows later changes: a town added there later is in the group too. Change it later on the item's card (Groups it's in).</p>}
        {asking.map((key) => {
          const c = choiceOf(key);
          const options = broughtOptions(data.items, world, key, trees);
          return (
            <div key={key} className="field-group-block">
              <div className="sub field-group">{name(key)}</div>
              <div className="chips">
                <button className={"alone" in c ? "on" : ""} onClick={() => set(key, { alone: true })}>Alone</button>
                {options.map((o) =>
                  o.scope.brings === "members" ? (
                    <button key={o.label} className={"members" in c ? "on" : ""} onClick={() => set(key, { members: true })}>{o.label}</button>
                  ) : (
                    <button key={o.label} className={"trees" in c && c.trees.includes((o.scope as { trees: string[] }).trees[0]) ? "on" : ""} onClick={() => toggleTree(key, (o.scope as { trees: string[] }).trees[0])}>{o.label}</button>
                  ),
                )}
              </div>
            </div>
          );
        })}
        {asking.length > 0 && keys.length > asking.length && <p className="sub">The other {keys.length - asking.length} hold nothing: they go in alone.</p>}
        {refused.length > 0 && <p className="sub warn">⚠ The group won't take {refused.length}: {refused.slice(0, 6).map((t) => t.name).join(", ")}{refused.length > 6 ? " …" : ""}. They're left out.</p>}
        <div className="buttons">
          <button className="primary" disabled={!kind} onClick={() => onAdd(scopes, kind)}>Add {keys.length === 1 ? name(keys[0]) : `${keys.length}`}</button>
          <button onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// Which group kind (owner, 30 Nov: "what is the point of group kind"): a kind of membership with its own
// rules; shown only when more than one fits.
export function GroupKindChoice({ data, world, kinds, value, onChange }: { data: AppData; world: string; kinds: string[]; value: string; onChange: (kind: string) => void }) {
  if (kinds.length < 2) return null;
  const all = linkKindsOf(data.items, world, "several parents");
  return (
    <div className="field-group-block">
      <div className="sub field-group">As which group kind</div>
      <div className="chips">
        {kinds.map((k) => <button key={k} className={k === value ? "on" : ""} onClick={() => onChange(k)}>{all.find((x) => x.key === k)?.name ?? k}</button>)}
      </div>
    </div>
  );
}
