// Every item of one kind in a game, across all its books, grouped by what the viewer picks:
// the book it lives in, the source it cites, its type, or whether it's entered yet.
// Data structure: rebuild/data-structure.md §9 (views on top of the stored items).
import { useState } from "react";
import type { ArmyList, Item, Source } from "../../items/items";
import { byDate, entryLine, hasTag, kindOf, tagsIn, yearOf } from "../../library/bibliography";
import type { AppData } from "../app-data";
import type { Nav } from "../App";
import { ViewMenu } from "../filter-menu";
import { nameOf } from "./GameScreen";

export type BrowseKind = "special-rule" | "equipment" | "magic-item" | "spell" | "lore" | "unit" | "race-profile" | "source" | "patch";

export const BROWSE_KINDS: { kind: BrowseKind; title: string }[] = [
  { kind: "special-rule", title: "Rules" },
  { kind: "equipment", title: "Equipment" },
  { kind: "magic-item", title: "Magic items" },
  { kind: "spell", title: "Spells" },
  { kind: "lore", title: "Lores" },
  { kind: "unit", title: "Units" },
  { kind: "race-profile", title: "Races" },
  { kind: "source", title: "Bibliography" },
  { kind: "patch", title: "Patches" },
];

// Groups opened in Browse, kept while the app is open.
const openGroups = new Set<string>();

type GroupBy = "book" | "source" | "type" | "status" | "kind" | "tag" | "year";
const GROUPINGS: { by: GroupBy; title: string }[] = [
  { by: "book", title: "Book" },
  { by: "source", title: "Source cited" },
  { by: "type", title: "Type" },
  { by: "status", title: "Entered or not" },
];
// The bibliography's own groupings (owner, 19 Dec: tags to filter by, "Empire entries").
const SOURCE_GROUPINGS: { by: GroupBy; title: string }[] = [
  { by: "kind", title: "Kind" },
  { by: "tag", title: "Tag" },
  { by: "year", title: "Year" },
];

export function BrowseScreen({ data, nav, game, kind }: { data: AppData; nav: Nav; game: string; kind: BrowseKind }) {
  const isBibliography = kind === "source";
  const groupings = isBibliography ? SOURCE_GROUPINGS : GROUPINGS;
  const [by, setBy] = useState<GroupBy>(isBibliography ? "kind" : "book");
  const [filter, setFilter] = useState("");
  const [tag, setTag] = useState("");
  const ofKind = data.items.filter((i) => i.kind === kind && i.key.startsWith(game + "."));
  const tags = isBibliography ? tagsIn(ofKind as Source[]) : [];
  const items = ofKind
    .filter((i) => i.name.toLowerCase().includes(filter.trim().toLowerCase()))
    .filter((i) => i.kind !== "source" || hasTag(i, tag));
  const categoryOf = new Map(data.items.filter((i): i is ArmyList => i.kind === "army-list").flatMap((l) => l.entries.map((e) => [e.unit, e.category] as const)));
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    for (const label of groupLabels(item, by, data.items, categoryOf)) groups.set(label, [...(groups.get(label) ?? []), item]);
  }
  return (
    <section>
      <h1>{BROWSE_KINDS.find((k) => k.kind === kind)!.title}</h1>
      <ViewMenu options={groupings.map((g) => ({ id: g.by, label: g.by === "status" ? g.title : `By ${g.title.toLowerCase()}` }))} value={by} onChange={(v) => setBy(v as GroupBy)} />
      <input className="filter" placeholder="Filter by name" value={filter} onChange={(e) => setFilter(e.target.value)} />
      {tags.length > 0 && (
        <select className="filter" value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Filter by tag">
          <option value="">Every tag</option>
          {tags.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      )}
      {[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([label, list]) => (
        // Each group folds; open ones stay open when you come back (owner, 23 Nov). A filter opens them all.
        <details
          key={`${label}|${filter !== ""}`}
          className="browse-group"
          open={filter !== "" || tag !== "" || groups.size === 1 || openGroups.has(`${kind}|${by}|${label}`)}
          onToggle={(e) => {
            const id = `${kind}|${by}|${label}`;
            if ((e.target as HTMLDetailsElement).open) openGroups.add(id);
            else openGroups.delete(id);
          }}
        >
          <summary>
            <h2>{label} <span className="sub">{list.length}</span></h2>
          </summary>
          <ul className="plain">
            {list.sort((a, b) => (a.kind === "source" && b.kind === "source" ? byDate(a, b) : a.name.localeCompare(b.name))).map((i) => (
              <li key={i.key}>
                <button className={"link" + (i.status === "stub" ? " stub-link" : "")} onClick={() => nav.open({ name: "item", key: i.key })}>{i.name}</button>
                {i.kind === "source" && entryLine(i, data.items) && <span className="sub"> {entryLine(i, data.items)}</span>}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}

// The groups an item shows in: one, or for a bibliography entry by tag, one per tag.
function groupLabels(item: Item, by: GroupBy, all: Item[], categoryOf: Map<string, string>): string[] {
  if (item.kind === "source" && by === "kind") return [kindOf(item, all)];
  if (item.kind === "source" && by === "tag") return item.tags?.length ? item.tags : ["No tags"];
  if (item.kind === "source" && by === "year") return [yearOf(item) ?? "No date"];
  return [groupLabel(item, by, all, categoryOf)];
}

function groupLabel(item: Item, by: GroupBy, all: Item[], categoryOf: Map<string, string>): string {
  if (by === "book") return item.homePackage ? nameOf(item.homePackage, all) : "—";
  if (by === "source") return item.reference?.source ?? "No source given";
  if (by === "status") return item.status === "stub" ? "Not entered yet" : isEmpty(item) ? "Empty: a placeholder" : "Entered";
  if (item.kind === "special-rule") return item.ruleType ?? "No type given";
  if (item.kind === "equipment") return item.type ?? "No type given";
  if (item.kind === "magic-item") return item.type || "No type given";
  if (item.kind === "spell") return item.spellType ?? "No type given";
  if (item.kind === "unit") return item.class === "mount" ? "Mount" : categoryOf.get(item.key) ?? "No category";
  if (item.kind === "race-profile") return Object.values(item.profile)[0] ?? "—";
  if (item.kind === "source") return item.sourceKind ?? "No kind given";
  if (item.kind === "patch") return "Changes " + [...new Set(item.changes.map((c) => c.targetKind.replace("-", " ")))].join(", ");
  return "—";
}

// An item that's entered but has nothing in it yet beyond its name: a placeholder (owner, 23 Nov).
// Not the same as "not entered yet", which is a name the app found and stubbed.
export function isEmpty(item: Item): boolean {
  const blank = (v: unknown) => v === undefined || v === "" || (Array.isArray(v) && v.length === 0) || (typeof v === "object" && v !== null && Object.keys(v).length === 0);
  if (item.kind === "special-rule") return blank(item.text) && blank(item.effectsAsWritten);
  if (item.kind === "equipment") return blank(item.text) && blank(item.stats) && blank(item.rules) && blank(item.cost) && blank(item.countsAs) && blank(item.save) && blank(item.range);
  if (item.kind === "magic-item") return blank(item.text) && blank(item.stats) && blank(item.rules) && blank(item.cost);
  if (item.kind === "spell") return blank(item.text) && blank(item.castingValue);
  if (item.kind === "lore") return item.spells.length === 0;
  if (item.kind === "race-profile") return blank(item.stats) && blank(item.rules);
  if (item.kind === "unit") return blank(item.rows[0].stats) && blank(item.rows[0].cost) && !item.inherits;
  if (item.kind === "source") return blank(item.sourceKind) && blank(item.by) && blank(item.published) && blank(item.link);
  return false;
}
