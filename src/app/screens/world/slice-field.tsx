// How finely a journey is worked out (owner, 12 Dec: "where do I see and change this 1/256 - can you put a
// setting on each model's card as well (alongside which variable is sliced)"). Engine: slicingFor in
// src/world/journeys.ts.
import { readSlice } from "../../../world/journeys";
import { TextBox } from "./text-box";

// A slice's size, and whether time or distance is sliced. On a model's card and an event's; blank: as above.
export function SliceField({ slice, by, above, set, hint }: { slice?: string; by?: "time" | "distance"; above: string; set: (p: { slice?: string; sliceBy?: "time" | "distance" }) => void; hint?: string }) {
  const bad = slice && readSlice(slice) === undefined;
  return (
    <div className="field slice-field">
      <span className="label">{slice || by ? "◆ " : ""}Worked out in slices of</span>
      <span>
        <TextBox className="field-box slice-size" value={slice ?? ""} placeholder={above} onSave={(v) => set({ slice: v || undefined, sliceBy: by })} />
        <select value={by ?? ""} aria-label="What's sliced" onChange={(e) => set({ slice, sliceBy: (e.target.value || undefined) as "time" | "distance" | undefined })}>
          <option value="">{slice ? "time" : "(as above)"}</option>
          <option value="time">a unit of time</option>
          <option value="distance">distance (the connector's measure)</option>
        </select>
        {bad && <span className="warn"> ⚠ write a number or a fraction, e.g. 1/64 or 0.5</span>}
        {hint && <span className="sub"> {hint} Smaller is finer and slower; whole units of time fall on a slice when it divides 1.</span>}
      </span>
    </div>
  );
}

