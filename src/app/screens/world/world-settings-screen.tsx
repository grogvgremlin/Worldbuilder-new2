// World → Settings (owner, 12 Dec: "where can I configure some basic variables without attaching to models
// … feels like we're starting to need a settings tab"; "Anything that could go to world building to core
// settings should move into there (eg the default 1/256)"): the world's variables, which any model's formula
// reads without an input, and how journeys are worked out where nothing else says. Core: world-settings.ts.
import type { Item } from "../../../items/items";
import type { AppData } from "../../app-data";
import { setWorldSettings, STARTING_SETTINGS, worldSettings, type TravellerOrder, type WorldVariable } from "../../../world/world-settings";
import { readSlice } from "../../../world/slices";
import { TextBox } from "./text-box";

const WORD = /^[A-Za-z][A-Za-z0-9_]*$/;

export function WorldSettingsScreen({ data, world, save }: { data: AppData; world: string; save: (items: Item[]) => Promise<void> }) {
  const s = worldSettings(data.items, world);
  const put = (patch: Parameters<typeof setWorldSettings>[2]) => save(setWorldSettings(data.items, world, patch));
  const setVar = (n: number, patch: Partial<WorldVariable>) => put({ variables: s.variables.map((v, i) => (i === n ? { ...v, ...patch } : v)) });
  const missing = STARTING_SETTINGS.variables.filter((v) => !s.variables.some((x) => x.name === v.name));
  return (
    <>
      <h2>Variables</h2>
      <p className="sub">Named values any model's formula can read without an input or a model feeding it, as it reads t and length: write max(floor, …) or min(cap, …). An event, template or package can still set its own value for one, as for any input.</p>
      <ul className="plain world-variables">
        {s.variables.map((v, n) => (
          <li key={n}>
            <div className="world-variable">
              <TextBox className="field-box input-name" value={v.name} placeholder="name" onSave={(name) => name.trim() && setVar(n, { name: name.trim() })} />
              <TextBox className="field-box" value={v.value} placeholder="value" onSave={(value) => setVar(n, { value: value.trim() })} />
              <button className="link" aria-label={`Remove ${v.name}`} onClick={() => put({ variables: s.variables.filter((_, i) => i !== n) })}>✕</button>
              <TextBox className="field-box input-about" value={v.about ?? ""} placeholder="what it is" onSave={(about) => setVar(n, { about: about || undefined })} />
            </div>
            {!WORD.test(v.name) && <p className="sub warn">"{v.name}" can't be read in a formula: one word, letters, digits and _.</p>}
            {Number.isNaN(Number(v.value)) && <p className="sub warn">{v.name}: the value should be a number.</p>}
          </li>
        ))}
      </ul>
      <div className="buttons">
        <button onClick={() => put({ variables: [...s.variables, { name: `value${s.variables.length + 1}`, value: "0" }] })}>+ Variable</button>
        {missing.length > 0 && <button onClick={() => put({ variables: [...s.variables, ...missing.map((v) => ({ ...v }))] })}>+ The starting ones ({missing.map((v) => v.name).join(", ")})</button>}
      </div>

      <h2>How journeys are worked out</h2>
      <p className="sub">Where neither the event (or its template or package) nor its model says. Waits at places are worked out in the same slices of time.</p>
      <div className="field">
        <span className="label">Slices of</span>
        <span>
          <TextBox className="field-box slice-size" value={s.slice} placeholder="1/256" onSave={(v) => put({ slice: v.trim() || STARTING_SETTINGS.slice })} />
          <select value={s.sliceBy} aria-label="What's sliced" onChange={(e) => put({ sliceBy: e.target.value as "time" | "distance" })}>
            <option value="time">a unit of time</option>
            <option value="distance">distance (the connector's measure)</option>
          </select>
          {readSlice(s.slice) === undefined && <span className="warn"> ⚠ write a number or a fraction, e.g. 1/64 or 0.5</span>}
        </span>
      </div>
      <div className="field">
        <span className="label">Give up on a leg after</span>
        <span><TextBox className="field-box" value={s.giveUp} placeholder="10000" onSave={(v) => put({ giveUp: v.trim() || STARTING_SETTINGS.giveUp })} /> <span className="sub">units of time (a speed that stays at 0 never arrives)</span></span>
      </div>
      <LevelsOrder order={s.travellerOrder} set={(travellerOrder) => put({ travellerOrder })} />
      <h2>Features changing values</h2>
      <p className="sub">A feature's value changes the number of the same name: +2, -1, *0.5 (or x0.5), /2, ^2, fix(3), at most 10 (or min(10)), at least 1 (or max(1)). Applied in a fixed order: fix, then adds, then multiplies and powers, then at least and at most. With nothing set where it's read, only a fix makes the value; anything else changes the default. After the number a value can say how it applies, over its field's setting: "per time" or "per mile" (it builds up while there: +1 per hour speeds up; a fix, at most or at least isn't changed by it). A change to a running total (weariness, money) changes the total and lasts, unless its feature's field is ticked "whilst here"; any other change is only where it's read.</p>
      <div className="field">
        <span className="label">A plain number</span>
        <span>
          <select value={s.plainNumber} aria-label="A plain number" onChange={(e) => put({ plainNumber: e.target.value as "add" | "replace" })}>
            <option value="add">adds (2 is +2)</option>
            <option value="replace">sets it (2 is fix(2))</option>
          </select>
        </span>
      </div>
      <h2>Playing events on the Diagram</h2>
      <p className="sub">The buttons under the Diagram's time slider. 1× is always there.</p>
      <div className="field">
        <span className="label">Speeds</span>
        <span><TextBox className="field-box" value={s.speeds.join(", ")} placeholder="0.5, 2, 3" onSave={(v) => put({ speeds: listOf(v) })} /> <span className="sub">× (e.g. 0.5, 2, 3)</span></span>
      </div>
      <div className="field">
        <span className="label">Steps back and forward</span>
        <span><TextBox className="field-box" value={s.steps.join(", ")} placeholder="1, 2, 5, 10" onSave={(v) => put({ steps: listOf(v) })} /> <span className="sub">units of time</span></span>
      </div>
      <div className="field">
        <span className="label">1× is</span>
        <span><TextBox className="field-box slice-size" value={s.tick} placeholder="1" onSave={(v) => put({ tick: v.trim() || STARTING_SETTINGS.tick })} /> <span className="sub">units of time a second</span></span>
      </div>
    </>
  );
}

// "0.5, 2, 3" as a list ("1" left out: it's always there).
function listOf(text: string): string[] {
  return text.split(",").map((x) => x.trim()).filter((x) => x && x !== "1");
}

// Which model a variable takes on an event, first wins (owner, 15 Dec: "above the package and template, below
// the event … show that in the settings and allow it to be rearranged so that traveller can come above event").
// Only the traveller moves; the levels on parts of the route come after, as before. traveller-models.ts.
const LEVEL_WORDS = {
  event: ["The event's own choice", "a model it picks, adds or changes itself (◆)"],
  traveller: ["The traveller's", "what moves: its own models, then its templates' (its race)"],
  above: ["The package and template", "what the event follows"],
} as const;

function LevelsOrder({ order, set }: { order: TravellerOrder; set: (o: TravellerOrder) => void }) {
  const levels: (keyof typeof LEVEL_WORDS)[] = order === "above-event" ? ["traveller", "event", "above"] : ["event", "traveller", "above"];
  return (
    <>
      <h2>Which model a variable takes</h2>
      <p className="sub">On an event, for each variable (travel, the wait at places, each running total), the first of these that names a model wins.</p>
      <ol className="levels-order">
        {levels.map((l) => (
          <li key={l}>
            <b>{LEVEL_WORDS[l][0]}</b> <span className="sub">· {LEVEL_WORDS[l][1]}</span>
            {l === "traveller" && <button className="link" onClick={() => set(order === "above-event" ? "below-event" : "above-event")}>{order === "above-event" ? " ↓ Below the event's" : " ↑ Above the event's"}</button>}
          </li>
        ))}
      </ol>
      <p className="sub">Then, on parts of the route, as before: a network type's, an item type's or a leg's own model, and inside a feature its own (switch the feature off on the event not to use it).</p>
    </>
  );
}
