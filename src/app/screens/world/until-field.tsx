// "Waits until" beside a wait (owner, 20 Dec; build log "20 Dec: waits until, blocks, and conditions on what
// something is", point 1): a condition, written as in a model ("weariness < 2", "mod(t, 1) >= 0.25"); after
// any wait it waits on until the condition holds. The names it can read are to hand as in a model.
import { conditionNamesToHand } from "../../../world/model-lines";
import { plain } from "../../../world/formula";
import type { Until } from "../../../world/journeys";
import type { Item } from "../../../items/items";
import { FormulaBox } from "./formula-box";
import { Locked } from "./card-edit";

export function UntilField({ items, world, value, inherited, editing, onSave, until }: { items: Item[]; world: string; value?: string; inherited?: string; editing: boolean; onSave: (v: string | undefined) => void; until?: Until }) {
  return (
    <>
      <Locked editing={editing}>
        <div className="field">
          <span className="label">{value ? "◆ " : ""}Waits until</span>
          <FormulaBox className="field-box" value={value ?? ""} placeholder={inherited ? `${inherited} (its item type's)` : "no condition (weariness < 2, mod(t, 1) >= 0.25)"} names={conditionNamesToHand(items, world)} onSave={(v) => onSave(v.trim() || undefined)} />
        </div>
      </Locked>
      {until && <p className="sub">{untilWords(until)}</p>}
    </>
  );
}

// "Waited 0.25 until mod(t, 1) is at least 0.25"; "Never came: …".
export function untilWords(until: Until): string {
  if (!until.met) return `Waited until ${until.words}, which never came.`;
  return until.waited > 0 ? `Waited ${plain(until.waited)} more, until ${until.words}.` : `Already so: ${until.words}.`;
}
