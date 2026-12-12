// A journey's models on its card (owner, 12 Dec): "I would prefer either the model or package gets
// selected (package layout - the top model should be the ultimate output, everything else is a feeder).
// That brings up the inputs box for the model … The model or the values (inc defaults) should be shown on
// the front of the card … can we have all of this behaviour in the package build as well - effectively a
// package should be able to prepopulate all of this info, and then allow the event to edit it."
// Shows: How fast (one model or package, from one group at a time or All), its set-up box (setup-box.tsx),
// then the wait at places (a wait model, with its values). A journey from before (a list of models) shows
// its tree as the list wired it; the first change saves the tree.
// Engine: src/world/model-setup.ts. Build log "12 Dec 2026: World — a journey's models set up as a tree".
import { useState } from "react";
import type { Item, Journey, Model, ModelSlot } from "../../../items/items";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import type { Choice } from "../../../world/movers";
import { addReadyMadeModels, missingReadyMade, modelsIn, type JourneyResult } from "../../../world/journeys";
import { bindJourneyModel, groupOrder, HOW_FAST, JOURNEY, journeyModelKeys, modelGroups, outputOf, PACKAGES, WAIT, type Wire } from "../../../world/journey-models";
import { setupFrom, setupModels, setupOfPackage } from "../../../world/model-setup";
import { SetupBox } from "./setup-box";
import { PickField, Sub, ValueBoxes } from "./journey-settings";
import { Locked } from "./card-edit";

const ALL = "All";

// The models not on the list in one group (a package says so), or with All every one once, under the
// first group it has (packages under Packages).
function addChoices(items: Item[], all: Model[], onList: string[], group: string): Choice[] {
  const free = all.filter((m) => !onList.includes(m.key));
  if (group === ALL) {
    const first = (m: Model) => (m.measure === "package" ? PACKAGES : modelGroups(items, m)[0]);
    return free.map((m) => ({ key: m.key, name: m.name, group: first(m) })).sort((a, b) => groupOrder(a.group, b.group) || a.name.localeCompare(b.name));
  }
  return free
    .filter((m) => modelGroups(items, m).includes(group))
    .map((m) => ({ key: m.key, name: m.measure === "package" && group !== PACKAGES ? `${m.name} (package)` : m.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// The groups there are, each with how many could be added, for the dropdown.
function groupsOf(items: Item[], all: Model[], onList: string[]): { group: string; count: number }[] {
  const free = all.filter((m) => !onList.includes(m.key));
  const groups = [...new Set(free.flatMap((m) => modelGroups(items, m)))].sort(groupOrder);
  return groups.map((group) => ({ group, count: free.filter((m) => modelGroups(items, m).includes(group)).length }));
}

export function JourneyModels({ data, nav, world, journey: j, set, result, editing, onNew, hint }: {
  data: AppData; nav: Nav; world: string; journey: Journey; set: (patch: Partial<Journey>) => void; result: JourneyResult; editing: boolean;
  onNew?: () => void; hint: (input: string) => string;
}) {
  const all = modelsIn(data.items, world).sort((a, b) => a.name.localeCompare(b.name));
  const keys = journeyModelKeys(j, data.items);
  const missing = missingReadyMade(data.items, world);
  // How fast: one model or one package (owner, 12 Dec: "either the model or package gets selected").
  const tops = all.filter((m) => m.measure === "length" || m.measure === "places" || m.measure === "package");
  const groups = groupsOf(data.items, tops, []);
  const [chosen, setGroup] = useState<string | undefined>();
  const group = chosen && (chosen === ALL || groups.some((g) => g.group === chosen)) ? chosen : ALL;
  const setup = j.setup ?? derivedSetup(result.wires);
  const topKey = j.setupFrom ?? setup?.model;
  const waits = all.filter((m) => m.measure === "wait");
  const wait = result.wires.find((w) => w.reader === JOURNEY && w.variable === WAIT)?.model;
  const feeders = all.filter((m) => m.measure !== "package");

  // A model or package chosen for how fast: its set-up (a package's, or the model with what fed the same
  // names before), and the list keeps the wait.
  const chooseTop = (key: string | undefined) => {
    const m = all.find((x) => x.key === key);
    const keepWait = keys.filter((k) => all.find((x) => x.key === k)?.measure === "wait");
    if (!m) return set({ setup: undefined, setupFrom: undefined, models: keepWait, model: undefined, waitModel: undefined, carried: undefined });
    const before = setup ? setupModels(data.items, setup) : [];
    const next = m.measure === "package" ? setupOfPackage(data.items, m) : setupFrom(m, (name) => before.find((x) => x.key !== m.key && outputOf(x) === name));
    set({ setup: next, setupFrom: m.measure === "package" ? m.key : undefined, ...(m.measure === "package" ? { splitAll: m.splitAll } : {}), models: [m.key, ...keepWait.filter((k) => k !== m.key)], model: undefined, waitModel: undefined, carried: undefined });
  };
  const chooseWait = (key: string | undefined) => {
    const rest = keys.filter((k) => all.find((x) => x.key === k)?.measure !== "wait");
    set({ models: key ? [...rest, key] : rest, ...bindJourneyModel(j, JOURNEY, WAIT, key), model: undefined, waitModel: undefined, carried: undefined });
  };
  const topChoices: Choice[] = addChoices(data.items, tops, [], group);

  return (
    <>
      <p className="sub">One model, or a package (its top model, fed by the rest). Each name the model reads has a box: a flat value for the whole trip (blank: found on the way, shown in grey), or a model feeding it, set up the same way in its own box below.</p>
      {editing && groups.length > 1 && (
        <div className="field">
          <span className="label">Show</span>
          <select className="model-group" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value={ALL}>All ({tops.length})</option>
            {groups.map((g) => <option key={g.group} value={g.group}>{g.group} ({g.count})</option>)}
          </select>
        </div>
      )}
      <PickField nav={nav} label="Model" editing={editing} value={topKey} none={group === ALL ? "(choose a model or package)" : `(choose: ${group})`}
        options={topKey && !topChoices.some((c) => c.key === topKey) ? [...topChoices, { key: topKey, name: all.find((m) => m.key === topKey)?.name ?? "?" }] : topChoices}
        screen="model" set={chooseTop} onNew={onNew} newLabel="+ New model…" />
      {j.setupFrom && <p className="sub">Set up from the package; changes here are this journey's only.</p>}
      {setup && (
        <SetupBox items={data.items} nav={nav} top={setup} editing={editing} models={feeders} hint={(name) => hint(name) || undefined}
          set={(top) => set({ setup: top, models: [...new Set([topKey ?? top.model, ...keys.filter((k) => all.find((x) => x.key === k)?.measure === "wait")])], model: undefined, waitModel: undefined, carried: undefined })} />
      )}
      {!setup && <p className="sub">None yet: choose one above.</p>}
      {/* The top of the split settings (owner, 12 Dec): network types, item types and each connector can change it. */}
      <Locked editing={editing}>
        <label className="choice">
          <input type="checkbox" checked={!!j.splitAll} onChange={() => set({ splitAll: !j.splitAll || undefined })} />
          <span>Split every connector at what sits on it <span className="sub">· each becomes a stop with its own settings; a network type, item type or connector can change this</span></span>
        </label>
      </Locked>
      <PickField nav={nav} label="Wait at places" editing={editing} value={wait?.key} none="(no wait model: only the waits set on places)" options={waits.map((m) => ({ key: m.key, name: m.name }))} screen="model" set={chooseWait} />
      {wait && wait.inputs.length > 0 && (
        <Sub title={`Values: ${wait.name}`} changed={wait.inputs.some((i) => (j.values ?? []).some((v) => v.input === i.name))}>
          <Locked editing={editing}><ValueBoxes model={wait} values={j.values} set={(values) => set({ values })} hint={hint} /></Locked>
        </Sub>
      )}
      {missing.length > 0 && <Locked editing={editing}><div className="buttons"><button onClick={() => data.setItems(addReadyMadeModels(data.items, world))}>+ Add the ready-made models and packages</button></div></Locked>}
    </>
  );
}

// A journey from before set-ups: its tree as its list wired it (how fast, then what fed each name).
export function derivedSetup(wires: Wire[]): ModelSlot | undefined {
  const top = wires.find((w) => w.reader === JOURNEY && w.variable === HOW_FAST)?.model;
  return top ? setupFrom(top, (name, reader) => wires.find((w) => w.reader === reader.key && w.variable === name)?.model) : undefined;
}

