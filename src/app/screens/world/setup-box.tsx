// A model's set-up box (owner, 12 Dec): "That brings up the inputs box for the model … each input should
// have a box next to it (so weariness in speed slowed by should have a box) … There should be a tick box for
// flat (input a state, defaults should be there in grey) or model, which brings up a drop down of models.
// The model or the values (inc defaults) should be shown on the front of the card. There should also be a
// tick box to restrict models to those which output the input name … (don't make it restrictive though) …
// keep the links for things but put them inline -> go to card with a straight go to edit … if a model is
// selected as an input then open the model box for that and have the same process. If two inputs are the
// same model have the option to use independently or the same instance."
// Later (12 Dec): "Don't nest input models - you'll end up crushing them to the edge of the screen - I
// liked the ring fenced collapsible boxes": the top model's names first, then each feeder in a folding box
// of its own, one after another (in the order they're reached), each saying what it feeds.
// Used on a journey and on a model package (its set-up). Engine: src/world/model-setup.ts.
import { useState } from "react";
import type { Item, Model, ModelSlot } from "../../../items/items";
import type { Nav } from "../../App";
import { outputClash, outputOf } from "../../../world/journey-models";
import { feederOf, namesTaken, setSlotInput, slotsIn } from "../../../world/model-setup";
import { modelOf } from "../../../world/lookups";

// Open · edit, inline after a model's name.
function ModelLinks({ nav, model }: { nav: Nav; model: Model }) {
  return (
    <span className="setup-links">
      <button className="link" onClick={() => nav.open({ name: "model", key: model.key })}>{model.name}</button>
      <button className="link sub" aria-label={`Edit ${model.name}`} onClick={() => nav.open({ name: "model", key: model.key, edit: true })}>edit</button>
    </span>
  );
}

// Each feeder of the tree, once, in the order it's reached, with what it feeds (its first reader).
type Feeder = { slot: ModelSlot; name: string; reader: Model | undefined };
function feedersIn(items: Item[], top: ModelSlot): Feeder[] {
  const out: Feeder[] = [];
  const seen = new Set<string>([top.id]);
  const walk = (s: ModelSlot) => {
    for (const input of s.inputs ?? []) {
      if (!input.model || seen.has(input.model.id)) continue;
      seen.add(input.model.id);
      out.push({ slot: input.model, name: input.name, reader: modelOf(items, s.model) });
      walk(input.model);
    }
  };
  walk(top);
  return out;
}

// What a model gives, as words for its head: "gives speed" (with a warning if it also reads it).
function GivesWords({ model, readAs }: { model: Model; readAs?: string }) {
  const out = outputOf(model);
  const clash = outputClash(model);
  return (
    <span className="sub">
      {out ? <> · gives <b>{out}</b>{readAs && readAs !== out ? <>, read here as <b>{readAs}</b></> : null}</> : null}
      {clash && <span className="warn"> · ⚠ it reads {out} too: rename its input</span>}
    </span>
  );
}

// The whole tree: the top model's names, then each feeder's box.
// Where a journey differs from the model or package it follows (owner, 12 Dec): ◆ with Revert, by name.
export type Differs = { has: (slot: string, name: string) => boolean; revert: (slot: string, name: string) => void };

export function SetupBox({ items, nav, top, set, editing, models, hint, differs }: {
  items: Item[]; nav: Nav; top: ModelSlot; set: (top: ModelSlot) => void; editing: boolean; differs?: Differs;
  models: Model[]; // the models that can feed a name (not packages)
  hint?: (name: string) => string | undefined; // the top's placeholder, where it's found elsewhere
}) {
  const model = modelOf(items, top.model);
  if (!model) return <p className="sub">A model that's gone.</p>;
  return (
    <div className="setup-box">
      <div className="setup-head"><ModelLinks nav={nav} model={model} /><GivesWords model={model} /></div>
      <SlotRows items={items} top={top} slot={top} model={model} set={set} editing={editing} models={models} hint={hint} differs={differs} />
      {feedersIn(items, top).map((f) => {
        const fm = modelOf(items, f.slot.model);
        if (!fm) return null;
        return (
          <details key={f.slot.id} className="fold sub-fold setup-fold" open>
            <summary>
              {fm.name}<span className="sub"> · feeds {f.name}{f.reader ? ` for ${f.reader.name}` : ""}</span>
            </summary>
            <div className="setup-head"><ModelLinks nav={nav} model={fm} /><GivesWords model={fm} readAs={f.name} /></div>
            <SlotRows items={items} top={top} slot={f.slot} model={fm} set={set} editing={editing} models={models} differs={differs} />
          </details>
        );
      })}
    </div>
  );
}

function SlotRows({ items, top, slot, model, set, editing, models, hint, differs }: {
  items: Item[]; top: ModelSlot; slot: ModelSlot; model: Model; set: (top: ModelSlot) => void; editing: boolean; models: Model[]; hint?: (name: string) => string | undefined; differs?: Differs;
}) {
  const names = namesTaken(model);
  if (names.length === 0) return <p className="sub">It reads nothing.</p>;
  return <>{names.map((name) => <SlotRow key={name} items={items} top={top} slot={slot} model={model} name={name} set={set} editing={editing} models={models} hint={hint} differs={differs} />)}</>;
}

// One name a slot reads: flat (a value; its default in grey) or a model (chosen; set up in its own box).
function SlotRow({ items, top, slot, model, name, set, editing, models, hint, differs }: {
  items: Item[]; top: ModelSlot; slot: ModelSlot; model: Model; name: string; set: (top: ModelSlot) => void;
  editing: boolean; models: Model[]; hint?: (name: string) => string | undefined; differs?: Differs;
}) {
  const own = !!differs?.has(slot.id, name);
  const slots = slotsIn(top);
  const input = slot.inputs?.find((i) => i.name === name);
  const feeder = feederOf(slots, input);
  const fedBy = modelOf(items, feeder?.model);
  const [asModel, setAsModel] = useState(!!feeder);
  const [matching, setMatching] = useState(true);
  const isModel = asModel || !!feeder;
  const declared = model.inputs.find((i) => i.name === name);
  const found = hint?.(name);
  // The same words for the top model and every feeder (owner, 12 Dec: "the default should be for the top
  // model and for any sub model … consistency please").
  const placeholder = found || (declared?.default ? `${declared.default} from the model's default` : declared ? "found on the way" : "found on the way (carried)");
  const change = (to: Parameters<typeof setSlotInput>[3]) => set(setSlotInput(top, slot.id, name, to));

  // Models giving this name first (the tick); every model if it's off, or if none gives it.
  const giving = models.filter((m) => outputOf(m) === name && m.key !== model.key);
  const offered = matching && giving.length ? giving : models.filter((m) => m.key !== model.key);
  // Other instances of the chosen model in the tree: to share.
  const others = fedBy ? [...slots.values()].filter((s) => s.model === fedBy.key && s.id !== (input?.same ?? feeder?.id)) : [];

  return (
    <div className="setup-row">
      <div className="field">
        <span className="label">{own ? "◆ " : ""}{name}{own && editing && <> <button className="link" onClick={() => differs!.revert(slot.id, name)}>Revert</button></>}</span>
        {editing ? (
          <span className="setup-choice">
            <label className="tick"><input type="checkbox" checked={isModel} onChange={(e) => (e.target.checked ? setAsModel(true) : (setAsModel(false), feeder && change(null)))} /> model</label>
            {!isModel && <input className="setup-value" inputMode="decimal" value={input?.value ?? ""} placeholder={placeholder} aria-label={`${name} (flat)`} onChange={(e) => change({ value: e.target.value, fixed: input?.fixed })} />}
            {/* Fixed (owner, 13 Dec: "a fix tickbox … which would make the value invariant"): no feature's modifier changes it. */}
            {!isModel && input?.value !== undefined && <label className="tick sub"><input type="checkbox" checked={!!input.fixed} onChange={(e) => change({ value: input.value, fixed: e.target.checked })} /> fixed</label>}
            {isModel && (
              <>
                <select value={fedBy?.key ?? ""} aria-label={`${name} (model)`} onChange={(e) => (e.target.value === fedBy?.key ? undefined : e.target.value ? change({ model: e.target.value }) : change(null))}>
                  <option value="">(choose a model)</option>
                  {offered.map((m) => <option key={m.key} value={m.key}>{m.name}{outputOf(m) && outputOf(m) !== name ? ` (gives ${outputOf(m)})` : ""}</option>)}
                  {fedBy && !offered.includes(fedBy) && <option value={fedBy.key}>{fedBy.name}</option>}
                </select>
                {/* On every name (owner, 12 Dec): with none giving it, it says so and every model is offered. */}
                <label className="tick sub">
                  <input type="checkbox" checked={matching} onChange={(e) => setMatching(e.target.checked)} /> only ones giving {name}{matching && giving.length === 0 ? " (none do: showing all)" : ""}
                </label>
              </>
            )}
          </span>
        ) : (
          <span className="setup-shown">
            {fedBy ? <>{fedBy.name}<span className="sub"> · {input?.same ? "the same instance as another" : "below"}</span></> : input?.value !== undefined ? <><b>{input.value}</b>{input.fixed ? <span className="sub"> · fixed</span> : null}</> : <span className="sub">{placeholder}</span>}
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
