// A model's set-up box (owner, 12 Dec): "That brings up the inputs box for the model … each input should
// have a box next to it (so weariness in speed slowed by should have a box) … There should be a tick box for
// flat (input a state, defaults should be there in grey) or model, which brings up a drop down of models.
// The model or the values (inc defaults) should be shown on the front of the card. There should also be a
// tick box to restrict models to those which output the input name … (don't make it restrictive though) …
// keep the links for things but put them inline -> go to card with a straight go to edit … if a model is
// selected as an input then open the model box for that and have the same process. If two inputs are the
// same model have the option to use independently or the same instance."
// Used on a journey (its How fast) and on a model package (its set-up). Engine: src/world/model-setup.ts.
import { useState } from "react";
import type { Item, Model, ModelSlot } from "../../../items/items";
import type { Nav } from "../../App";
import { outputOf } from "../../../world/journey-models";
import { feederOf, namesTaken, setSlotInput, slotsIn } from "../../../world/model-setup";

function modelOf(items: Item[], key: string | undefined): Model | undefined {
  return key ? items.find((i): i is Model => i.kind === "model" && i.key === key) : undefined;
}

// Open · Edit, inline after a model's name.
export function ModelLinks({ nav, model }: { nav: Nav; model: Model }) {
  return (
    <span className="setup-links">
      <button className="link" onClick={() => nav.open({ name: "model", key: model.key })}>{model.name}</button>
      <button className="link sub" aria-label={`Edit ${model.name}`} onClick={() => nav.open({ name: "model", key: model.key, edit: true })}>edit</button>
    </span>
  );
}

// The whole tree: the top slot's box, and each feeder's below its row.
export function SetupBox({ items, nav, top, set, editing, models, hint }: {
  items: Item[]; nav: Nav; top: ModelSlot; set: (top: ModelSlot) => void; editing: boolean;
  models: Model[]; // the models that can feed an input (not packages)
  hint?: (name: string) => string | undefined; // the top's placeholder, where it's found elsewhere
}) {
  return <SlotBox items={items} nav={nav} top={top} slot={top} set={set} editing={editing} models={models} hint={hint} depth={0} />;
}

function SlotBox({ items, nav, top, slot, set, editing, models, hint, depth, readAs }: {
  items: Item[]; nav: Nav; top: ModelSlot; slot: ModelSlot; set: (top: ModelSlot) => void; editing: boolean;
  models: Model[]; hint?: (name: string) => string | undefined; depth: number; readAs?: string;
}) {
  const model = modelOf(items, slot.model);
  if (!model) return <p className="sub">A model that's gone.</p>;
  const out = outputOf(model);
  // Its output under another name here: kept linked, the name quietly masked for this instance.
  const masked = readAs && out && out !== readAs ? <span className="sub"> · gives {out}, read here as {readAs}</span> : null;
  const names = namesTaken(model);
  return (
    <div className={`setup-box${depth ? " setup-feeder" : ""}`}>
      {depth === 0 && <div className="setup-head"><ModelLinks nav={nav} model={model} />{masked}</div>}
      {names.length === 0 && <p className="sub">It reads nothing.</p>}
      {names.map((name) => (
        <SlotRow key={name} items={items} nav={nav} top={top} slot={slot} model={model} name={name} set={set} editing={editing} models={models}
          hint={depth === 0 ? hint : undefined} depth={depth} />
      ))}
    </div>
  );
}

// One name a slot reads: flat (a value; its default in grey) or a model (chosen; then its own box).
function SlotRow({ items, nav, top, slot, model, name, set, editing, models, hint, depth }: {
  items: Item[]; nav: Nav; top: ModelSlot; slot: ModelSlot; model: Model; name: string; set: (top: ModelSlot) => void;
  editing: boolean; models: Model[]; hint?: (name: string) => string | undefined; depth: number;
}) {
  const slots = slotsIn(top);
  const input = slot.inputs?.find((i) => i.name === name);
  const feeder = feederOf(slots, input);
  const fedBy = modelOf(items, feeder?.model);
  const [asModel, setAsModel] = useState(!!feeder);
  const [matching, setMatching] = useState(true);
  const isModel = asModel || !!feeder;
  const declared = model.inputs.find((i) => i.name === name);
  const placeholder = hint?.(name) || (declared?.default ? declared.default : declared ? "found on the way" : "found on the way (carried)");
  const change = (to: Parameters<typeof setSlotInput>[3]) => set(setSlotInput(top, slot.id, name, to));

  // Models giving this name first; all of them if the tick's off, or if none does.
  const giving = models.filter((m) => outputOf(m) === name);
  const offered = matching && giving.length ? giving : models;
  // Other instances of the chosen model elsewhere in the tree: to share.
  const others = fedBy ? [...slots.values()].filter((s) => s.model === fedBy.key && s.id !== (input?.same ?? feeder?.id)) : [];
  const sharedWith = input?.same ? readerOfSlot(items, top, input.same) : undefined;

  return (
    <div className="setup-row">
      <div className="field">
        <span className="label">{name}</span>
        {editing ? (
          <span className="setup-choice">
            <label className="tick"><input type="checkbox" checked={isModel} onChange={(e) => (e.target.checked ? setAsModel(true) : (setAsModel(false), feeder && change(null)))} /> model</label>
            {!isModel && <input className="setup-value" inputMode="decimal" value={input?.value ?? ""} placeholder={placeholder} aria-label={`${name} (flat)`} onChange={(e) => change({ value: e.target.value })} />}
            {isModel && (
              <>
                <select value={fedBy?.key ?? ""} aria-label={`${name} (model)`} onChange={(e) => (e.target.value ? change({ model: e.target.value }) : change(null))}>
                  <option value="">(choose a model)</option>
                  {offered.map((m) => <option key={m.key} value={m.key}>{m.name}{outputOf(m) && outputOf(m) !== name ? ` (gives ${outputOf(m)})` : ""}</option>)}
                  {fedBy && !offered.includes(fedBy) && <option value={fedBy.key}>{fedBy.name}</option>}
                </select>
                {giving.length > 0 && giving.length < models.length && (
                  <label className="tick sub"><input type="checkbox" checked={matching} onChange={(e) => setMatching(e.target.checked)} /> only ones giving {name}</label>
                )}
              </>
            )}
          </span>
        ) : (
          <span className="setup-shown">
            {fedBy ? <ModelLinks nav={nav} model={fedBy} /> : input?.value !== undefined ? <b>{input.value}</b> : <span className="sub">{placeholder}</span>}
          </span>
        )}
      </div>
      {fedBy && editing && (others.length > 0 || input?.same) && (
        <div className="field setup-same">
          <span className="label" />
          <select value={input?.same ?? ""} aria-label={`${name}: its own or shared`} onChange={(e) => change(e.target.value ? { same: e.target.value } : { model: fedBy.key })}>
            <option value="">Its own (worked out independently)</option>
            {(input?.same ? [slots.get(input.same)!] : others).map((s) => <option key={s.id} value={s.id}>The same instance as {readerOfSlot(items, top, s.id)}</option>)}
          </select>
        </div>
      )}
      {fedBy && input?.same && !editing && <p className="sub setup-feeder">the same instance as {sharedWith}</p>}
      {feeder && fedBy && !input?.same && (
        <div className="setup-nest">
          {editing && <div className="setup-head sub">{fedBy.name}{outputOf(fedBy) && outputOf(fedBy) !== name ? ` · gives ${outputOf(fedBy)}, read here as ${name}` : ""}</div>}
          <SlotBox items={items} nav={nav} top={top} slot={feeder} set={set} editing={editing} models={models} depth={depth + 1} readAs={name} />
        </div>
      )}
    </div>
  );
}

// Where a slot sits, in words: "weariness for Speed, slowed by weariness".
function readerOfSlot(items: Item[], top: ModelSlot, id: string): string {
  for (const s of slotsIn(top).values()) {
    const input = s.inputs?.find((i) => i.model?.id === id);
    if (input) return `${input.name} for ${modelOf(items, s.model)?.name ?? "?"}`;
  }
  return "another";
}
