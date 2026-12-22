// A bare Only(A|B) on an option or a magic item (sweep G26): who may take it, by name. Met when the
// unit (or bearer) is one of these by any of:
//   its name                    Only(Duke|Baron)
//   a special rule it has       Only(Wizard)
//   its troop type              Only(Heavy Cavalry)
//   a role it holds             Only(General)
//   a label word of the game    Only(Mounted): the game's `label words` say Mounted = carries
//                               something labelled Mount ("Warhorse~Mount", in its kit or an option taken)
// The bracketed form, Only([filter]), is the units filter (src/lists/unit-filter.ts) and isn't read here.
// Counted forms (Only(1 per Wizard)) are limits on the army, read in src/lists/magic-items.ts.
//
// Pure.

import { matchName } from "../items/keys";
import type { Term } from "../items/items";

// What a unit is, for a bare Only(...).
export type Holder = { name: string; rules: string[]; troopType?: string; roles?: string[]; labels?: string[] };

// The game's label words: { Mounted: "Mount" }.
export type LabelWords = Record<string, string>;

// The names in a bare Only(A|B), or null when it isn't one (bracketed, or counted).
export function bareNames(detail: string | undefined): string[] | null {
  const text = (detail ?? "").trim();
  if (text === "" || /^\[.*\]$/.test(text) || /^\d+\s*(-\s*\d+\s*)?per\b/i.test(text)) return null;
  return text.split(/[|,]/).map((n) => n.trim()).filter(Boolean);
}

// Does the holder meet one of the names?
export function meetsOneOf(names: string[], holder: Holder, words: LabelWords = {}): boolean {
  const own = [holder.name, ...holder.rules, holder.troopType ?? "", ...(holder.roles ?? [])].map(matchName);
  const labels = (holder.labels ?? []).map(matchName);
  return names.some((n) => {
    const wanted = matchName(n);
    if (own.includes(wanted)) return true;
    const label = labelFor(n, words);
    return label !== null && labels.includes(matchName(label));
  });
}

// The label a word stands for (Mounted -> Mount), or null.
function labelFor(word: string, words: LabelWords): string | null {
  const found = Object.entries(words).find(([w]) => matchName(w) === matchName(word));
  return found ? found[1] : null;
}

// The labels a unit carries: from its kit ("Barded Warhorse~Mount") and the options taken.
export function labelsCarried(kit: Term[], taken: { as?: string }[]): string[] {
  return [...kit, ...taken].map((t) => t.as).filter((a): a is string => !!a);
}
