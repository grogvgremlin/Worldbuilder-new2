// The same settings, in the same form, at every level of a journey (owner, 12 Dec: "Each connector should
// be able to set the model like at the top level … can we make sure each layer and sub division gets the
// appropriate options with the same format? Each transport options should also get the same treatment as
// the top level. On the in line links, only have them where they're actually applicable - if it's 'as
// journey' or 'as network' etc. then just leave it out").
// - LevelModel: a model or package and its set-up box, as on the journey; shown as the level above has it
//   until something is changed here (then it's this level's own: ◆, and "As …" goes back).
// - SplitChoice: split connectors at what sits on them: as the level above, yes or no.
// Engine: src/world/carried.ts levelWiring, journeys.ts splitsAt.
import type { Item, Model, ModelSlot } from "../../../items/items";
import type { Nav } from "../../App";
import { outputOf, isTravelModel } from "../../../world/journey-models";
import { setupFrom, setupModels, setupOfPackage } from "../../../world/model-setup";
import { modelsIn } from "../../../world/models";
import { SetupBox } from "./setup-box";
import { Locked } from "./card-edit";
import { sortedByName } from "../../../world/world";

export function LevelModel({ items, nav, world, own, above, aboveWord, set, editing, hint }: {
  items: Item[]; nav: Nav; world: string;
  own: ModelSlot | undefined; // this level's own set-up
  above: ModelSlot | undefined; // the level above's (what's used here until changed)
  aboveWord: string; // "the journey", "its network type"
  set: (setup: ModelSlot | undefined) => void; editing: boolean; hint?: (name: string) => string | undefined;
}) {
  const all = sortedByName(modelsIn(items, world));
  const tops = all.filter((m) => isTravelModel(m) || m.measure === "package");
  const feeders = all.filter((m) => m.measure !== "package");
  const shown = own ?? above;
  const nameOf = (key: string | undefined) => all.find((m) => m.key === key)?.name;
  const choose = (key: string) => {
    const m = all.find((x) => x.key === key);
    if (!m) return set(undefined);
    const before = shown ? setupModels(items, shown) : [];
    set(m.measure === "package" ? setupOfPackage(items, m) : setupFrom(m, (name) => before.find((x: Model) => x.key !== m.key && outputOf(x) === name)));
  };
  return (
    <>
      <div className="field">
        <span className="label">{own ? "◆ " : ""}Model</span>
        <Locked editing={editing}>
          <select value={own ? own.model : ""} onChange={(e) => choose(e.target.value)}>
            <option value="">(as {aboveWord}{above ? `: ${nameOf(above.model) ?? "?"}` : ""})</option>
            {tops.map((m) => <option key={m.key} value={m.key}>{m.name}{m.measure === "package" ? " (package)" : ""}</option>)}
          </select>
        </Locked>
      </div>
      {shown ? (
        <>
          {!own && <p className="sub">As {aboveWord}: change anything below to make it this one's own.</p>}
          <SetupBox items={items} nav={nav} top={shown} set={(top) => set(top)} editing={editing} models={feeders} hint={hint} />
        </>
      ) : <p className="sub">No model above: choose one.</p>}
    </>
  );
}

export type Split = "yes" | "no" | undefined;

// Places on the way (owner, 12 Dec: "could it be a bit more explicit … 'interact with nodes'"): whether
// the journey stops at a place sitting on a connector (a town on a road: its wait, features and carried
// values count) or goes straight past it. As the level above, stop, or go past. Stored as split yes / no.
export const ON_THE_WAY = "Places on the way";
export const ON_THE_WAY_WORDS = "A place sitting on a connector (a town on a road) is a node: stopping there, the journey takes its wait, reads its features and sets its running totals; going straight past, it does none of that.";
export const stopWords = (v: boolean) => (v ? "stop at them" : "go straight past");
export function SplitChoice({ label, value, above, set, editing }: { label: string; value: Split; above: boolean; set: (v: Split) => void; editing: boolean }) {
  return (
    <div className="field">
      <span className="label">{value ? "◆ " : ""}{label}</span>
      <Locked editing={editing}>
        <select value={value ?? ""} onChange={(e) => set((e.target.value || undefined) as Split)}>
          <option value="">(as above: {stopWords(above)})</option>
          <option value="yes">Stop at them</option>
          <option value="no">Go straight past</option>
        </select>
      </Locked>
    </div>
  );
}
