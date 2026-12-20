// The spans along a leg (owner, 15 Dec: "Hide it behind a tick box for all and per connection? 'Show spans'
// gives a collapsible box. Unticking removes the box but not anything set"; "treat it as any other section
// please"; "The ticks only declutter not deactivate"). Each span a section with its own settings, as a
// leg's: a model, values, transport, features, and a stop or wait at its start only where set.

import type { Item, Journey, Link, Model } from "../../../items/items";
import type { Leg } from "../../../world/journeys";
import { featuresOnStretch, offOnStretch } from "../../../world/journey-inputs";
import { spanHasSettings, spanName, spanSettingOf, spansAlong, spansShown, type SpanSetting } from "../../../world/span-sections";
import { modelOf } from "../../../world/lookups";
import { plain } from "../../../world/formula";
import type { Nav } from "../../App";
import { Locked } from "./card-edit";
import { TextBox } from "./text-box";
import { ItemPickField } from "./item-pick-popup";
import { Sub, ValueBoxes } from "./journey-settings";
import { UntilField } from "./until-field";

const pct = (x: number) => `${Math.round(x * 100)}%`;

// The leg's Show spans tick: the leg's own, else the journey's (◆ where it differs).
export function ShowSpansTick({ journey: j, link, set, editing }: { journey: Journey; link: string; set: (patch: Partial<Journey>) => void; editing: boolean }) {
  const own = (j.stretches ?? []).find((s) => s.link === link)?.showSpans;
  const shown = spansShown(j, link);
  const put = (v: boolean) => {
    const next = v === !!j.showSpans ? undefined : v;
    const rest = (j.stretches ?? []).filter((s) => s.link !== link);
    const mine = (j.stretches ?? []).find((s) => s.link === link) ?? { link };
    const entry = { ...mine, showSpans: next };
    if (next === undefined) delete entry.showSpans;
    const keep = Object.keys(entry).some((k) => k !== "link");
    const stretches = keep ? [...rest, entry] : rest;
    set({ stretches: stretches.length ? stretches : undefined });
  };
  return (
    <Locked editing={editing}>
      <label className="tick sub show-spans"><input type="checkbox" checked={shown} onChange={() => put(!shown)} /> {own !== undefined ? "◆ " : ""}Show spans</label>
    </Locked>
  );
}

export function SpansBox({ items, nav, world, journey: j, link, from, legs, models, set, editing }: {
  items: Item[]; nav: Nav; world: string; journey: Journey; link: Link; from: string; legs: Leg[]; models: Model[]; set: (patch: Partial<Journey>) => void; editing: boolean;
}) {
  const spans = spansAlong(items, link, from);
  if (spans.length === 0 || !spansShown(j, link.key)) return null;
  const setSpan = (span: string, patch: Partial<SpanSetting>) => {
    const mine = spanSettingOf(j, link.key, span) ?? { link: link.key, span };
    const next = Object.fromEntries(Object.entries({ ...mine, ...patch }).filter(([, v]) => v !== undefined && v !== false && v !== "" && !(Array.isArray(v) && v.length === 0))) as SpanSetting;
    const rest = (j.spans ?? []).filter((s) => !(s.link === link.key && s.span === span));
    const out = Object.keys(next).some((k) => k !== "link" && k !== "span") ? [...rest, next] : rest;
    set({ spans: out.length ? out : undefined });
  };
  const legModel = legs.find((l) => l.model)?.model;
  const off = offOnStretch(items, j, link, []);
  const features = featuresOnStretch(items, link, off);
  return (
    <details className="fold spans-box">
      <summary>Spans <span className="sub">· {spans.map((s) => spanName(items, s.key)).join(", ")}</span>{spans.some((s) => spanHasSettings(spanSettingOf(j, link.key, s.key))) ? " ◆" : ""}</summary>
      <p className="sub">Each span is a part of this leg with its own settings. Set nothing and it's read as the leg is. Its ends are a stop only where you set one.</p>
      {spans.map((s) => {
        const own = spanSettingOf(j, link.key, s.key);
        const part = legs.find((l) => l.span === s.key);
        const model = (own?.model ? modelOf(items, own.model) : undefined) ?? part?.model ?? legModel;
        const took = part?.start !== undefined && part.end !== undefined ? part.end - part.start : undefined;
        return (
          <Sub key={s.key} title={`${spanName(items, s.key)} (${pct(s.a)} to ${pct(s.b)})`} says={took !== undefined ? `takes ${plain(took)}` : spanHasSettings(own) ? "its own settings" : "as the leg"} changed={spanHasSettings(own)}>
            <Locked editing={editing}>
              <div className="field">
                <span className="label">{own?.model ? "◆ " : ""}Model</span>
                <select value={own?.model ?? ""} aria-label="Span model" onChange={(e) => setSpan(s.key, { model: e.target.value || undefined })}>
                  <option value="">{`(as the leg${legModel ? `: ${legModel.name}` : ""})`}</option>
                  {models.map((m) => <option key={m.key} value={m.key}>{m.name}</option>)}
                </select>
              </div>
              {model && <ValueBoxes model={model} values={own?.values} set={(values) => setSpan(s.key, { values })} hint={(input) => {
                const v = part?.inputs.find((x) => x.input === input);
                return v ? `${plain(v.value)} as read here` : "";
              }} />}
            </Locked>
            <ItemPickField items={items} nav={nav} world={world} label="Transport" use="transport" editing={editing} value={own?.transport} none="(as the leg)" set={(transport) => setSpan(s.key, { transport })} />
            {features.length > 0 && (
              <Locked editing={editing}>
                <p className="sub">Features left out here:</p>
                {[...new Map(features.map((f) => [f.id, f])).values()].map((f) => {
                  const out = !!own?.allOff || !!own?.featuresOff?.includes(f.id);
                  return (
                    <label key={f.id} className="choice">
                      <input type="checkbox" checked={!out} disabled={!!own?.allOff} onChange={() => setSpan(s.key, { featuresOff: out ? (own?.featuresOff ?? []).filter((x) => x !== f.id) : [...(own?.featuresOff ?? []), f.id] })} />
                      <span>{f.name} <span className="sub">· {f.where}</span></span>
                    </label>
                  );
                })}
                <label className="choice"><input type="checkbox" checked={!!own?.allOff} onChange={() => setSpan(s.key, { allOff: !own?.allOff })} /><span>All off</span></label>
              </Locked>
            )}
            <Locked editing={editing}>
              <label className="choice">
                <input type="checkbox" checked={!!own?.stop} onChange={() => setSpan(s.key, { stop: !own?.stop })} />
                <span>{own?.stop ? "◆ " : ""}A stop where it starts <span className="sub">· an arrival there, as at a place</span></span>
              </label>
              <div className="field">
                <span className="label">{own?.wait ? "◆ " : ""}Wait where it starts</span>
                <TextBox className="field-box" value={own?.wait ?? ""} placeholder="none" onSave={(v) => setSpan(s.key, { wait: v.trim() || undefined })} />
              </div>
            </Locked>
            <UntilField items={items} world={world} value={own?.until} editing={editing} onSave={(until) => setSpan(s.key, { until })} />
          </Sub>
        );
      })}
    </details>
  );
}
