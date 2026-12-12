// A world's settings (owner, 12 Dec: "where can I configure some basic variables without attaching to models
// … feels like we're starting to need a settings tab"; "Cap/floor are just examples of variables that I'd
// want to be base available on a blank world"; "Anything that could go to world building to core settings
// should move into there (eg the default 1/256)"). Every world has them, new and existing: what isn't stored
// reads as the starting set.
//   - Variables: named values any model's formula can read without an input or a model feeding it (as t and
//     length are read). An event, template or package can still set its own value for one, as for any
//     input: each is read as an input of every model that reads it, defaulting to the world's value.
//   - How journeys are worked out: the slice used where neither the event nor its model sets one, and how
//     long a stretch may take before it's given up on (a rate that stays at 0).
// Shown on World → Settings. Build log "12 Dec: packages, event templates, and what's next", step 7.

import type { Item, Model, Sandbox } from "../items/items";
import { namesIn, readFormula } from "./formula";

export type WorldVariable = { name: string; value: string; about?: string };
export type WorldSettings = { variables: WorldVariable[]; slice: string; sliceBy: "time" | "distance"; giveUp: string };

// The starting set (cap and floor, the owner's examples; more to be agreed).
export const STARTING_VARIABLES: WorldVariable[] = [
  { name: "floor", value: "0", about: "a lowest value: max(floor, …) keeps a formula from going under it" },
  { name: "cap", value: "100", about: "a highest value: min(cap, …) keeps a formula from going over it" },
];
export const STARTING_SETTINGS: WorldSettings = { variables: STARTING_VARIABLES, slice: "1/256", sliceBy: "time", giveUp: "10000" };

function sandboxOf(items: Item[], world: string): Sandbox | undefined {
  return items.find((i): i is Sandbox => i.kind === "sandbox" && i.key === world);
}

// The world's settings: its own, else the starting set.
export function worldSettings(items: Item[], world: string): WorldSettings {
  const own = sandboxOf(items, world)?.settings;
  return {
    variables: own?.variables ?? STARTING_VARIABLES.map((v) => ({ ...v })),
    slice: own?.slice ?? STARTING_SETTINGS.slice,
    sliceBy: own?.sliceBy ?? STARTING_SETTINGS.sliceBy,
    giveUp: own?.giveUp ?? STARTING_SETTINGS.giveUp,
  };
}

// The world's settings changed (each saved whole, so the starting set becomes the world's own).
export function setWorldSettings(items: Item[], world: string, patch: Partial<WorldSettings>): Item[] {
  const next = { ...worldSettings(items, world), ...patch };
  return items.map((i) => (i.kind === "sandbox" && i.key === world ? { ...i, settings: next } : i));
}

// The names of the world's variables (usable in formulas: one word).
export function worldVariableNames(items: Item[], world: string): string[] {
  return worldSettings(items, world).variables.map((v) => v.name.trim()).filter((n) => /^[A-Za-z][A-Za-z0-9_]*$/.test(n));
}

// The names a model's formulas read.
function namesReadBy(model: Model): string[] {
  const texts = model.measure === "carried" ? [model.start, model.rate, model.waiting, model.arriving] : model.measure === "package" ? [] : [model.rate];
  return [...new Set(texts.flatMap((t) => {
    const read = t?.trim() ? readFormula(t) : {};
    return read.formula ? namesIn(read.formula) : [];
  }))];
}

// The items with each of the world's models reading the world's variables as inputs: every variable a
// formula reads that isn't its own input (or the value it carries) becomes one, defaulting to the world's
// value and marked as the world's. Only for working out; nothing here is stored.
export function withWorldVariables(items: Item[], world: string): Item[] {
  const vars = worldSettings(items, world).variables.filter((v) => /^[A-Za-z][A-Za-z0-9_]*$/.test(v.name.trim()));
  if (!vars.length) return items;
  return items.map((i) => {
    if (i.kind !== "model" || i.world !== world || i.measure === "package") return i;
    const read = namesReadBy(i);
    const own = new Set([...i.inputs.map((x) => x.name), ...(i.carries ? [i.carries.trim()] : [])]);
    const extra = vars.filter((v) => read.includes(v.name.trim()) && !own.has(v.name.trim())).map((v) => ({ name: v.name.trim(), default: v.value, about: v.about, fromWorld: true }));
    return extra.length ? { ...i, inputs: [...i.inputs, ...extra] } : i;
  });
}
