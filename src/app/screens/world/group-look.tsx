// How a group kind's frames are drawn on the Diagram (owner, 30 Nov–1 Dec): what members bring from a
// tree (as trees or as items), rings round an item's copies and round groups in the group, and the
// frame's border (colour and line). One editor for the template (a group kind's card) and for a group's
// own card, where changes are a preview until saved as a new template.
// Holds only what differs from the defaults, as stored on the link kind (groupLook).
import type { LinkKind } from "../../../items/items";

export type StoredLook = NonNullable<LinkKind["groupLook"]>;

export function GroupLookFields({ value, onChange }: { value: StoredLook | undefined; onChange: (next: StoredLook | undefined) => void }) {
  const look = value ?? {};
  const set = (patch: Partial<StoredLook>) => {
    const kept = Object.fromEntries(Object.entries({ ...look, ...patch }).filter(([, v]) => v !== undefined)) as StoredLook;
    onChange(Object.keys(kept).length ? kept : undefined);
  };
  const trees = look.broughtTrees !== "as items";
  return (
    <>
      <div className="sub field-group">What members bring from a tree</div>
      <nav className="segments small">
        <button className={trees ? "on" : ""} onClick={() => set({ broughtTrees: undefined })}>As trees</button>
        <button className={!trees ? "on" : ""} onClick={() => set({ broughtTrees: "as items" })}>As items</button>
      </nav>
      <p className="sub">{trees ? "As trees: drawn as the tree it comes from, labelled with the tree; brought from two trees, it's two roots." : "As items: every member once, in a grid."}</p>
      <label className="choice"><input type="checkbox" checked={look.repeatLines !== false} onChange={() => set({ repeatLines: look.repeatLines === false ? undefined : false })} /> Ring an item's copies</label>
      <label className="choice"><input type="checkbox" checked={look.nestedLines !== false} onChange={() => set({ nestedLines: look.nestedLines === false ? undefined : false })} /> Highlight groups</label>
      <div className="sub field-group">Frame border</div>
      <label className="colour-row">
        <span className="sub">Colour</span>
        <input type="color" value={look.borderColour ?? "#8a8073"} onChange={(e) => set({ borderColour: e.target.value })} />
        {look.borderColour && <button className="link" onClick={() => set({ borderColour: undefined })}>Use the default</button>}
      </label>
      <div className="field">
        <span className="label">Line</span>
        <select value={look.borderLine ?? ""} onChange={(e) => set({ borderLine: (e.target.value || undefined) as StoredLook["borderLine"] })}>
          <option value="">Dashed (the default)</option>
          <option value="solid">Solid</option>
          <option value="dotted">Dotted</option>
        </select>
      </div>
    </>
  );
}
