// Connect two world items (or several to one), ends first (owner, 26–28 Nov), on the Diagram and the item card.
// A then B, in the order they were tapped (Swap turns it round). The world's connections are offered
// (trees are Move inside, groups are Group: owner, 28 Nov): those whose ends fit first, those that fit
// only the other way round next (connecting turns them round), then the rest, greyed with the reason; a
// Warn-only misfit can still be picked, and is flagged. Or a new connection, made to fit these two.
// Design: spec/authoring/authoring-v2.md §1.1; design/world-structure.md §3. Core: src/world/links.ts.
import { useState } from "react";
import type { Item } from "../../../items/items";
import { joinPairs, newConnectionKindFor, offersFor, type Offer } from "../../../world/links";
import { thingsIn } from "../../../world/world";
import { directionOf } from "../../../world/kinds";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { whenMade } from "./pending";

export function JoinPopup({ data, nav, world, ends, apply, onClose }: { data: AppData; nav: Nav; world: string; ends: [string | string[], string]; apply: (items: Item[], link?: string) => Promise<void>; onClose: () => void }) {
  // Several dragged onto one (owner, 30 Nov: "connect both"): each of them to it, by the one kind picked.
  const froms = Array.isArray(ends[0]) ? ends[0] : [ends[0]];
  const [swapped, setSwapped] = useState(false);
  const pairs: [string, string][] = froms.map((f) => (swapped ? [ends[1], f] : [f, ends[1]]));
  const name = (key: string) => thingsIn(data.items, world).find((t) => t.key === key)?.name ?? key;
  const names = (keys: string[]) => keys.map(name).join(", ");
  const [fromText, toText] = swapped ? [name(ends[1]), names(froms)] : [names(froms), name(ends[1])];
  const offers = offersFor(data.items, world, pairs, true);
  const pick = async (offer: Offer) => {
    const result = joinPairs(data.items, world, pairs, offer.kind.key);
    if (result.links.length === 0) return alert(result.problems.join("\n"));
    await apply(result.items, result.links.length === 1 ? result.links[0] : undefined);
    if (result.problems.length) alert(`Not connected:\n${result.problems.join("\n")}`);
    onClose();
  };
  return (
    <div className="popup-back" onClick={onClose}>
      <div className="popup join-popup" onClick={(e) => e.stopPropagation()}>
        <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
        <h2>Connect{froms.length > 1 ? ` ${froms.length}` : ""}</h2>
        <p className="join-ends">
          <b>{fromText}</b> → <b>{toText}</b> <button className="link" onClick={() => setSwapped(!swapped)}>⇄ Swap</button>
        </p>
        <JoinChoices data={data} offers={offers} from={fromText} to={toText} onPick={pick} />
        <NewConnection data={data} nav={nav} world={world} from={pairs[0][0]} to={pairs[0][1]} pairs={pairs} onMade={onClose} />
      </div>
    </div>
  );
}

// The link kinds offered, as rows: each reads as a sentence ("Nuln in Averland"), with what joining
// also does, or why it can't.
function JoinChoices({ data, offers, from, to, onPick }: { data: AppData; offers: Offer[]; from: string; to: string; onPick: (offer: Offer) => void }) {
  if (offers.length === 0) return <p className="sub">No network types yet: make one below, or under Kinds → Network types.</p>;
  return (
    <ul className="list join-choices">
      {offers.map((o) => {
        const [a, b] = o.fits === "reversed" ? [to, from] : [from, to];
        const sub = [o.fits === "reversed" ? "turned round to fit" : "", o.note ?? "", o.fits === "no" || !o.canPick ? o.why ?? "" : ""].filter(Boolean).join(" · ");
        return (
          <li key={o.kind.key} className={o.canPick ? (o.fits === "no" ? "warn-choice" : "") : "greyed"}>
            <button disabled={!o.canPick} onClick={() => onPick(o)}>
              <span className="title">{a} <b>{o.kind.name}</b> {b}{o.fits === "no" && o.canPick ? " ⚠" : ""}</span>
              <span className="sub">{[kindWord(data.items, o), sub].filter(Boolean).join(" · ")}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function kindWord(items: Item[], o: Offer): string {
  if (o.kind.hierarchy === "one parent") return "tree";
  if (o.kind.hierarchy === "several parents") return "group";
  return directionOf(items, o.kind.key) === "both ways" ? "network type, both ways" : "network type, one way";
}

// A new network type for these two (owner, 28 Nov: create goes through the card, pre-filled): its card
// opens with its ends taken from the two items' kinds; once named, the two are connected by it.
function NewConnection({ data, nav, world, from, to, pairs, onMade }: { data: AppData; nav: Nav; world: string; from: string; to: string; pairs?: [string, string][]; onMade?: () => void }) {
  const open = () => {
    const { key: _k, name: _n, ...draft } = newConnectionKindFor(data.items, world, "new", from, to);
    const all = pairs ?? [[from, to]];
    const token = whenMade((items, key) => joinPairs(items, world, all, key).items);
    onMade?.();
    nav.open({ name: "new-kind", world, what: "none", token, draft });
  };
  return (
    <div className="buttons">
      <button onClick={open}>+ A new network type for these two…</button>
    </div>
  );
}
