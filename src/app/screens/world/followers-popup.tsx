// When a package, template or model is saved changed (owner, 12 Dec: "it's either change all or keep all -
// can we have some configurability", as features and templates do elsewhere): each event, template and
// package following it (a plain model's: the events using it), listed, each with a choice: take the change
// keeping its own differences (the default), take it and drop them, or keep it as it was (detached; a plain
// model's events onto a copy of it as it was). One pop-up for all three (clean-up, 12 Dec; owner, "converge
// where possible"). Core: followersOf and applyChoices in src/world/event-layers.ts.
import { useState } from "react";
import type { Item } from "../../../items/items";
import type { AppData } from "../../app-data";
import { applyChoices, followersOf, hasDifferences, type Follower, type FollowerChoice } from "../../../world/event-layers";
import { itemOf } from "../../../world/lookups";

type Asking = { name: string; key: string; before: Item[]; followers: Follower[]; done: () => void };

const CHOICES: [FollowerChoice, string][] = [
  ["keep-differences", "Change, keep its own ◆"],
  ["exact", "Change, drop its own ◆"],
  ["as-it-was", "Keep as it was"],
];

function kindWords(f: Follower): string {
  return f.kind === "event" ? "Event" : f.kind === "event-template" ? "Template" : "Package";
}

// The pop-up, and `ask` to call at Save with the items from before the change; it resolves once answered.
export function useFollowersAsk(data: AppData) {
  const [asking, setAsking] = useState<Asking | null>(null);
  // `except`: a follower already dealt with (the event whose differences were copied up to the template).
  const ask = (name: string, key: string, before: Item[], now: Item[] = data.items, except?: string) =>
    new Promise<void>((done) => {
      const was = itemOf(before, key);
      const changed = itemOf(now, key);
      const followers = followersOf(before, key).filter((f) => f.key !== except);
      if (!followers.length || JSON.stringify(was) === JSON.stringify(changed)) return done();
      setAsking({ name, key, before, followers, done });
    });
  const popup = asking ? <FollowersPopup data={data} asking={asking} close={() => (asking.done(), setAsking(null))} /> : null;
  return { popup, ask };
}

function FollowersPopup({ data, asking, close }: { data: AppData; asking: Asking; close: () => void }) {
  const [choices, setChoices] = useState<Record<string, FollowerChoice>>({});
  const choiceOf = (key: string): FollowerChoice => choices[key] ?? "keep-differences";
  const setAll = (c: FollowerChoice) => setChoices(Object.fromEntries(asking.followers.map((f) => [f.key, c])));
  const apply = async () => {
    await data.setItems(applyChoices(asking.before, data.items, asking.key, Object.fromEntries(asking.followers.map((f) => [f.key, choiceOf(f.key)]))));
    close();
  };
  const n = asking.followers.length;
  return (
    <div className="popup-back">
      <div className="popup followers-popup" onClick={(e) => e.stopPropagation()}>
        <h3>{n} follow{n === 1 ? "s" : ""} {asking.name}</h3>
        <p className="sub">{asking.name} has changed. For each, choose what happens.</p>
        <div className="field">
          <span className="label">All</span>
          <select value="" onChange={(e) => e.target.value && setAll(e.target.value as FollowerChoice)}>
            <option value="">(set every one)</option>
            {CHOICES.map(([c, words]) => <option key={c} value={c}>{words}</option>)}
          </select>
        </div>
        <ul className="plain follower-rows">
          {asking.followers.map((f) => (
            <li key={f.key} className="field">
              <span className="label">{kindWords(f)}: {f.name}{hasDifferences(asking.before, f, asking.key) ? " ◆" : ""}</span>
              <select value={choiceOf(f.key)} aria-label={`What happens to ${f.name}`} onChange={(e) => setChoices({ ...choices, [f.key]: e.target.value as FollowerChoice })}>
                {CHOICES.map(([c, words]) => <option key={c} value={c}>{words}</option>)}
              </select>
            </li>
          ))}
        </ul>
        <p className="sub">◆ sets something of its own over {asking.name}. "Keep as it was" detaches it: it stops following {asking.name}, keeping how it worked out before this change.</p>
        <div className="buttons"><button onClick={apply}>Apply</button></div>
      </div>
    </div>
  );
}
