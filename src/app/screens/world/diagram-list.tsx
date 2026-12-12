// The Diagram's List view (owner, 28 Nov: "have a tab in diagrams which has a couple of views"): the
// same view (a tree, networks, groups) as lists, to move items in and out of scope in bulk.
//   - In scope and Out of scope, each grouped by kind (flavours under their kind), folding;
//   - tap to select (several), double-tap to open; Take n out / Bring n in for what's selected;
//   - a network: its connectors, and the link containers that hold them;
//   - with Show all, Everything else (owner, 11 Dec): every item in none of the above, saying where it
//     is instead (another tree, a network, a group), to open;
//   - at the bottom, Loose (owner, 30 Nov): items in no tree, no group and no network; those this view
//     takes can be brought in from there too.
// Bringing into a network puts items in its workspace, to be connected (owner); taking out removes
// their connectors of the types shown (asked first). Core: places.ts, network.ts, groups.ts.
import { useRef, useState } from "react";
import type { Link, Thing } from "../../../items/items";
import { kindTree } from "../../../world/kinds";
import { iconOf, knownAs } from "../../../world/kinds";
import { linkContainersIn } from "./link-lines";
import { fieldSummary, linkTitle } from "../../../world/links";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { useFoldAll } from "./fold-all";
import { DOUBLE_TAP_MS } from "./gestures";
import { BringInButton, PickBar, type IntoChoice } from "./scope-panel";
import { KindLead } from "./icon-look";

type Row = { key: string; thing: Thing; note?: string }; // key: what the view calls it (a group view: "group::member")

export function DiagramList({ data, nav, world, inScope, outOfScope, loose, connectors, onBringIn, onTakeOut, network, into, onNew, elsewhere, takes }: {
  data: AppData;
  nav: Nav;
  world: string;
  inScope: Row[];
  outOfScope: Thing[];
  loose: Thing[];
  connectors: Link[];
  onBringIn: (keys: string[]) => void;
  onTakeOut: (keys: string[]) => void;
  network: boolean;
  into?: IntoChoice; // a group view: which group Bring in puts them in
  // A new item of a template (owner, 10 Dec: "a make item instance button"): in this view, or loose.
  onNew?: (kind: string | undefined, inView: boolean) => void;
  takes?: string[]; // the templates this view takes (undefined: any)
  elsewhere?: { thing: Thing; where: string }[]; // Show all: everything not in the sections above
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [making, setMaking] = useState(false);
  const pickedIn = picked.filter((k) => inScope.some((r) => r.key === k));
  const pickedOut = picked.filter((k) => outOfScope.some((t) => t.key === k));
  const pickedLoose = pickedOut.filter((k) => loose.some((t) => t.key === k)); // loose and this view takes them
  // A row key is the item's, or "group::item" in a group view.
  const open = (key: string) => nav.open({ name: "place", key: key.includes("::") ? key.slice(key.indexOf("::") + 2) : key });
  const containers = linkContainersIn(data.items, world).filter((c) => connectors.some((l) => l.partOf?.includes(c.key)));
  return (
    <div className="diagram-list">
      {/* One button, then where and what (owner, 12 Dec: "change the new item dropdowns to a button with pop
          up - first option in, out, loose which sets the filter on the kinds allowed"). */}
      {onNew && <div className="buttons"><button onClick={() => setMaking(true)}>+ New item…</button></div>}
      {making && onNew && <NewItemPopup data={data} world={world} takes={takes} onClose={() => setMaking(false)} onPick={(k, inView) => (setMaking(false), onNew(k, inView))} />}
      <section>
        <h3>In scope ({inScope.length})</h3>
        <PickBar shown={pickedIn.length > 0} picked={pickedIn} onOpen={open} onClear={() => setPicked([])}>
          <button className="primary" onClick={() => (onTakeOut(pickedIn), setPicked([]))}>Take {pickedIn.length} out of scope</button>
        </PickBar>
        <Grouped data={data} world={world} rows={inScope} picked={picked} onPick={setPicked} onOpen={(k) => nav.open({ name: "place", key: k })} onEdit={(k) => nav.open({ name: "place", key: k, edit: true })} onNew={onNew && ((k) => onNew(k, true))} />
      </section>
      <section>
        <h3>Out of scope ({outOfScope.length})</h3>
        <PickBar shown={pickedOut.length > 0} picked={pickedOut} onOpen={open} onClear={() => setPicked([])}>
          <BringInButton count={pickedOut.length} network={network} into={into} onClick={() => (onBringIn(pickedOut), setPicked([]))} />
        </PickBar>
        <Grouped data={data} world={world} rows={outOfScope.map((t) => ({ key: t.key, thing: t }))} picked={picked} onPick={setPicked} onOpen={(k) => nav.open({ name: "place", key: k })} onEdit={(k) => nav.open({ name: "place", key: k, edit: true })} />
      </section>
      {network && (
        <section>
          <h3>Connectors ({connectors.length})</h3>
          <ul className="list">
            {connectors.map((l) => (
              <li key={l.key}>
                <button onClick={() => nav.open({ name: "link", key: l.key })}>
                  <span className="title">{linkTitle(data.items, l)}</span>
                  {l.fields?.length ? <span className="sub">{fieldSummary(data.items, l)}</span> : null}
                </button>
              </li>
            ))}
          </ul>
          <h3>Link containers ({containers.length})</h3>
          <ul className="list">
            {containers.map((c) => (
              <li key={c.key}>
                <button onClick={() => nav.open({ name: "place", key: c.key })}>
                  <span className="title">{iconOf(data.items, c)} {c.name}</span>
                  <span className="sub">{connectors.filter((l) => l.partOf?.includes(c.key)).length} of these connectors</span>
                </button>
              </li>
            ))}
          </ul>
          {containers.length === 0 && <p className="sub">None holds these connectors yet (select lines on the Diagram → Link container…).</p>}
        </section>
      )}
      {elsewhere && (
        <section className="elsewhere">
          <h3>Everything else ({elsewhere.length})</h3>
          <p className="sub">Not in this view, not out of scope here and not loose: in another tree, a network or a group, or not taken by this view. Tap twice to open.</p>
          <Grouped data={data} world={world} rows={elsewhere.map((e) => ({ key: e.thing.key, thing: e.thing, note: e.where }))} picked={picked} onPick={setPicked} onOpen={(k) => nav.open({ name: "place", key: k })} onEdit={(k) => nav.open({ name: "place", key: k, edit: true })} />
        </section>
      )}
      <section>
        <h3>Loose ({loose.length})</h3>
        <p className="sub">In no tree, no group and no network.</p>
        <PickBar shown={pickedLoose.length > 0} picked={pickedLoose} onOpen={open} onClear={() => setPicked([])}>
          <BringInButton count={pickedLoose.length} network={network} into={into} onClick={() => (onBringIn(pickedLoose), setPicked([]))} />
        </PickBar>
        <Grouped data={data} world={world} rows={loose.map((t) => ({ key: t.key, thing: t, note: outOfScope.some((o) => o.key === t.key) ? undefined : "this view doesn't take it" }))} picked={picked} onPick={setPicked} onOpen={(k) => nav.open({ name: "place", key: k })} onEdit={(k) => nav.open({ name: "place", key: k, edit: true })} onNew={onNew && ((k) => onNew(k, false))} />
      </section>
    </div>
  );
}

// Rows grouped by their item's first kind, flavours under their kind, each folding.
function Grouped({ data, world, rows, picked, onPick, onOpen, onEdit, onNew }: { data: AppData; world: string; rows: Row[]; picked: string[]; onPick: (keys: string[]) => void; onOpen: (thing: string) => void; onEdit: (thing: string) => void; onNew?: (kind: string | undefined) => void }) {
  const folds = useFoldAll();
  const lastTap = useRef<{ key: string; time: number } | null>(null);
  const groups = kindTree(data.items, world)
    .map(({ kind, depth }) => ({ id: kind.key, title: `${kind.icon ?? ""} ${kind.name}`, depth, list: rows.filter((r) => r.thing.kinds[0] === kind.key).sort((a, b) => a.thing.name.localeCompare(b.thing.name)) }))
    .concat([{ id: "none", title: "No item template", depth: 0, list: rows.filter((r) => r.thing.kinds.length === 0) }])
    .filter((g) => g.list.length > 0);
  const tap = (row: Row) => {
    const before = lastTap.current;
    if (before && before.key === row.key && Date.now() - before.time < DOUBLE_TAP_MS) {
      lastTap.current = null;
      return onOpen(row.thing.key);
    }
    lastTap.current = { key: row.key, time: Date.now() };
    onPick(picked.includes(row.key) ? picked.filter((k) => k !== row.key) : [...picked, row.key]);
  };
  if (rows.length === 0) return <p className="sub">None.</p>;
  return (
    <>
      <p className="sub">{folds.controls}</p>
      {groups.map((g) => (
        <details key={`${g.id}|${folds.epoch}`} className="fold" open={folds.openFor(true)} style={{ marginLeft: g.depth * 12 }}>
          <summary>
            {g.title} ({g.list.length})
            {/* One more of this template, made here (owner, 10 Dec). */}
            {onNew && <button className="link row-new" onClick={(e) => (e.preventDefault(), onNew(g.id === "none" ? undefined : g.id))}>+ New</button>}
          </summary>
          <ul className="plain">
            {g.list.map((r) => (
              <li key={r.key} className="scope-line">
                {/* Its name, and the template name it goes by (owner, 8 Dec: "in lists show the 'known as'"). */}
                <button className={"area-row scope-row" + (picked.includes(r.key) ? " on" : "")} onClick={() => tap(r)}>
                  {iconOf(data.items, r.thing)} {r.thing.name}
                  {knownAs(data.items, r.thing).length > 0 && <span className="sub known-as"> · {knownAs(data.items, r.thing).join(", ")}</span>}
                  {r.note ? <span className="sub"> · {r.note}</span> : null}
                </button>
                {/* Straight to its card, editing (owner, 8 Dec: "go directly to edit"). */}
                <button className="link row-edit" onClick={() => onEdit(r.thing.key)}>Edit</button>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </>
  );
}

// "+ New item…" (owner, 12 Dec): first where it goes (In this view, Out of scope, Loose), which sets the
// templates offered (in or out: those this view takes; loose: any), then the template, flavours under
// their parents.
type Where = "in" | "out" | "loose";
function NewItemPopup({ data, world, takes, onPick, onClose }: { data: AppData; world: string; takes?: string[]; onPick: (kind: string | undefined, inView: boolean) => void; onClose: () => void }) {
  const [where, setWhere] = useState<Where>("in");
  const offered = kindTree(data.items, world).filter(({ kind }) => where === "loose" || !takes || takes.includes(kind.key));
  const words: Record<Where, string> = { in: "In this view", out: "Out of scope", loose: "Loose" };
  const about: Record<Where, string> = {
    in: "Placed in this view, at its top: the templates it takes.",
    out: "Made but not put in this view (it can be brought in later): the templates it takes.",
    loose: "In no tree, group or network: any template.",
  };
  return (
    <div className="popup-back" onClick={onClose}>
      <div className="popup" onClick={(e) => e.stopPropagation()}>
        <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
        <h3>A new item</h3>
        <nav className="segments small">
          {(Object.keys(words) as Where[]).map((w) => <button key={w} className={where === w ? "on" : ""} onClick={() => setWhere(w)}>{words[w]}</button>)}
        </nav>
        <p className="sub">{about[where]}</p>
        <ul className="list new-item-kinds">
          {offered.map(({ kind, depth }) => (
            <li key={kind.key}>
              <button onClick={() => onPick(kind.key, where === "in")} style={depth ? { paddingLeft: `${12 + depth * 16}px` } : undefined}>
                <span className="title"><KindLead icon={kind.icon} look={kind.look} />{depth ? "↳ " : ""}{kind.name}</span>
              </button>
            </li>
          ))}
          {where === "loose" && <li><button onClick={() => onPick(undefined, false)}><span className="title">No item template</span></button></li>}
        </ul>
        {offered.length === 0 && <p className="sub">This view takes no template yet.</p>}
      </div>
    </div>
  );
}
