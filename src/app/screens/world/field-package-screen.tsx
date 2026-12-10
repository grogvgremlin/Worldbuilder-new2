// World → Kinds → Items → Field packages (owner, 11 Dec: "Packages of fields as well for use across
// template"): a named list of fields, added to an item template, feature or network type in one go
// ("+ Add a package of fields…" under its fields). Copied in as a starting list. src/world/field-lists.ts.

import { useState } from "react";
import type { FieldPackage, Item } from "../../../items/items";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { fieldPackagesIn, knownFields, newFieldPackage } from "../../../world/field-lists";
import { newKey } from "../../../world/world";
import { SwipeRow } from "../../swipe";
import { FieldRows } from "./field-popup";
import { TextBox } from "./text-box";
import { Locked, rememberBeforeMade, useCardEdit } from "./card-edit";
import { CardFold } from "./card-fold";

export function FieldPackageList({ data, nav, world }: { data: AppData; nav: Nav; world: string }) {
  const packages = fieldPackagesIn(data.items, world);
  const remove = async (p: FieldPackage) => confirm(`Remove the field package ${p.name}? What it was added to keeps its fields.`) && (await data.setItems(data.items.filter((i) => i.key !== p.key)));
  return (
    <>
      <p className="sub">Lists of fields to add to an item template, feature or network type in one go (under its fields: + Add a package of fields). Copied in: changing a package later leaves what it was added to as it is.</p>
      {packages.length === 0 && <p className="sub">None yet. Make one here, or from a template's fields (Make a field package from these).</p>}
      <ul className="list kind-rows">
        {packages.map((p) => (
          <li key={p.key}>
            <SwipeRow action="Remove" onAction={() => remove(p)}>
              <button onClick={() => nav.open({ name: "field-package", key: p.key })}>
                <span className="title"><span className="kind-lead">≡</span>{p.name}</span>
                <span className="sub">{p.fields.map((f) => f.name).join(", ") || "no fields yet"}</span>
              </button>
            </SwipeRow>
          </li>
        ))}
      </ul>
      <div className="buttons"><button onClick={() => nav.open({ name: "new-field-package", world })}>+ New field package</button></div>
    </>
  );
}

export function FieldPackageScreen({ data, nav, packageKey, world, startEditing }: { data: AppData; nav: Nav; packageKey?: string; world?: string; startEditing?: boolean }) {
  // Held until it has a name, then saved (as models and kinds are).
  const [draft, setDraft] = useState<FieldPackage | undefined>(() => (packageKey ? undefined : newFieldPackage(data.items, world ?? "", "")));
  const saved = packageKey ? data.items.find((i): i is FieldPackage => i.kind === "field-package" && i.key === packageKey) : undefined;
  const p = saved ?? draft;
  const isDraft = !saved;
  const { editing, bar } = useCardEdit(data, isDraft, startEditing, packageKey, () => nav.back());
  if (!p) return <p className="hint">This field package isn't in the world any more.</p>;
  const change = async (patch: Partial<FieldPackage>) => {
    const next = { ...p, ...patch };
    if (saved) return data.setItems(data.items.map((i): Item => (i.key === saved.key ? next : i)));
    if (!next.name.trim()) return setDraft(next);
    const made = { ...next, key: newKey(data.items, next.world, "field-package", next.name), name: next.name.trim() };
    rememberBeforeMade(made.key, data.items);
    await data.setItems([...data.items, made]);
    nav.back();
    nav.open({ name: "field-package", key: made.key, edit: true });
  };
  return (
    <article className="card">
      <p className="sub">{isDraft ? "A new field package: nothing is saved until it has a name." : "A field package: fields to add in one go."}</p>
      {bar}
      <Locked editing={editing}>
        <TextBox className="name-box" autoFocus={isDraft} value={p.name} placeholder="Its name (e.g. Movement)" onSave={(v) => v && change({ name: v })} />
        <TextBox className="filter" value={p.about ?? ""} placeholder="What it's for (one line)" onSave={(v) => change({ about: v || undefined })} />
      </Locked>
      <CardFold card="field-package" id="fields" title={`Fields (${p.fields.length})`} startOpen locked={!editing}>
        <FieldRows fields={p.fields} set={(fields) => change({ fields })} asks={{}} what={p.name || "this package"} locked={!editing} known={knownFields(data.items, p.world)} />
      </CardFold>
    </article>
  );
}
