// A model's formula as one line, its output named first (owner, 12 Dec: "The hardcode values are
// confusing - 'How fast' shouldn't really be there. I feel like the output variable should be named at the
// start of the line and parsed via an ="): "pace = max(lowest, speed - slowing * weariness)".
// And the names a formula can use, for the side bar and the autocomplete at the cursor (owner, 12 Dec:
// "possible inputs being inputs and output variables that are used in other models").
// Build log "12 Dec 2026: World — a model's formula line, its names to hand".

import { worldSettings } from "./world-settings";
import type { Item, Model } from "../items/items";
import { BUILT_IN, modelsIn } from "./models";
import { carriedNamesIn } from "./carried";
import { amountName, outputOf } from "./journey-models";
import { fieldVariablesIn } from "./field-variables";
import { rememberedFor } from "./lookups";

const WORD = /^[A-Za-z_][A-Za-z0-9_]*$/;

// "pace = speed * 2" → pace, "speed * 2". The first "=" outside brackets that isn't part of <=, >=, ==
// or != splits it (so "if(w = 3, 1, 2)" is all formula: owner, 15 Dec, conditions); none: all formula, the
// output as it was. A name that isn't one plain word is a problem.
export function readLine(text: string): { output?: string; formula: string; problem?: string } {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    if (text[i] === ")") depth--;
    if (text[i] !== "=" || depth > 0) continue;
    const before = text[i - 1];
    const after = text[i + 1];
    if (before === "<" || before === ">" || before === "!" || before === "=" || after === "=") continue;
    const output = text.slice(0, i).trim();
    const formula = text.slice(i + 1).trim();
    if (!output) return { formula };
    if (!WORD.test(output)) return { output, formula, problem: `"${output}" isn't one word: name what it gives with letters, digits and _ (pace, speed_on_mud).` };
    return { output, formula };
  }
  return { formula: text.trim() };
}

export function writeLine(model: Model): string {
  const out = outputOf(model);
  return out ? `${out} = ${model.rate}` : model.rate;
}

export type NameToHand = { name: string; note: string; group: "Its inputs" | "Built in" | "World settings" | "Running totals" | "Other models' inputs" | "Other models give" | "Fields feed" };

// The names a model's formula can read, and others it might want, in groups: its inputs; t, length (and
// for a carried model wait and itself); the running totals (any model reads them); the inputs other
// models name (to use the same name, so one value on the journey feeds both); what other models give
// (said so: only a running total is read by another model).
export function namesToHand(items: Item[], world: string, model: Model): NameToHand[] {
  const out: NameToHand[] = [];
  const add = (n: NameToHand) => n.name && !out.some((o) => o.name === n.name) && out.push(n);
  for (const i of model.inputs) add({ name: i.name, note: i.about ?? (i.default ? `default ${i.default}` : "an input"), group: "Its inputs" });
  // A rate of another field (owner, 14 Dec: "how would one know this?"): the leg's amount, by its own name.
  const amount = amountName(model);
  if (amount && amount !== "length") add({ name: amount, note: "the amount this leg covers (what it's a rate of)", group: "Built in" });
  for (const b of BUILT_IN) add({ name: b.name, note: b.about, group: "Built in" });
  // What something is (owner, 20 Dec): written "traveller is Dwarf", a name with spaces in quotes.
  add({ name: "traveller", note: "traveller is Dwarf: what moves is that item, or that template (or one below it)", group: "Built in" });
  add({ name: "transport", note: "transport is Cart: what carries it on this leg", group: "Built in" });
  add({ name: "here", note: "here is Town: the place it's at (on the move: the place crossed, else the connector)", group: "Built in" });
  // The world's variables (World → Settings): read without an input.
  for (const v of worldSettings(items, world).variables) add({ name: v.name, note: `${v.value}${v.about ? `: ${v.about}` : ""} (the world's settings)`, group: "World settings" });
  if (model.measure === "carried") {
    add({ name: "wait", note: "how long the stop is (waiting)", group: "Built in" });
    if (model.carries?.trim()) add({ name: model.carries.trim(), note: "itself, as it stood", group: "Built in" });
  }
  const others = modelsIn(items, world).filter((m) => m.key !== model.key && m.measure !== "package");
  for (const name of carriedNamesIn(items, world)) {
    const by = others.filter((m) => m.measure === "carried" && m.carries?.trim() === name).map((m) => m.name);
    add({ name, note: `carried${by.length ? `, by ${by.join(", ")}` : ""}`, group: "Running totals" });
  }
  for (const m of others) for (const i of m.inputs) add({ name: i.name, note: `an input of ${m.name}${i.about ? `: ${i.about}` : ""}`, group: "Other models' inputs" });
  for (const m of others) {
    const o = outputOf(m);
    if (o) add({ name: o, note: `given by ${m.name} (read by the journey, not by other models)`, group: "Other models give" });
  }
  // Variables typed on fields (owner, 13 Dec: "added to whatever list is used by formulae").
  for (const v of fieldVariablesIn(items, world)) add({ name: v.name, note: `on ${v.fields.join(", ")} (${v.where.slice(0, 3).join(", ")}${v.where.length > 3 ? " …" : ""})`, group: "Fields feed" });
  return out;
}

// The names a condition written beside a wait can read (owner, 20 Dec: "waits until"): t, wait, what
// something is, the running totals, the world's variables and the variables on fields (a place's own).
export function conditionNamesToHand(items: Item[], world: string): NameToHand[] {
  const out: NameToHand[] = [];
  const add = (n: NameToHand) => n.name && !out.some((o) => o.name === n.name) && out.push(n);
  add({ name: "t", note: "time since setting off (mod(t, 1) >= 0.25: a quarter into the unit, dawn)", group: "Built in" });
  add({ name: "wait", note: "how long it's waited there so far", group: "Built in" });
  add({ name: "traveller", note: "traveller is Dwarf: what moves is that item, or that template (or one below it)", group: "Built in" });
  add({ name: "transport", note: "transport is Cart: what carries it", group: "Built in" });
  add({ name: "here", note: "here is Town: the place it's at", group: "Built in" });
  for (const name of carriedNamesIn(items, world)) add({ name, note: "a running total, as it stands", group: "Running totals" });
  for (const v of worldSettings(items, world).variables) add({ name: v.name, note: `${v.value} (the world's settings)`, group: "World settings" });
  for (const v of fieldVariablesIn(items, world)) add({ name: v.name, note: `on ${v.fields.join(", ")}`, group: "Fields feed" });
  return out;
}

// The names a field's variable can be (owner, 13 Dec: "autocomplete on that should bring up the model
// variables"): every model's inputs and what each gives, the running totals, the world's variables and the
// variables already on fields, each once.
export function variableNames(items: Item[], world: string): { label: string; note: string }[] {
  return rememberedFor(items, `variable names|${world}`, () => {
    const out: { label: string; note: string }[] = [];
    const add = (label: string, note: string) => label && !out.some((o) => o.label.toLowerCase() === label.toLowerCase()) && out.push({ label, note });
    const models = modelsIn(items, world).filter((m) => m.measure !== "package");
    for (const m of models) for (const i of m.inputs) add(i.name, `an input of ${m.name}`);
    for (const m of models) add(outputOf(m), `given by ${m.name}`);
    for (const v of worldSettings(items, world).variables) add(v.name, "the world's settings");
    for (const v of fieldVariablesIn(items, world)) add(v.name, `on ${v.fields.join(", ")}`);
    return out.sort((a, b) => a.label.localeCompare(b.label));
  });
}

// The name being typed at the cursor, if any: where it starts and what's typed.
export function nameAt(text: string, at: number): { from: number; to: number; typed: string } | undefined {
  const m = text.slice(0, at).match(/[A-Za-z_][A-Za-z0-9_]*$/);
  return m ? { from: at - m[0].length, to: nameEnd(text, at), typed: m[0] } : undefined;
}

// Where the name at the cursor ends: a name picked replaces all of it (owner, 12 Dec: "otherwise you end
// up with speedspeed").
export function nameEnd(text: string, at: number): number {
  return at + (text.slice(at).match(/^[A-Za-z0-9_]*/)?.[0].length ?? 0);
}
