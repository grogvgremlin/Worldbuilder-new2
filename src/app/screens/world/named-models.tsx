// Models named for a variable, on an item, an item template or a feature (owner, 15 Dec; build log "15 Dec:
// the traveller's models, and models on features"): "Dwarf weariness" on the Dwarf template, so a dwarf tires
// his own way on any journey; "Marsh weariness" on a marsh, used whilst a traveller is inside it.
// During and afterwards are kept apart; afterwards is kept, not used yet (it waits for the timeline).
// Core: src/world/traveller-models.ts.
import type { Journey, Model } from "../../../items/items";
import type { AppData } from "../../app-data";
import { modelsIn } from "../../../world/models";
import { itemName, modelOf } from "../../../world/lookups";
import { variableOf, variableWords } from "../../../world/journey-models";
import { namedModels, ROLE_WORDS, travellerUse, withNamedModels, type ModelRole, type TravellerModel } from "../../../world/traveller-models";
import { worldSettings } from "../../../world/world-settings";
import { CardFold, type Card } from "./card-fold";
import { byName } from "../../../world/world";

type Holder = { models?: { during?: string[]; afterwards?: string[] } };

const ROLE_HINTS: Record<ModelRole, string> = {
  during: "while an event runs: a travel model, a wait at places, a running total (weariness)",
  afterwards: "back to its usual value once an event is over (weariness recovering): kept for when the timeline comes, not used yet",
};

// The fold: one list per role. `inherited`: what its templates name, shown under it (its own wins).
export function ModelsFold<T extends Holder>({ data, world, card, holder, editing, change, roles, about, inherited = [] }: { data: AppData; world: string; card: Card; holder: T; editing: boolean; change: (next: T) => void; roles: ModelRole[]; about: string; inherited?: TravellerModel[] }) {
  const count = roles.reduce((n, r) => n + namedModels(holder, r).length, 0);
  // The variables its own "during" models give: a template's model for one of them is replaced.
  const ownVariables = new Set(namedModels(holder, "during").map((k) => modelOf(data.items, k)).filter((m): m is Model => !!m).map(variableOf));
  return (
    <CardFold card={card} id="models" title={`Models${count ? ` · ${count}` : ""}`} show={editing || count > 0 || inherited.length > 0}>
      <p className="sub">{about}</p>
      {roles.map((role) => (
        <RoleList key={role} data={data} world={world} role={role} label={roles.length > 1 ? ROLE_WORDS[role] : undefined} keys={namedModels(holder, role)} editing={editing} set={(keys) => change(withNamedModels(holder, role, keys))} />
      ))}
      {inherited.length > 0 && (
        <>
          <div className="sub field-group">From its templates</div>
          <ul className="plain">{inherited.map((t) => {
            // One its own replace stays listed, marked (owner, 20 Dec: "Keep them, marked as replaced").
            const replaced = ownVariables.has(t.variable);
            return <li key={t.model.key} className={replaced ? "sub replaced" : "sub"}>{variableWords(t.variable)}: {replaced ? <s>{t.model.name}</s> : t.model.name} <span>(from {t.from}{replaced ? "; replaced by its own" : ""})</span></li>;
          })}</ul>
        </>
      )}
    </CardFold>
  );
}

function RoleList({ data, world, role, label, keys, editing, set }: { data: AppData; world: string; role: ModelRole; label?: string; keys: string[]; editing: boolean; set: (keys: string[]) => void }) {
  const named = keys.map((k) => modelOf(data.items, k)).filter((m): m is Model => !!m);
  const taken = new Set(named.map((m) => variableOf(m)));
  // One per variable: a model giving a variable already named isn't offered.
  const offered = modelsIn(data.items, world).filter((m) => m.measure !== "package" && variableOf(m) && !taken.has(variableOf(m)!)).sort(byName);
  return (
    <div className="holds-block named-models">
      {label && <div className="sub field-group">{label}</div>}
      <p className="sub">{ROLE_HINTS[role]}.</p>
      {named.length === 0 && <p className="sub">None.</p>}
      <ul className="plain">
        {named.map((m) => (
          <li key={m.key}>
            <span>{variableWords(variableOf(m)!)}: <b>{m.name}</b></span>
            {editing && <button className="link" aria-label={`Take out ${m.name}`} onClick={() => set(keys.filter((k) => k !== m.key))}> ✕</button>}
          </li>
        ))}
      </ul>
      {editing && offered.length > 0 && (
        <select className="tree-select" value="" onChange={(e) => e.target.value && set([...keys, e.target.value])}>
          <option value="">Add a model…</option>
          {offered.map((m) => <option key={m.key} value={m.key}>{variableWords(variableOf(m)!)}: {m.name}</option>)}
        </select>
      )}
    </div>
  );
}

// On an event's top box: the traveller's models, each used or not (owner, 15 Dec: "an event's own choice still
// wins"), so it's clear why the set-up above isn't what runs. Not shown when what moves names none.
export function TravellerModelsNote({ data, world, own, what }: { data: AppData; world: string; own: Journey; what: string | undefined }) {
  const order = worldSettings(data.items, world).travellerOrder;
  const use = travellerUse(data.items, own, what, order);
  if (!use.length) return null;
  return (
    <div className="holds-block traveller-models">
      <div className="sub field-group">{itemName(data.items, what!, "What moves")}'s models</div>
      <ul className="plain">
        {use.map((u) => (
          <li key={u.variable} className="sub">
            {variableWords(u.variable)}: <b>{u.model.name}</b> (from {u.from}){u.used ? `, used${order === "above-event" ? "" : " over the package and template"}` : ": not used, the event chooses its own"}
          </li>
        ))}
      </ul>
      <p className="sub">Worked out with these in place; the set-up above shows what the event and what it follows say. World → Settings sets the order.</p>
    </div>
  );
}
