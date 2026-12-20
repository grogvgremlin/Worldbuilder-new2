// Edit, then Save or Cancel, on a template, network type, connector or feature card (owner, 6 Dec:
// "nothing changes on a card until Edit is pressed"); the item card too (owner, 6 Dec: "yes, edit save").
//
// - Edit keeps a copy of everything as it was; changes still save as they're made (so the Diagram and
//   other cards see them), and Cancel puts the copy back. Save just closes editing.
// - <Locked> wraps the parts that change the card: a disabled fieldset, so every box, tick, select
//   and button in it is read-only until Edit (CSS shows the boxes as plain text, hides the buttons
//   and empty boxes).
// - <NavLink> is a link that goes somewhere, for use inside a locked part: an <a>, which a disabled
//   fieldset leaves working.
import { useEffect, useState, type ReactNode } from "react";
import type { EventTemplate, Feature, FieldPackage, Item, LinkKind, Model, ThingKind, WorldEvent } from "../../../items/items";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { newKey } from "../../../world/world";
import { itemOf } from "../../../world/lookups";
import { heldDraft, holdDraft, settle } from "./pending";

// `startEditing`: open for editing (a card just made, or opened with Edit); Cancel then puts back
// what was there as it opened.
//
// A card just made (owner, 6 Dec: "it goes to the card once the name fills in rather than staying in
// edit"): it opens in Edit, and Cancel puts back everything as it was before it was made (`madeBefore`,
// kept as it's saved), then calls `onUnmade` (the card closes).
const madeBefore = new Map<string, Item[]>();
export function rememberBeforeMade(key: string, items: Item[]) {
  madeBefore.set(key, items);
}

// `check`: what stops a Save, if anything (owner, 12 Dec: "only at save that the model is reverted"); the
// changes in between are kept as made, so two that only work together can be made one after the other.
// `onSave`: run at Save with the items as they were before editing (a model asks about the events using it).
export function useCardEdit(data: AppData, alwaysEditing: boolean, startEditing = false, key?: string, onUnmade?: () => void, check?: () => string | undefined, onSave?: (before: Item[]) => Promise<unknown> | unknown) {
  const [made] = useState(() => (key && startEditing ? madeBefore.get(key) : undefined));
  const [before, setBefore] = useState<Item[] | null>(() => (startEditing ? made ?? data.items : null));
  const editing = alwaysEditing || before !== null;
  const cancel = async () => {
    if (before && data.items !== before) await data.setItems(before);
    setBefore(null);
    if (made && key) {
      madeBefore.delete(key);
      onUnmade?.();
    }
  };
  const done = async () => {
    const problem = check?.();
    if (problem) {
      if (confirm(`${problem}\n\nOK: go back to how it was before you started editing.\nCancel: keep editing.`)) void cancel();
      return;
    }
    if (onSave && before) await onSave(before);
    if (key) madeBefore.delete(key);
    setBefore(null);
  };
  const bar = alwaysEditing ? null : (
    <div className="card-edit-bar">
      {before ? (
        <>
          <button className="link" onClick={cancel}>Cancel</button>
          <button className="primary" onClick={done}>Save</button>
        </>
      ) : (
        <EditButton onClick={() => setBefore(data.items)} />
      )}
    </div>
  );
  return { editing, bar, start: () => setBefore(data.items), cancel, done };
}

// Tapping a locked part pulses Edit (owner, 6 Dec: "I can't actually tick any feature boxes"): it says
// where to press, rather than nothing happening.
const NUDGE = "card-edit-nudge";
function nudgeEdit() {
  window.dispatchEvent(new Event(NUDGE));
}

export function Locked({ editing, children }: { editing: boolean; children: ReactNode }) {
  return (
    <div className="locked-wrap" onPointerDownCapture={editing ? undefined : nudgeEdit}>
      <fieldset className="locked" disabled={!editing}>{children}</fieldset>
    </div>
  );
}

function EditButton({ onClick }: { onClick: () => void }) {
  const [pulse, setPulse] = useState(0);
  useEffect(() => {
    const on = () => setPulse((n) => n + 1);
    window.addEventListener(NUDGE, on);
    return () => window.removeEventListener(NUDGE, on);
  }, []);
  return <button key={pulse} className={"link edit-toggle" + (pulse ? " nudge" : "")} onClick={onClick}>Edit</button>;
}

export function NavLink({ onClick, className, children }: { onClick: () => void; className?: string; children: ReactNode }) {
  return <a href="#" role="button" className={"link nav-link" + (className ? ` ${className}` : "")} onClick={(e) => (e.preventDefault(), onClick())}>{children}</a>;
}

// Go to the parent, wherever something inherits (owner, 12 Dec: "connector flavour I can't go to the
// parent template - from the card or in edit … wherever we have inheritance we're able to do that"): a
// NavLink, so a locked card still has it.
export function OpenParent({ name, open }: { name: string | undefined; open: () => void }) {
  return name ? <NavLink className="open-parent" onClick={open}>Open {name} ↑</NavLink> : null;
}

// --- A card held until it has a name, then saved (clean-up, 20 Dec: one for every card) ---------------
// Owner, 28 Nov: "just have the button go straight to the card … don't create/save unless the name box is
// filled". Item templates, network types, features, field packages, models, events and event templates
// alike: held here until named, then saved and opened again as itself, in Edit.
//   - `holder`: unsaved, it's held against its screen, so going to a model and back finds it as it was
//     (owner, 11 Dec).
//   - `token`: what was waiting on it (connect two items with a new network type; picked on an event) runs
//     as it's first saved.
//   - `adding`: how it goes into the items when first saved (a network type keeps the colours; a matching
//     item template is made with it). Absent: added at the end.
// Each change is made to the item as it is now, not as the screen last drew it (owner, 12 Dec: "every key
// press it flicks on and off and doesn't always register"), and drawn at once: the items change before
// they're written to the device, so the box keeps up.
type CardItem = ThingKind | LinkKind | Feature | FieldPackage | Model | WorldEvent | EventTemplate;
export function useDraftCard<T extends CardItem>(data: AppData, nav: Nav, key: string | undefined, draft: T | undefined, { token, holder, adding }: { token?: string; holder?: object; adding?: (items: Item[], made: T) => Item[] } = {}) {
  const [, setChanged] = useState(0);
  const [local, setKept] = useState<T | undefined>(() => {
    if (key || !draft) return draft;
    const held = heldDraft<T>(holder) ?? draft;
    holdDraft(holder, held); // held from the start, so what's made elsewhere can be picked on it
    return held;
  });
  const setLocal = (next: T) => (holdDraft(holder, next), setKept(next));
  const saved = itemOf(data.items, key) as T | undefined;
  const item = saved ?? local;
  const save = async (items: Item[]) => {
    const writing = data.setItems(items);
    setChanged((n) => n + 1);
    await writing;
  };
  // Replaces the item with `next`: kept here until it has a name, then saved and opened as itself.
  const replace = async (next: T): Promise<void> => {
    if (saved) return save(data.items.map((i) => (i.key === saved.key ? next : i)));
    if (!next.name.trim()) return setLocal(next);
    const made = { ...next, key: newKey(data.items, next.world, next.kind, next.name), name: next.name.trim() } as T;
    rememberBeforeMade(made.key, data.items);
    await data.setItems(settle(token, adding ? adding(data.items, made) : [...data.items, made], made.key));
    nav.back();
    nav.open({ name: made.kind, key: made.key, edit: true });
  };
  const change = async (patch: Partial<T>): Promise<void> => {
    const current = saved ? ((itemOf(data.items, saved.key) as T | undefined) ?? item) : item;
    if (current) await replace({ ...current, ...patch } as T);
  };
  return { item, isDraft: !saved, change, replace, save };
}
