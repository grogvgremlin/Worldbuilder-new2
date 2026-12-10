// On an item's or an item template's card, a Journeys fold (owner, 10 Dec: "items should have a box which
// is 'Transport Type' … a 'can move' option"): whether it can be chosen as what moves, and what it is as a
// transport. An item reads its templates' unless it says otherwise. Core: src/world/movers.ts.
import type { Thing, ThingKind } from "../../../items/items";
import { canMove, templateCanMove, templateTransportType, transportTypeOf, transportTypesIn } from "../../../world/movers";
import { kindLine } from "../../../world/kinds";
import type { AppData } from "../../app-data";
import { CardFold } from "./card-fold";
import { TextBox } from "./text-box";

export function JourneysFold({ data, holder, editing, change }: { data: AppData; holder: Thing | ThingKind; editing: boolean; change: (patch: { canMove?: boolean; transportType?: string }) => void }) {
  const isKind = holder.kind === "thing-kind";
  // What it would be without its own say: its templates' (an item), or its parents' (a template).
  const above = isKind ? (holder.flavourOf ? kindLine(data.items, holder.world, holder.flavourOf) : []) : holder.kinds.flatMap((k) => kindLine(data.items, holder.world, k));
  const movesAbove = above.find((k) => k.canMove !== undefined)?.canMove ?? false;
  const typeAbove = above.find((k) => k.transportType?.trim())?.transportType?.trim() ?? "";
  const moves = isKind ? (templateCanMove(data.items, holder) ?? false) : canMove(data.items, holder);
  const type = isKind ? templateTransportType(data.items, holder) : transportTypeOf(data.items, holder);
  const word = isKind ? "its parent" : "its template";
  const says = [moves ? "can move" : "", type ? `transport: ${type}` : ""].filter(Boolean).join(" · ");
  const listId = `transport-types-${holder.key}`;
  return (
    <CardFold card={isKind ? "thing-kind" : "item"} id="journeys" title={`Journeys${says ? ` · ${says}` : ""}`} locked={!editing}>
      <div className="field">
        <span className="label">{holder.canMove !== undefined ? "◆ " : ""}Can move</span>
        <select value={holder.canMove === undefined ? "" : holder.canMove ? "yes" : "no"} onChange={(e) => change({ canMove: e.target.value === "" ? undefined : e.target.value === "yes" })}>
          <option value="">{above.length ? `As ${word} (${movesAbove ? "yes" : "no"})` : "No"}</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select>
      </div>
      <div className="field">
        <span className="label">{holder.transportType?.trim() ? "◆ " : ""}Transport type</span>
        <TextBox className="field-box" list={listId} value={holder.transportType ?? ""} placeholder={typeAbove ? `${typeAbove} (as ${word})` : "e.g. Cart, Barge"} onSave={(v) => change({ transportType: v.trim() || undefined })} />
        <datalist id={listId}>{transportTypesIn(data.items, holder.world).map((t) => <option key={t} value={t} />)}</datalist>
      </div>
      <p className="sub">Those that can move are listed first under What moves on a journey; those with a transport type, first under Transport (blank: not a transport).{isKind ? " Its items and flavours take these unless they say otherwise." : ""}</p>
    </CardFold>
  );
}
