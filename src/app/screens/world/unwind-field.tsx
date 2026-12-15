// How a whilst-here change to a running total is undone on leaving (owner, 15 Dec: "whether the reversal is
// based on the residual amount of the bump or not … I think it's a model flag"; "can it operate on the base
// … run the normal edit cascade down to the connector"). One choice, at each level: the running total's
// model, then the package, template or event, the network type or item type, the leg; the feature's field
// last. Blank: as the level above says.

export type Unwind = "left" | "given";
export const UNWIND_WORDS: Record<Unwind, string> = {
  left: "what's left of it (as if it never happened)",
  given: "the amount it gave",
};

export function UnwindField({ value, set, above, changed, revert }: { value?: Unwind; set: (v: Unwind | undefined) => void; above: string; changed?: boolean; revert?: () => void }) {
  return (
    <div className="field">
      <span className="label">{changed ? "◆ " : ""}Whilst-here changes undone by</span>
      <span>
        <select value={value ?? ""} aria-label="Whilst-here changes undone by" onChange={(e) => set((e.target.value || undefined) as Unwind | undefined)}>
          <option value="">{above}</option>
          <option value="left">{UNWIND_WORDS.left}</option>
          <option value="given">{UNWIND_WORDS.given}</option>
        </select>
        {changed && revert && <button className="link" onClick={revert}>Revert</button>}
        <span className="sub"> · a feature's change to a running total ticked "whilst here", on leaving</span>
      </span>
    </div>
  );
}
