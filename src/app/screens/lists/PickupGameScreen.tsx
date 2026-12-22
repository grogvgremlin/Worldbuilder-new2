// A context in Pick-up, in the order you set one up (owner, 22 Nov): the game; its books, FAQs (an
// option, latest by default, and a choice per book; rules as of a date: owner, 19 Dec) and house rules; settings, folded — Basic (composition) and Advanced
// (the game's settings); then start a list, and the lists already in it. Under each package, its
// patches, each switched on or off on its own (owner, 23 Nov).
import { useState } from "react";
import type { ArmyList, Context, Game, Item, Package, Patch, Roster } from "../../../items/items";
import { matchName } from "../../../items/keys";
import { contingentSets, withContingents } from "../../../lists/contingents";
import { patchesInPlay } from "../../../rules/patches";
import { asOfFor, chooseComposition, chooseFaq, copyContext, faqsFor, latestFaq, dependentsOn, switchOffWithDependents, groupFor, moveInContext, offered, readContext, removeFromContext, switchOff, switchOn, type Group, type PackageInContext } from "../../../context/context";
import { isCompositionSet } from "../../../library/package-types";
import { armyListsIn, newRoster, viewRoster } from "../../../lists/roster";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { SwipeRow } from "../../swipe";
import { NumberBox } from "../../number-box";
import { SettingsPanel } from "./SettingsPanel";
import { presetFromContext, withPreset } from "../../../context/game-config";
import { publishedOf } from "../../../library/bibliography";

export function PickupGameScreen({ data, nav, contextKey }: { data: AppData; nav: Nav; contextKey: string }) {
  const [, setChanged] = useState(0);
  const [why, setWhy] = useState<string | null>(null); // the package whose "needed by" is showing
  const context = data.items.find((i): i is Context => i.kind === "context" && i.key === contextKey);
  if (!context) return <p>Not on the device any more.</p>;
  const byKey = new Map(data.items.map((i) => [i.key, i]));
  const view = readContext(context, data.items);
  const offer = offered(context, data.items);
  const save = async (next: Context) => {
    await data.putItem(next);
    setChanged((n) => n + 1);
  };
  const groupOf = (p: PackageInContext): Group | "core" => {
    if (p.how === "core") return "core";
    const pkg = byKey.get(p.key);
    return pkg?.kind === "package" ? groupFor(pkg, byKey) : "books";
  };
  // Contingents are shown inside the list they're part of.
  const rosters = data.items.filter((i): i is Roster => i.kind === "roster" && i.context === context.key && !i.contingentOf);
  const shown = view.packages.filter((p) => !(byKey.get(p.key) as Package | undefined)?.stubsFor);
  const listedOn = (key: string) => [...context.books, ...context.faqs, ...context.house, ...context.campaign].some((p) => p.package === key);
  // A contingent kind's own set (Allied Contingent) isn't a choice for a whole list.
  const ownSets = contingentSets(data.items.find((i): i is Game => i.kind === "game" && i.shortName === context.game)).map(matchName);
  const compositionSets = data.items.filter((i): i is Package => i.kind === "package" && i.game === context.game && isCompositionSet(i, byKey) && !ownSets.includes(matchName(i.name)));
  const chosenComposition = context.composition.filter((c) => c.on).map((c) => c.package);

  // A package something else needs is shown with its switch and a flag; switching it off asks to
  // switch off what needs it too (owner, 23 Nov).
  const dependents = (key: string) => dependentsOn(context, key, data.items);
  const offWithDependents = (key: string) => {
    const needing = dependents(key);
    if (needing.length === 0) return switchOff(context, key, data.items);
    const names = needing.map((k) => byKey.get(k)?.name ?? k).join(", ");
    return confirm(`${byKey.get(key)?.name ?? key} is needed by ${names}. Switch ${needing.length > 1 ? "those" : "that"} off as well?`) ? switchOffWithDependents(context, key, data.items) : context;
  };

  // A package's patches, each switched on or off here on its own (the package stays on).
  const patches = patchesInPlay(context, data.items);
  const whyOff = new Map(patches.skipped.map((x) => [x.patch.key, x.why]));
  const toggleCard = (key: string) => {
    const off = context.off ?? [];
    return save({ ...context, off: off.includes(key) ? off.filter((k) => k !== key) : [...off, key] });
  };
  const patchesOf = (pkg: Package | undefined) => {
    const list = (pkg?.members ?? []).map((k) => byKey.get(k)).filter((i): i is Patch => i?.kind === "patch");
    if (list.length === 0) return null;
    return (
      <details className="cards-in">
        <summary className="sub">{list.length === 1 ? "1 patch" : `${list.length} patches`}{list.some((x) => whyOff.has(x.key)) ? `, ${list.filter((x) => whyOff.has(x.key)).length} off` : ""}</summary>
        <ul className="plain">
          {list.map((patch) => (
            <li key={patch.key}>
              <label>
                <input type="checkbox" checked={!(context.off ?? []).includes(patch.key)} onChange={() => toggleCard(patch.key)} />
                <span>
                  <button className="link" onClick={(e) => (e.preventDefault(), nav.open({ name: "item", key: patch.key }))}>{patch.name}</button>
                  {whyOff.has(patch.key) && whyOff.get(patch.key) !== "switched off here" && <span className="sub"> · {whyOff.get(patch.key)}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </details>
    );
  };

  const section = (group: Group, title: string) => {
    const here = shown.filter((p) => groupOf(p) === group);
    const listed = context[group].map((p) => p.package);
    const more = offer.get(group) ?? [];
    if (here.length === 0 && more.length === 0) return null;
    return (
      <div>
        <h2>{title}</h2>
        <ul className="plain rules-on">
          {here.map((p) => (
            <li key={p.key}>
              <div className="ordered">
                <label>
                  <input type="checkbox" checked={p.on} onChange={() => save(p.on ? offWithDependents(p.key) : switchOn(context, p.key, data.items))} />
                  <span>
                    {p.name} {describe(byKey.get(p.key), byKey)}
                    {p.on && dependents(p.key).length > 0 && (
                      <button className="link needed-flag" aria-label="What needs it" onClick={(e) => (e.preventDefault(), setWhy(why === p.key ? null : p.key))}> 🔗</button>
                    )}
                    {why === p.key && <span className="needed-flag"> needed by {dependents(p.key).map((k) => byKey.get(k)?.name ?? k).join(", ")}</span>}
                  </span>
                </label>
                {listedOn(p.key) && listed.length > 1 && (
                    <span className="arrows">
                      <button aria-label="Earlier" disabled={listed[0] === p.key} onClick={() => save(moveInContext(context, p.key, -1))}>↑</button>
                      <button aria-label="Later" disabled={listed[listed.length - 1] === p.key} onClick={() => save(moveInContext(context, p.key, 1))}>↓</button>
                    </span>
                )}
              </div>
              {p.on && patchesOf(byKey.get(p.key) as Package | undefined)}
            </li>
          ))}
        </ul>
        {more.length > 0 && (
          <div className="buttons">
            {more.map((p) => (
              <button key={p.key} onClick={() => save(switchOn(context, p.key, data.items))}>+ {p.name}</button>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <section>
      <input className="title-input" value={context.name} onChange={(e) => save({ ...context, name: e.target.value })} aria-label="Name" />
      <p className="sub">
        {view.game?.name ?? context.game} · {shown.filter((p) => p.how === "core").map((p) => p.name).join(", ")} always on
      </p>

      {section("books", "Books")}
      <FaqSection context={context} items={data.items} view={view} save={save} patchesOf={(pkg) => patchesOf(pkg)} />
      {section("house", "House rules")}
      <details className="list-settings">
        <summary>Applied order</summary>
        <p className="sub">Packages apply in this order; where two disagree, the later one wins. Groups keep their order (core, books, FAQs, house rules); use ↑ ↓ to order within a group. What a package needs comes before it.</p>
        <ol className="applied">
          {view.packages.filter((p) => p.on && !(byKey.get(p.key) as Package | undefined)?.stubsFor).map((p) => (
            <li key={p.key}>
              {p.name} <span className="sub">{p.how === "core" ? "core" : p.how === "needed" ? `needed by ${p.neededBy.join(", ")}` : p.how === "faq option" ? `latest FAQ for ${p.neededBy.join(", ")}` : groupOf(p)}</span>
            </li>
          ))}
        </ol>
      </details>
      {[...view.warnings, ...patches.problems].length > 0 && <ul className="plain problems">{[...view.warnings, ...patches.problems].map((w, i) => <li key={i}>{w}</li>)}</ul>}
      {[...context.books, ...context.faqs, ...context.house].some((p) => !p.on) && (
        <p className="sub">
          Switched off here:{" "}
          {[...context.books, ...context.faqs, ...context.house].filter((p) => !p.on).map((p) => (
            <button key={p.package} className="link" onClick={() => save(removeFromContext(context, p.package))}>
              {byKey.get(p.package)?.name ?? p.package} (forget){" "}
            </button>
          ))}
        </p>
      )}

      <details className="list-settings">
        <summary>Basic settings</summary>
        <div className="field block settings">
          <span className="label">Composition</span>
          <select
            value={chosenComposition.length === 1 ? chosenComposition[0] : chosenComposition.length === 0 ? "" : "__several"}
            onChange={(e) => e.target.value !== "__several" && save(chooseComposition(context, e.target.value ? [e.target.value] : []))}
          >
            {compositionSets.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
            <option value="">None: only the army lists' own limits</option>
            {chosenComposition.length > 1 && <option value="__several">Several</option>}
          </select>
        </div>
      </details>
      <details className="list-settings">
        <summary>Advanced settings</summary>
        <SettingsPanel game={view.game} items={data.items} context={context} onChange={(settings) => save({ ...context, settings })} />
      </details>

      <h2>Lists</h2>
      <NewList data={data} context={context} lists={armyListsIn(context, data.items)} onMade={(r) => nav.open({ name: "roster", key: r.key })} />
      <ul className="list">
        {rosters.map((r) => {
          const rv = viewRoster(r, data.items);
          return (
            <li key={r.key}>
              <SwipeRow
                action="Remove"
                onAction={async () => {
                  if (!confirm(`Remove ${r.name}?`)) return;
                  await data.removeItems(withContingents(r, data.items).map((x) => x.key));
                  setChanged((n) => n + 1);
                }}
              >
                <button onClick={() => nav.open({ name: "roster", key: r.key })}>
                  <span className="title">{r.name}</span>
                  <span className={"sub" + (rv.issues.length ? " warn" : "")}>
                    {rv.armyList?.name} · {rv.total}/{r.target}
                    {rv.issues.length ? ` · ${rv.issues.length} to fix` : ""}
                  </span>
                </button>
              </SwipeRow>
            </li>
          );
        })}
      </ul>

      <div className="buttons">
        <button
          onClick={async () => {
            const copy = copyContext(context, data.items);
            await data.putItem(copy);
            nav.open({ name: "pickup", key: copy.key });
          }}
        >
          Copy this set-up
        </button>
        <button
          onClick={async () => {
            const name = prompt("Name for the preset", context.name);
            if (!name || !view.game) return;
            const game = view.game;
            const at = (game.presets ?? []).findIndex((p) => p.name === name);
            if (at >= 0 && !confirm(`Replace the preset ${name}?`)) return;
            await data.putItem(withPreset(game, at >= 0 ? at : (game.presets ?? []).length, presetFromContext(context, data.items, name)));
            alert(`Saved: “${name}” is now offered under Start from.`);
          }}
        >
          Save as a preset
        </button>
      </div>
    </section>
  );
}

// FAQs (owner, 19 Dec): an option for the set-up (latest for each book, or none) and the rules as of a
// date; then each book on that has FAQs, with its own choice: the option's, a version, or none.
function FaqSection({ context, items, view, save, patchesOf }: { context: Context; items: Item[]; view: ReturnType<typeof readContext>; save: (c: Context) => void; patchesOf: (pkg: Package | undefined) => React.ReactNode }) {
  const byKey = new Map(items.map((i) => [i.key, i]));
  const books: Package[] = [];
  for (const p of view.packages.filter((x) => x.on)) {
    const pkg = byKey.get(p.key);
    if (pkg?.kind !== "package" || pkg.layer === "faq") continue;
    for (const key of [pkg.key, pkg.partOf]) {
      const book = key ? byKey.get(key) : undefined;
      if (book?.kind === "package" && !books.includes(book) && faqsFor(book.key, items).length) books.push(book);
    }
  }
  const choiceFor = (book: Package) => {
    const listed = context.faqs.find((f) => ((byKey.get(f.package) as Package | undefined)?.corrects ?? []).includes(book.key));
    return !listed ? "option" : listed.on ? listed.package : "none";
  };
  const inPlay = (book: Package) => faqsFor(book.key, items).find((f) => view.on.has(f.key));
  const label = (f: Package) => `v${f.version ?? "?"}${publishedOf(f, items) ? ` (${publishedOf(f, items)})` : ""}`;
  return (
    <div>
      <h2>FAQs</h2>
      <div className="field block settings">
        <span className="label">FAQs and errata</span>
        <select value={context.faqOption ?? "latest"} onChange={(e) => save({ ...context, faqOption: e.target.value as "latest" | "none" })}>
          <option value="latest">Latest for each book</option>
          <option value="none">None</option>
        </select>
      </div>
      <div className="field block settings">
        <span className="label">Published rules as of</span>
        <input type="date" value={context.rulesAsOf ?? ""} onChange={(e) => save({ ...context, rulesAsOf: e.target.value || undefined })} />
      </div>
      <ul className="plain rules-on">
        {books.map((book) => {
          const faq = inPlay(book);
          const latest = latestFaq(book, context, items);
          return (
            <li key={book.key}>
              <div className="field block settings">
                <span className="label">{book.name}</span>
                <select value={choiceFor(book)} onChange={(e) => save(chooseFaq(context, book.key, e.target.value, items))}>
                  <option value="option">{context.faqOption === "none" ? "None (the option)" : latest ? `Latest: ${label(latest)}` : `Latest: none published${asOfFor(context, book) ? ` by ${asOfFor(context, book)}` : ""}`}</option>
                  {faqsFor(book.key, items).map((f) => <option key={f.key} value={f.key}>{label(f)}</option>)}
                  <option value="none">None</option>
                </select>
              </div>
              <div className="field block settings">
                <span className="label sub">{book.name}: rules as of</span>
                <input type="date" value={context.rulesAsOfByBook?.[book.key] ?? ""} onChange={(e) => save({ ...context, rulesAsOfByBook: withDate(context.rulesAsOfByBook, book.key, e.target.value) })} />
              </div>
              {faq && patchesOf(faq)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// A book's own "rules as of" date set, or taken away when blank.
function withDate(dates: Record<string, string> | undefined, bookKey: string, date: string): Record<string, string> | undefined {
  const next = { ...(dates ?? {}) };
  if (date) next[bookKey] = date;
  else delete next[bookKey];
  return Object.keys(next).length ? next : undefined;
}

// "(corrects Forces of Fantasy, 1.2)" for an FAQ; "(part of Forces of Fantasy)" for an army book.
function describe(item: Item | undefined, byKey: Map<string, Item>): string {
  if (item?.kind !== "package") return "";
  if (item.corrects?.length) return `(corrects ${item.corrects.map((k) => byKey.get(k)?.name ?? k).join(", ")}${item.version ? `, ${item.version}` : ""})`;
  if (item.partOf) return `(in ${byKey.get(item.partOf)?.name ?? item.partOf})`;
  return "";
}

// Army list first, then a name and the points; Start opens the list.
function NewList({ data, context, lists, onMade }: { data: AppData; context: Context; lists: ArmyList[]; onMade: (r: Roster) => void }) {
  const [list, setList] = useState(lists[0]?.key ?? "");
  const [name, setName] = useState("");
  const [target, setTarget] = useState(1000);
  if (lists.length === 0) return <p className="hint">Switch on an army book above to start a list.</p>;
  const make = async () => {
    const armyList = lists.find((l) => l.key === list) ?? lists[0];
    const roster = newRoster(name.trim() || `${armyList.name} ${target}`, context, armyList, target, data.items);
    await data.putItem(roster);
    onMade(roster);
  };
  return (
    <div className="form">
      <select value={list} onChange={(e) => setList(e.target.value)}>
        {lists.map((l) => <option key={l.key} value={l.key}>{l.name}</option>)}
      </select>
      <div className="row">
        <input className="filter" placeholder="List name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="row">
        <label className="points">
          <NumberBox value={target} min={0} onChange={setTarget} /> pts
        </label>
        <button className="primary" onClick={make}>Start the list</button>
      </div>
    </div>
  );
}
