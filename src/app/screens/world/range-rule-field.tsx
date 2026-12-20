// How the traveller chooses within its ranges (ranges.ts, owner 20 Dec): as fast as it can, or no faster
// than it needs. On the event card and the event template's card.
import type { Item, Journey } from "../../../items/items";
import { plain } from "../../../world/formula";
import { journeyHasRanges, travellerRanges, type RangeRule } from "../../../world/ranges";
import { Segments } from "./segments";

// Where what moves has values written as ranges ("speed 5-10", owner 20 Dec): how it chooses within them.
// `template`: on an event template's card it's always offered (owner, 20 Dec: "Add it to the template card
// too"), since each event may choose what moves.
export function RangeRuleField({ items, journey, editing, set, template }: { items: Item[]; journey: Journey; editing: boolean; set: (rule: RangeRule | undefined) => void; template?: boolean }) {
  const ranges = travellerRanges(items, journey.what).map((r) => `${r.field} ${plain(r.range[0])}–${plain(r.range[1])}`);
  if (journeyHasRanges(journey)) ranges.push("values set on the journey");
  if (!ranges.length && !template) return null;
  const rule = journey.rangeRule ?? "fastest";
  const words: Record<RangeRule, string> = { fastest: "Fastest", needed: "As needed" };
  return (
    <>
      <div className="field">
        <span className="label">Within its ranges</span>
        {editing ? <Segments<RangeRule> label="Within its ranges" value={rule} options={[["fastest", words.fastest], ["needed", words.needed]]} onChange={(v) => set(v)} /> : <span>{words[rule]}</span>}
      </div>
      <p className="sub">{ranges.length ? `${ranges.join(" · ")}: ` : "Where what moves, or a value set on the journey, is a range: "}{rule === "needed" ? "no faster than it needs, the slowest that still arrives no later" : "as fast as it can"}.</p>
    </>
  );
}
