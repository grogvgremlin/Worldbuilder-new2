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

import type { Item, Journey, Model, ModelInput, ModelSlot, SlotInput } from "../items/items";
import { namesIn, readFormula, workOut } from "./formula";
import { openModels, outputOf, variablesRead, isTravelModel } from "./journey-models";
import { topParent } from "./event-layers";
import { modelOf } from "./lookups";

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
function newSlotId(top: ModelSlot | undefined, base = "m"): string {
  const used = slotsIn(top);
  let n = used.size + 1;
  while (used.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}

// The models a set-up uses, each once, the top first.
export function setupModels(items: Item[], top: ModelSlot | undefined): Model[] {
  const found = [...slotsIn(top).values()].map((s) => modelOf(items, s.model)).filter((m): m is Model => !!m);
  return [...new Map(found.map((m) => [m.key, m])).values()];
}

// A package's set-up worked out from its models: its top model (its first that isn't carried or a wait),
// each name it reads fed by a model of the package that gives that name (one instance of each), and so on.
export function setupOfPackage(items: Item[], pkg: Model): ModelSlot | undefined {
  const models = openModels(items, [pkg.key]);
  const top = models.find(isTravelModel) ?? models.find((m) => m.measure !== "wait");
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
function changeSlot(top: ModelSlot, id: string, change: (s: ModelSlot) => ModelSlot): ModelSlot {
  if (top.id === id) return change(top);
  if (!top.inputs) return top;
  return { ...top, inputs: top.inputs.map((i) => (i.model ? { ...i, model: changeSlot(i.model, id, change) } : i)) };
}

// Sets what one name of a slot reads: a flat value, a model (a new instance), the same instance as another
// slot, or nothing (found as before). A slot that the tree no longer reaches takes its `same`s with it:
// each one pointing at it becomes the instance (the first) or points at that.
// `fixed` with a value: no modifier changes it (owner, 13 Dec).
export function setSlotInput(top: ModelSlot, id: string, name: string, to: { value?: string; fixed?: boolean } | { model: string } | { same: string } | null): ModelSlot {
  const next = changeSlot(top, id, (s) => {
    const rest = (s.inputs ?? []).filter((i) => i.name !== name);
    const keep = (s.inputs ?? []).filter((i) => i.name === name);
    let input: SlotInput | undefined;
    // Nothing: kept as { name }, "found on the way" by choice, so a later model change doesn't wire it.
    if (to && "value" in to) input = to.value?.trim() ? { name, value: to.value.trim(), ...(to.fixed ? { fixed: true } : {}) } : { name };
    else if (to && "model" in to) input = { name, model: { id: newSlotId(top), model: to.model } };
    else if (to && "same" in to) input = { name, same: to.same };
    else input = { name };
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

type FindInput = (input: Model["inputs"][number]) => { value: number; rework?: (since: number, along: number, state: Record<string, number>) => number | undefined } | undefined;
// What a formula is worked out with, beyond its inputs: t, and length (moving) or wait (at a place).
// `adjust`: what a feeder gives, adjusted by the modifiers where it's read (owner, 13 Dec: "a modelled input
// calcd then adj"); `flat`: a flat value, with them (hand-set values are adjusted too, unless Fixed).
// `since`, `along`, `carried`: how far along a stretch, and the running values, for a value read part way
// (owner, 13 Dec: changes per time or distance, and what persists). `gave`: where each feeder's value is
// kept by its own output name too, for a running total to read (owner, 15 Dec: "any output by its own name").
export type SlotContext = { find: FindInput; t: number; length?: number; wait?: number; adjust?: (model: Model, value: number) => number; flat?: (input: ModelInput, value: number, fixed?: boolean) => number; since?: number; along?: number; carried?: Record<string, number>; gave?: Record<string, number>; answers?: Record<string, number> }; // answers: what it is (what-it-is.ts)

// What a slot's names come to from its set-up: flat values, and each feeder's value (a carried one's as
// carried, by its instance id; any other's formula worked out now). Names left to be found as before are
// left out.
export function slotValues(items: Item[], slots: Map<string, ModelSlot>, slot: ModelSlot, state: Record<string, number>, ctx: SlotContext, depth = 0): Record<string, number> {
  const out: Record<string, number> = {};
  if (depth > 12) return out; // a loop: stop
  for (const input of slot.inputs ?? []) {
    if (input.value !== undefined) {
      const n = Number(input.value);
      const read = modelOf(items, slot.model)?.inputs.find((i) => i.name === input.name) ?? { name: input.name };
      if (Number.isFinite(n)) out[input.name] = ctx.flat ? ctx.flat(read, n, input.fixed) : n;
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
    const gives = outputOf(model);
    if (v !== undefined && ctx.gave && gives) ctx.gave[gives] = v;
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
    if (found) values[input.name] = found.rework?.(ctx.since ?? 0, ctx.along ?? 0, ctx.carried ?? {}) ?? found.value;
  }
  const env = { ...ctx.answers, ...values, ...slotValues(items, slots, slot, state, ctx, depth), t: ctx.t, length: ctx.length ?? 0, wait: ctx.wait ?? 0 };
  const missing = namesIn(read.formula).filter((n) => env[n as keyof typeof env] === undefined);
  if (missing.length) return undefined;
  const v = workOut(read.formula, env);
  if (!Number.isFinite(v)) return undefined;
  return ctx.adjust ? ctx.adjust(model, v) : v;
}

// Whether a slot's set-up gives a name (a flat value or a feeder), so it needn't be found elsewhere.
export function slotGives(slots: Map<string, ModelSlot>, slot: ModelSlot | undefined, name: string): boolean {
  const input = slot?.inputs?.find((i) => i.name === name);
  return !!input && (input.value !== undefined || !!feederOf(slots, input));
}

// A set-up brought up to date with its models (owner, 12 Dec: "if I make a change to a model it also seems
// like I have to reset every event"): a name a model reads now that its slot doesn't set (a new input, or a
// formula that reads another value) is fed by a model in `pool` giving that name, as choosing the model
// would have done. A name set to be found on the way ({ name } alone) is left so; what's set stays.
export function mendSetup(items: Item[], top: ModelSlot, pool: Model[]): ModelSlot {
  const byModel = new Map<string, string>(); // model key → its first slot's id
  for (const s of slotsIn(top).values()) if (!byModel.has(s.model)) byModel.set(s.model, s.id);
  let ids = slotsIn(top).size + 1;
  const freshId = () => {
    let id = `m${ids++}`;
    while (slotsIn(top).has(id)) id = `m${ids++}`;
    return id;
  };
  const mend = (slot: ModelSlot, path: string[]): ModelSlot => {
    const model = modelOf(items, slot.model);
    if (!model || path.length > 12) return slot;
    const inputs = (slot.inputs ?? []).map((i) => (i.model ? { ...i, model: mend(i.model, [...path, i.model.model]) } : i));
    for (const name of namesTaken(model)) {
      if (inputs.some((i) => i.name === name)) continue;
      const giver = pool.find((m) => m.key !== model.key && !path.includes(m.key) && m.measure !== "wait" && m.measure !== "package" && outputOf(m) === name);
      if (!giver) continue;
      const already = byModel.get(giver.key);
      if (already) inputs.push({ name, same: already });
      else {
        const fresh: ModelSlot = { id: freshId(), model: giver.key };
        byModel.set(giver.key, fresh.id);
        inputs.push({ name, model: mend(fresh, [...path, giver.key]) });
      }
    }
    return inputs.length ? { ...slot, inputs } : slot;
  };
  return mend(top, [top.model]);
}

// --- Following a model or package, with differences (owner, 12 Dec: the 5 Dec rule, "follow with
// differences, or detach", for set-ups too) ------------------------------------------------------------

type SetupDiff = NonNullable<Journey["setupDiffs"]>[number];

// What a journey's set-up follows: the package or model it was set up from (an older journey: its top model).
export function setupOrigin(items: Item[], journey: Journey): Model | undefined {
  return modelOf(items, journey.setupFrom ?? journey.setup?.model);
}

function poolFor(items: Item[], journey: Journey, extra: string[] = []): Model[] {
  return openModels(items, [...(journey.models ?? []), ...extra]);
}

// The set-up as what it follows gives it now, brought up to date with its models: a package's or a
// template's top box (event-layers.ts: as worked out there, with its own differences), else a plain model.
export function followedSetup(items: Item[], journey: Journey, depth = 0): ModelSlot | undefined {
  const parent = topParent(items, journey);
  if (parent) return depth > 8 ? undefined : journeyLiveSetup(items, parent.journey, depth + 1);
  const origin = setupOrigin(items, journey);
  if (!origin) return undefined;
  const base = origin.measure === "package" ? setupOfPackage(items, origin) : { id: "m1", model: origin.key };
  return base ? mendSetup(items, base, poolFor(items, journey, [origin.key, ...setupModels(items, base).map((m) => m.key)])) : undefined;
}

// One name's setting, for comparing: {name} alone and nothing are the same.
function sameInput(a: SlotInput | undefined, b: SlotInput | undefined): boolean {
  const plain = (i: SlotInput | undefined) => (i && (i.value !== undefined || i.same || i.model) ? i : undefined);
  const x = plain(a), y = plain(b);
  if (!x || !y) return !x && !y;
  return x.value === y.value && x.same === y.same && x.model?.id === y.model?.id && x.model?.model === y.model?.model;
}

// Where `own` differs from `base`, name by name, slot by slot (by slot id). `onlySet`: a name `own` leaves
// unset isn't a difference (a journey from before, whose blanks meant "as it came", not "found on the way").
export function diffsBetween(base: ModelSlot, own: ModelSlot, onlySet = false): SetupDiff[] {
  const baseSlots = slotsIn(base);
  const out: SetupDiff[] = [];
  const walk = (slot: ModelSlot) => {
    const b = baseSlots.get(slot.id);
    const names = [...new Set([...(slot.inputs ?? []).map((i) => i.name), ...(b?.inputs ?? []).map((i) => i.name)])];
    for (const name of names) {
      const mine = slot.inputs?.find((i) => i.name === name);
      const theirs = b?.inputs?.find((i) => i.name === name);
      if (b && b.model === slot.model && sameInput(mine, theirs)) {
        if (mine?.model) walk(mine.model);
      } else if (onlySet && !(mine && (mine.value !== undefined || mine.same || mine.model))) {
        continue;
      } else if (!b || b.model === slot.model) out.push({ slot: slot.id, name, input: mine ?? { name } });
    }
  };
  walk(own);
  return out;
}

// The followed set-up with the journey's differences on it; a difference whose slot is gone is `stranded`.
export function withDiffs(base: ModelSlot, diffs: SetupDiff[]): { setup: ModelSlot; stranded: SetupDiff[] } {
  let setup = base;
  const stranded: SetupDiff[] = [];
  for (const d of diffs) {
    if (!slotsIn(setup).has(d.slot)) {
      stranded.push(d);
      continue;
    }
    setup = changeSlot(setup, d.slot, (s) => {
      const inputs = (s.inputs ?? []).filter((i) => i.name !== d.name);
      const at = (s.inputs ?? []).findIndex((i) => i.name === d.name);
      inputs.splice(at < 0 ? inputs.length : at, 0, d.input);
      return { ...s, inputs };
    });
  }
  return { setup, stranded };
}

// Whether the journey follows its model or package (the default); false once detached.
export function follows(journey: Journey): boolean {
  return journey.setupFollows !== false;
}

// The journey's differences from what it follows: its own list, or (a journey from before) its whole
// set-up read as differences, so it follows from now on keeping what was set.
export function journeyDiffs(items: Item[], journey: Journey, depth = 0): SetupDiff[] {
  if (journey.setupDiffs) return journey.setupDiffs;
  const base = followedSetup(items, journey, depth);
  return base && journey.setup ? diffsBetween(base, journey.setup, true) : [];
}

// The set-up a journey works with: followed with its differences, or (detached) its own; either brought
// up to date with its models.
export function journeyLiveSetup(items: Item[], journey: Journey, depth = 0): ModelSlot | undefined {
  if (!follows(journey)) return journey.setup ? mendSetup(items, journey.setup, poolFor(items, journey, setupModels(items, journey.setup).map((m) => m.key))) : undefined;
  const base = followedSetup(items, journey, depth);
  if (!base) return journey.setup;
  const { setup } = withDiffs(base, journeyDiffs(items, journey, depth));
  return mendSetup(items, setup, poolFor(items, journey, setupModels(items, setup).map((m) => m.key)));
}

// A stretch's or network type's own set-up, brought up to date with its models.
// A name it reads that it leaves unset is fed as the journey's own set-up feeds it first (owner, 12 Dec: a
// weariness model chosen on the journey didn't reach a stretch or network type with a set-up of its own, so
// those stretches said nothing gives weariness "even when a model is selected").
export function levelLiveSetup(items: Item[], journey: Journey, own: ModelSlot): ModelSlot {
  const journeys = setupModels(items, journeyLiveSetup(items, journey)).map((m) => m.key);
  return mendSetup(items, own, openModels(items, [...new Set([...journeys, ...(journey.models ?? []), ...setupModels(items, own).map((m) => m.key)])]));
}
