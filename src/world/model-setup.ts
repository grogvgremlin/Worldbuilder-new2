// A model set up on a journey, or in a package (owner, 12 Dec): "I would prefer either the model or package
// gets selected (package layout - the top model should be the ultimate output, everything else is a
// feeder). That brings up the inputs box for the model … each input should have a box next to it (so
// weariness in speed slowed by should have a box) … a tick box for flat (input a state, defaults should be
// there in grey) or model, which brings up a drop down of models … if a model is selected as an input then
// open the model box for that and have the same process. If two inputs are the same model have the option
// to use independently or the same instance … a package should be able to prepopulate all of this info, and
// then allow the event to edit it."
//
// A slot: a model (by key), an id (its instance), and for each name it reads (its inputs, and the names its
// formulas read that aren't inputs: weariness) one of:
//   - a flat value (a number, for the whole trip; blank: found as before: the stretch, the network type, the
//     trip, the transport, what's moved, the connector, else its default);
//   - a model feeding it: a slot of its own, set up the same way; a carried model's value is carried along
//     (each instance its own), any other's formula is worked out there and then;
//   - the same instance as another slot (`same`: its id).
// A feeder whose output has another name is still read under the input's name (owner: "quietly mask the
// output name for this instance").
// Build log "12 Dec 2026: World — a journey's models set up as a tree".

import type { Item, Journey, Model, ModelSlot, SlotInput } from "../items/items";
import { namesIn, readFormula, workOut } from "./formula";
import { openModels, outputOf, variablesRead } from "./journey-models";

function modelOf(items: Item[], key: string | undefined): Model | undefined {
  return key ? items.find((i): i is Model => i.kind === "model" && i.key === key) : undefined;
}

// The names a slot's model takes: its inputs, then the names its formulas read that aren't (weariness).
export function namesTaken(model: Model): string[] {
  return [...new Set([...model.inputs.map((i) => i.name), ...variablesRead(model)])];
}

// Every slot in a set-up, by id (each instance once; `same` points at one of these).
export function slotsIn(top: ModelSlot | undefined): Map<string, ModelSlot> {
  const out = new Map<string, ModelSlot>();
  const walk = (s: ModelSlot) => {
    if (out.has(s.id)) return;
    out.set(s.id, s);
    for (const i of s.inputs ?? []) if (i.model) walk(i.model);
  };
  if (top) walk(top);
  return out;
}

// The slot feeding one input, following `same`.
export function feederOf(slots: Map<string, ModelSlot>, input: SlotInput | undefined): ModelSlot | undefined {
  if (!input) return undefined;
  return input.model ?? (input.same ? slots.get(input.same) : undefined);
}

// A new id, not used in the set-up.
export function newSlotId(top: ModelSlot | undefined, base = "m"): string {
  const used = slotsIn(top);
  let n = used.size + 1;
  while (used.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}

// The models a set-up uses, each once, the top first.
export function setupModels(items: Item[], top: ModelSlot | undefined): Model[] {
  return [...slotsIn(top).values()].map((s) => modelOf(items, s.model)).filter((m, n, all): m is Model => !!m && all.findIndex((x) => x?.key === m.key) === n);
}

// A package's set-up: its own if it has one; else its top model (its first that isn't carried or a wait),
// each name it reads fed by a model of the package that gives that name (one instance of each), and so on.
export function setupOfPackage(items: Item[], pkg: Model): ModelSlot | undefined {
  if (pkg.setup) return structuredClone(pkg.setup);
  const models = openModels(items, [pkg.key]);
  const top = models.find((m) => m.measure === "length" || m.measure === "places") ?? models.find((m) => m.measure !== "wait");
  return top ? setupFrom(top, (name) => models.find((m) => m !== top && m.measure !== "wait" && outputOf(m) === name)) : undefined;
}

// A set-up from a top model, each name it reads fed by `giver(name)` where there is one (one instance per
// model, shared), and so on down.
export function setupFrom(top: Model, giver: (name: string, reader: Model) => Model | undefined): ModelSlot {
  const made = new Map<string, ModelSlot>();
  let n = 0;
  const slot = (m: Model, path: string[]): ModelSlot => {
    const s: ModelSlot = { id: `m${++n}`, model: m.key };
    made.set(m.key, s);
    const inputs: SlotInput[] = [];
    for (const name of namesTaken(m)) {
      const g = giver(name, m);
      if (!g || path.includes(g.key)) continue;
      const already = made.get(g.key);
      inputs.push(already ? { name, same: already.id } : { name, model: slot(g, [...path, g.key]) });
    }
    if (inputs.length) s.inputs = inputs;
    return s;
  };
  return slot(top, [top.key]);
}

// --- Changing a set-up (each change gives a new tree) ---------------------------------------------------

// Changes one slot (by id) anywhere in the tree.
export function changeSlot(top: ModelSlot, id: string, change: (s: ModelSlot) => ModelSlot): ModelSlot {
  if (top.id === id) return change(top);
  if (!top.inputs) return top;
  return { ...top, inputs: top.inputs.map((i) => (i.model ? { ...i, model: changeSlot(i.model, id, change) } : i)) };
}

// Sets what one name of a slot reads: a flat value, a model (a new instance), the same instance as another
// slot, or nothing (found as before). A slot that the tree no longer reaches takes its `same`s with it:
// each one pointing at it becomes the instance (the first) or points at that.
export function setSlotInput(top: ModelSlot, id: string, name: string, to: { value?: string } | { model: string } | { same: string } | null): ModelSlot {
  const next = changeSlot(top, id, (s) => {
    const rest = (s.inputs ?? []).filter((i) => i.name !== name);
    const keep = (s.inputs ?? []).filter((i) => i.name === name);
    let input: SlotInput | undefined;
    if (to && "value" in to) input = to.value?.trim() ? { name, value: to.value.trim() } : undefined;
    else if (to && "model" in to) input = { name, model: { id: newSlotId(top), model: to.model } };
    else if (to && "same" in to) input = { name, same: to.same };
    const inputs = input ? [...rest, input] : rest;
    // In the order the names are read, as they were.
    const order = [...keep, ...(s.inputs ?? [])].map((i) => i.name);
    inputs.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
    const out: ModelSlot = { ...s };
    if (inputs.length) out.inputs = inputs;
    else delete out.inputs;
    return out;
  });
  return mendSames(top, next);
}

// After a feeder is taken out: any `same` pointing at a slot no longer in the tree is mended. The first
// such becomes a copy of the slot that went (so its set-up isn't lost); the rest point at it.
function mendSames(before: ModelSlot, after: ModelSlot): ModelSlot {
  const was = slotsIn(before);
  const now = slotsIn(after);
  const gone = [...was.keys()].filter((id) => !now.has(id));
  let out = after;
  for (const id of gone) {
    let moved: string | undefined;
    const fix = (s: ModelSlot): ModelSlot => {
      if (!s.inputs) return s;
      return {
        ...s,
        inputs: s.inputs.map((i) => {
          if (i.model) return { ...i, model: fix(i.model) };
          if (i.same !== id) return i;
          if (!moved) {
            moved = id;
            return { name: i.name, model: was.get(id)! };
          }
          return i;
        }),
      };
    };
    out = fix(out);
  }
  return out;
}

// --- Working it out --------------------------------------------------------------------------------------

export type FindInput = (input: Model["inputs"][number]) => { value: number } | undefined;
// What a formula is worked out with, beyond its inputs: t, and length (moving) or wait (at a place).
export type SlotContext = { find: FindInput; t: number; length?: number; wait?: number };

// What a slot's names come to from its set-up: flat values, and each feeder's value (a carried one's as
// carried, by its instance id; any other's formula worked out now). Names left to be found as before are
// left out.
export function slotValues(items: Item[], slots: Map<string, ModelSlot>, slot: ModelSlot, state: Record<string, number>, ctx: SlotContext, depth = 0): Record<string, number> {
  const out: Record<string, number> = {};
  if (depth > 12) return out; // a loop: stop
  for (const input of slot.inputs ?? []) {
    if (input.value !== undefined) {
      const n = Number(input.value);
      if (Number.isFinite(n)) out[input.name] = n;
      continue;
    }
    const feeder = feederOf(slots, input);
    const model = modelOf(items, feeder?.model);
    if (!feeder || !model) continue;
    if (model.measure === "carried") {
      if (state[feeder.id] !== undefined) out[input.name] = state[feeder.id];
      continue;
    }
    const v = slotResult(items, slots, feeder, model, state, ctx, depth + 1);
    if (v !== undefined) out[input.name] = v;
  }
  return out;
}

// A feeder's formula worked out now: its inputs found as before, its set-up over them.
function slotResult(items: Item[], slots: Map<string, ModelSlot>, slot: ModelSlot, model: Model, state: Record<string, number>, ctx: SlotContext, depth: number): number | undefined {
  const read = readFormula(model.rate);
  if (!read.formula) return undefined;
  const values: Record<string, number> = {};
  for (const input of model.inputs) {
    const found = ctx.find(input);
    if (found) values[input.name] = found.value;
  }
  const env = { ...values, ...slotValues(items, slots, slot, state, ctx, depth), t: ctx.t, length: ctx.length ?? 0, wait: ctx.wait ?? 0 };
  const missing = namesIn(read.formula).filter((n) => env[n as keyof typeof env] === undefined);
  if (missing.length) return undefined;
  const v = workOut(read.formula, env);
  return Number.isFinite(v) ? v : undefined;
}

// Whether a slot's set-up gives a name (a flat value or a feeder), so it needn't be found elsewhere.
export function slotGives(slots: Map<string, ModelSlot>, slot: ModelSlot | undefined, name: string): boolean {
  const input = slot?.inputs?.find((i) => i.name === name);
  return !!input && (input.value !== undefined || !!feederOf(slots, input));
}

// The journey's set-up: its own, if it has one.
export function journeySetup(journey: Journey): ModelSlot | undefined {
  return journey.setup;
}
