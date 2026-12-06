// Edit, then Save or Cancel, on a template, network type, connector or feature card (owner, 6 Dec:
// "nothing changes on a card until Edit is pressed"). The item card keeps its own Edit / Done.
//
// - Edit keeps a copy of everything as it was; changes still save as they're made (so the Diagram and
//   other cards see them), and Cancel puts the copy back. Save just closes editing.
// - <Locked> wraps the parts that change the card: a disabled fieldset, so every box, tick, select
//   and button in it is read-only until Edit (CSS shows the boxes as plain text, hides the buttons
//   and empty boxes).
// - <NavLink> is a link that goes somewhere, for use inside a locked part: an <a>, which a disabled
//   fieldset leaves working.
import { useState, type ReactNode } from "react";
import type { Item } from "../../../items/items";
import type { AppData } from "../../app-data";

export function useCardEdit(data: AppData, alwaysEditing: boolean) {
  const [before, setBefore] = useState<Item[] | null>(null);
  const editing = alwaysEditing || before !== null;
  const cancel = async () => {
    if (before && data.items !== before) await data.setItems(before);
    setBefore(null);
  };
  const bar = alwaysEditing ? null : (
    <div className="card-edit-bar">
      {before ? (
        <>
          <button className="link" onClick={cancel}>Cancel</button>
          <button className="primary" onClick={() => setBefore(null)}>Save</button>
        </>
      ) : (
        <button className="link edit-toggle" onClick={() => setBefore(data.items)}>Edit</button>
      )}
    </div>
  );
  return { editing, bar };
}

export function Locked({ editing, children }: { editing: boolean; children: ReactNode }) {
  return <fieldset className="locked" disabled={!editing}>{children}</fieldset>;
}

export function NavLink({ onClick, className, children }: { onClick: () => void; className?: string; children: ReactNode }) {
  return <a href="#" role="button" className={"link nav-link" + (className ? ` ${className}` : "")} onClick={(e) => (e.preventDefault(), onClick())}>{children}</a>;
}
