// A game: its packages in sections by type (Core rules, Army books, Books, FAQs, House rules,
// Campaign, Not entered yet), or as the books nest; a view picks one section; sections and
// branches fold. Downloads for the whole game.
import { useState } from "react";
import type { Game, Item, Package } from "../../items/items";
import { PACKAGE_TYPES, packageType, type PackageType } from "../../library/package-types";
import { downloadFullYaml, downloadGameYaml, downloadGameZip, gameItems } from "../../library/upload";
import type { AppData } from "../app-data";
import type { Nav } from "../App";
import { saveFile } from "../save-file";
import { ViewMenu } from "../filter-menu";
import { BROWSE_KINDS, isEmpty } from "./BrowseScreen";
import { SwipeRow } from "../swipe";
import { needsOf } from "../../context/context";
import { GameConfig } from "./config/GameConfig";
import { matchName } from "../../items/keys";
import { commonPackage, duplicates, onlyNames, type DuplicateGroup } from "../../library/duplicates";

type View = "sections" | "nesting" | "empty" | "duplicates" | PackageType;

let lastTab: "contents" | "configuration" = "contents"; // kept while the app is open

export function GameScreen({ data, nav, gameKey }: { data: AppData; nav: Nav; gameKey: string }) {
  const [tab, setTab] = useState<"contents" | "configuration">(lastTab);
  const [view, setView] = useState<View>("nesting");
  // "Not entered yet" starts folded: it grows with every book that names things not yet entered.
  const [folded, setFolded] = useState<Set<string>>(new Set(["stubs"]));
  const [, setChanged] = useState(0);
  const game = data.items.find((i): i is Game => i.key === gameKey && i.kind === "game");
  if (!game) return <p>Not on the device any more.</p>;
  const byKey = new Map(data.items.map((i) => [i.key, i]));
  const packages = data.items.filter((i): i is Package => i.kind === "package" && i.game === game.shortName);
  const typeOf = (p: Package) => packageType(p, byKey);
  const present = PACKAGE_TYPES.filter((t) => packages.some((p) => typeOf(p) === t.type));
  // Swiping a package away removes it (and what lives in it) from the device, after a check.
  const remove = async (pkg: Package) => {
    const needing = packages.filter((p) => p.key !== pkg.key && !p.stubsFor && needsOf(p, data.items).includes(pkg.key)).map((p) => p.name);
    const also = needing.length ? `\n\n${needing.join(", ")} need${needing.length === 1 ? "s" : ""} it: names in ${needing.length === 1 ? "it" : "them"} will become “not entered yet”.` : "";
    if (!confirm(`Remove ${pkg.name} and the ${pkg.members.length} items in it from this device?${also}`)) return;
    await data.removePackage(pkg.key);
    setChanged((n) => n + 1);
  };
  const toggle = (id: string) => setFolded((f) => (f.has(id) ? new Set([...f].filter((x) => x !== id)) : new Set([...f, id])));

  return (
    <section>
      <h1>{game.name}</h1>
      <p className="sub">
        Statline {game.statlines.model.join(" ")} · categories {game.categories.join(", ")}
      </p>
      {/* The game's own page holds its configuration, as a tab (owner, 24 Nov). */}
      <nav className="segments">
        <button className={tab === "contents" ? "on" : ""} onClick={() => setTab((lastTab = "contents"))}>Contents</button>
        <button className={tab === "configuration" ? "on" : ""} onClick={() => setTab((lastTab = "configuration"))}>Configuration</button>
      </nav>
      {tab === "configuration" ? (
        <GameConfig data={data} nav={nav} game={game} onSaved={() => setChanged((n) => n + 1)} />
      ) : (
      <>
      <ViewMenu
        options={[{ id: "nesting", label: "As the books nest" }, { id: "sections", label: "All, by type" }, ...present.map((t) => ({ id: t.type, label: t.title })), { id: "empty", label: "Empty" }, { id: "duplicates", label: "Same in several books" }]}
        value={view}
        onChange={(v) => setView(v as View)}
      />

      {view === "duplicates" ? (
        <DuplicateList data={data} game={game.shortName} nav={nav} onDone={() => setChanged((n) => n + 1)} />
      ) : view === "empty" ? (
        <EmptyList packages={packages.filter((p) => !p.stubsFor)} items={data.items} nav={nav} />
      ) : view === "nesting" ? (
        sectionsOf(packages.filter((p) => !p.partOf && !p.stubsFor)).map(([section, tops]) => (
          <div key={section ?? ""}>
            {section && (
              <h2 className="fold" onClick={() => toggle("section:" + section)}>
                {folded.has("section:" + section) ? "▸" : "▾"} {section}
              </h2>
            )}
            {!folded.has("section:" + section) && (
              <ul className="list">
                {tops.map((p) => (
                  <Branch key={p.key} pkg={p} all={packages.filter((x) => !x.stubsFor)} nav={nav} depth={0} folded={folded} toggle={toggle} onRemove={remove} />
                ))}
              </ul>
            )}
          </div>
        ))
      ) : (
        present
          .filter((t) => view === "sections" || view === t.type)
          .map((t) => {
            const inSection = packages.filter((p) => typeOf(p) === t.type);
            const open = view === t.type || !folded.has(t.type);
            return (
              <div key={t.type}>
                <h2 className="fold" onClick={() => toggle(t.type)}>
                  {open ? "▾" : "▸"} {t.title} <span className="sub">{t.type === "stubs" ? inSection.reduce((n, p) => n + p.members.length, 0) + " names" : inSection.length}</span>
                </h2>
                {open && t.type === "stubs" && <StubList packages={inSection} items={data.items} nav={nav} />}
                {open && t.type !== "stubs" && (
                  <ul className="list">
                    {inSection.map((p) => <PackageButton key={p.key} pkg={p} items={data.items} nav={nav} onRemove={remove} />)}
                  </ul>
                )}
              </div>
            );
          })
      )}

      <h2>Everything in the game, across books</h2>
      <div className="buttons">
        {BROWSE_KINDS.map((k) => (
          <button key={k.kind} onClick={() => nav.open({ name: "browse", game: game.shortName, kind: k.kind })}>{k.title}</button>
        ))}
      </div>

      <h2>Download the whole game</h2>
      <div className="buttons">
        <button onClick={() => saveFile(downloadGameZip(data.items, game))}>Folder (.zip)</button>
        <button onClick={() => saveFile(downloadGameYaml(data.items, game))}>One file (.yaml)</button>
        <button onClick={() => saveFile(downloadFullYaml(gameItems(data.items, game), `${game.shortName}-stored.yaml`))}>Stored form (backup YAML)</button>
      </div>
      </>
      )}
    </section>
  );
}

// Items entered with nothing beyond a name (placeholders), by the package they're in (owner, 23 Nov).
// "Not entered yet" is different: names the app found and stubbed.
function EmptyList({ packages, items, nav }: { packages: Package[]; items: Item[]; nav: Nav }) {
  const byKey = new Map(items.map((i) => [i.key, i]));
  const rows = packages
    .map((p) => ({ pkg: p, empty: p.members.map((k) => byKey.get(k)).filter((i): i is Item => !!i && i.status !== "stub" && isEmpty(i)) }))
    .filter((r) => r.empty.length > 0);
  if (rows.length === 0) return <p className="hint">Nothing empty: every item has something in it.</p>;
  return (
    <>
      {rows.map(({ pkg, empty }) => (
        <details key={pkg.key} className="browse-group">
          <summary>
            <h2>{pkg.name} <span className="sub">{empty.length}</span></h2>
          </summary>
          <ul className="plain">
            {empty.map((i) => (
              <li key={i.key}>
                <button className="link" onClick={() => nav.open({ name: "item", key: i.key })}>{i.name}</button>
                <span className="sub"> {i.kind.replace("-", " ")}</span>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </>
  );
}

function PackageButton({ pkg, items, nav, onRemove }: { pkg: Package; items: Item[]; nav: Nav; onRemove: (p: Package) => void }) {
  return (
    <li>
      <SwipeRow action="Remove" onAction={() => onRemove(pkg)}>
        <button onClick={() => nav.open({ name: "package", key: pkg.key })}>
          <span className="title">{pkg.name}</span>
          <span className="sub">
            {pkg.partOf ? `in ${nameOf(pkg.partOf, items)} · ` : ""}
            {pkg.members.length} items
          </span>
        </button>
      </SwipeRow>
    </li>
  );
}

// Top-level packages under their Library heading ("App specific"); those with none come first.
function sectionsOf(packages: Package[]): [string | undefined, Package[]][] {
  const groups = new Map<string | undefined, Package[]>();
  for (const p of packages) groups.set(p.section, [...(groups.get(p.section) ?? []), p]);
  return [...groups].sort(([a], [b]) => (a === undefined ? -1 : b === undefined ? 1 : a.localeCompare(b)));
}

function Branch(props: { pkg: Package; all: Package[]; nav: Nav; depth: number; folded: Set<string>; toggle: (id: string) => void; onRemove: (p: Package) => void }) {
  const { pkg, all, nav, depth, folded, toggle, onRemove } = props;
  const children = all.filter((p) => p.partOf === pkg.key);
  const open = !folded.has(pkg.key);
  return (
    <>
      <li className="branch" style={{ paddingLeft: depth * 18 }}>
        {children.length > 0 ? <button className="twisty" onClick={() => toggle(pkg.key)}>{open ? "▾" : "▸"}</button> : <span className="twisty" />}
        <SwipeRow action="Remove" onAction={() => onRemove(pkg)}>
          <button onClick={() => nav.open({ name: "package", key: pkg.key })}>
            <span className="title">{pkg.name}</span>
            <span className="sub">{pkg.layer} · {pkg.members.length} items</span>
          </button>
        </SwipeRow>
      </li>
      {open && children.map((c) => <Branch key={c.key} {...props} pkg={c} depth={depth + 1} />)}
    </>
  );
}

// The same thing entered in several books, found by what it holds (owner, 20 Dec). Each group shows
// the names it goes by and their books; the owner ticks the names to make one and picks the name to
// keep. Nothing merges unless chosen.
function DuplicateList({ data, game, nav, onDone }: { data: AppData; game: string; nav: Nav; onDone: () => void }) {
  const groups = duplicates(data.items, game);
  if (groups.length === 0) return <p className="hint">Nothing is entered the same in more than one book.</p>;
  const oneName = groups.filter((g) => g.names.length === 1);
  const several = groups.filter((g) => g.names.length > 1);
  return (
    <>
      <p className="hint">The same stats and rules in more than one book (special rules: the same words). Make one keeps a single copy for every book to use; the other names stay as aliases.</p>
      {oneName.length > 0 && <h2>Same name <span className="sub">{oneName.length}</span></h2>}
      {oneName.map((g) => <DuplicateCard key={g.copies[0].key} group={g} data={data} game={game} nav={nav} onDone={onDone} />)}
      {several.length > 0 && <h2>Under different names <span className="sub">{several.length}</span></h2>}
      {several.map((g) => <DuplicateCard key={g.copies[0].key} group={g} data={data} game={game} nav={nav} onDone={onDone} />)}
    </>
  );
}

function DuplicateCard({ group, data, game, nav, onDone }: { group: DuplicateGroup; data: AppData; game: string; nav: Nav; onDone: () => void }) {
  const [ticked, setTicked] = useState<string[]>([group.names[0]]);
  const [keep, setKeep] = useState(group.names[0]);
  const chosen = onlyNames(group, ticked);
  const keepName = ticked.includes(keep) ? keep : ticked[0];
  const tick = (name: string) => setTicked((t) => (t.includes(name) ? t.filter((n) => n !== name) : [...t, name]));
  const booksOf = (copies: Item[]) => copies.map((c) => nameOf(c.homePackage ?? "", data.items)).join(", ");
  const make = async () => {
    const into = commonPackage(data.items, game, chosen);
    if (!into) return alert("There's no app additions book to put it in.");
    const aliases = chosen.names.filter((n) => n !== keepName);
    if (!confirm(`Make ${keepName} one, in ${into.name}?\n\nThe copies in ${booksOf(chosen.copies)} become one; every book then uses it${aliases.length ? `, and ${aliases.join(", ")} become${aliases.length === 1 ? "s" : ""} an alias` : ""}. The other pages are kept in its notes.`)) return;
    await data.makeOne(chosen, into.key, keepName);
    onDone();
  };
  return (
    <div className="clash">
      <span className="sub">{group.kind.replace("-", " ")}{group.wordingDiffers ? " · wording differs" : ""}</span>
      {group.names.map((name) => {
        const copies = group.copies.filter((c) => matchName(c.name) === matchName(name));
        return (
          <label key={name} className="choice">
            <input type="checkbox" checked={ticked.includes(name)} onChange={() => tick(name)} />
            <span>
              <button className="link" onClick={() => nav.open({ name: "item", key: copies[0].key })}>{name}</button>
              <span className="sub"> {booksOf(copies)}</span>
            </span>
          </label>
        );
      })}
      {group.oddOnes.length > 0 && <p className="sub">Also called this, but different: {group.oddOnes.map((o) => `${o.name} (${nameOf(o.homePackage ?? "", data.items)})`).join(", ")}</p>}
      {ticked.length > 1 && (
        <p>
          Keep the name{" "}
          <select value={keepName} onChange={(e) => setKeep(e.target.value)}>
            {ticked.map((n) => <option key={n}>{n}</option>)}
          </select>
        </p>
      )}
      <button disabled={chosen.copies.length < 2} onClick={make}>Make one</button>
    </div>
  );
}

// Names that match nothing yet, each with where it's named. Entering the real item, in whichever
// package it belongs, replaces the stub; nothing needs moving.
function StubList({ packages, items, nav }: { packages: Package[]; items: Item[]; nav: Nav }) {
  return (
    <>
      <p className="hint">Names used but not entered. Enter each in the package it belongs to (a lore in the rulebook, say) and its stub goes.</p>
      {packages.map((p) => (
        <details key={p.key} className="stub-group">
          <summary>
            Named in {nameOf(p.stubsFor!, items)} <span className="sub">{p.members.length}</span>
          </summary>
          <ul className="plain">
            {p.members.map((k) => (
              <li key={k}>
                <button className="link stub-link" onClick={() => nav.open({ name: "item", key: k })}>{nameOf(k, items)}</button>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </>
  );
}

export function nameOf(key: string, items: Item[]): string {
  return items.find((i) => i.key === key)?.name ?? key;
}
