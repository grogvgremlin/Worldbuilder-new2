// World → your worlds: open one, start one, swipe one away; export one to a file, copy one, or import
// one from a file (owner, 1 Dec). Also the header's world switcher
// (shown on World and Campaign only: kickoff, CLAUDE.md "Where things go").
// Design: design/world-structure.md §2 (a world's kinds are its own content: a new world starts from
// a starter set of kinds, or blank, or the sample to try things on).
import { useRef, useState } from "react";
import { copyWorld, newWorld, removeWorld, thingsIn, worlds, type WorldStart } from "../../../world/world";
import { addWorld, readWorldFile, worldFile } from "../../../packages/world-file";
import { saveFile } from "../../save-file";
import type { AppData } from "../../app-data";
import { SwipeRow } from "../../swipe";
import { itemOf } from "../../../world/lookups";
import { counted } from "../../words";

export function WorldsScreen({ data, onOpen }: { data: AppData; onOpen: (world: string) => void }) {
  const [, setChanged] = useState(0);
  const all = worlds(data.items);

  const remove = async (key: string, name: string) => {
    const count = thingsIn(data.items, key).length;
    if (!confirm(`Remove ${name}${count ? ` and its ${count} thing${count > 1 ? "s" : ""}` : ""}? This can't be undone.`)) return;
    await data.setItems(removeWorld(data.items, key));
    if (data.openWorld === key) await data.setOpenWorld(null);
    setChanged((n) => n + 1);
  };

  // A copy beside it, under the name given (owner, 1 Dec).
  const copy = async (key: string, name: string) => {
    const asked = prompt("Name for the copy:", `${name} (copy)`);
    if (!asked?.trim()) return;
    const made = copyWorld(data.items, key, asked);
    await data.setItems(made.items);
    setChanged((n) => n + 1);
  };

  return (
    <section>
      <h1>Worlds</h1>
      {all.length === 0 && <p className="hint">No world yet. Start one below, or try the sample.</p>}
      <ul className="list">
        {all.map((w) => (
          <li key={w.key}>
            <SwipeRow action="Remove" onAction={() => remove(w.key, w.name)}>
              <button onClick={() => onOpen(w.key)}>
                <span className="title">{w.name}{data.openWorld === w.key ? " ✓" : ""}</span>
                <span className="sub">{thingsIn(data.items, w.key).length} items{w.description ? ` · ${w.description}` : ""}</span>
              </button>
            </SwipeRow>
            <div className="row-links">
              <button className="link" onClick={() => saveFile(worldFile(data.items, w.key))}>Export</button>
              <button className="link" onClick={() => copy(w.key, w.name)}>Copy</button>
            </div>
          </li>
        ))}
      </ul>
      <NewWorld data={data} onMade={onOpen} />
      <ImportWorld data={data} onMade={onOpen} />
    </section>
  );
}

const STARTS: { id: WorldStart; label: string; about: string }[] = [
  { id: "starter", label: "Starter", about: "One item template, Place (add fields to an item as you need them); \"in\" to put items inside items, and \"in area\" for groups." },
  { id: "sample", label: "Sample", about: "The starter plus a few made-up provinces, towns and groups, to try things on." },
  { id: "blank", label: "Blank", about: "Nothing: make your own item templates first." },
];

function NewWorld({ data, onMade }: { data: AppData; onMade: (world: string) => void }) {
  const [name, setName] = useState("");
  const [start, setStart] = useState<WorldStart>("starter");
  const make = async () => {
    const made = newWorld(data.items, name || (start === "sample" ? "Averland borders" : "New world"), start);
    await data.setItems([...data.items, ...made]);
    onMade(made[0].key);
  };
  return (
    <div className="form">
      <h2>New world</h2>
      <input className="filter" placeholder="Name (e.g. The Old World, 2524)" value={name} onChange={(e) => setName(e.target.value)} />
      <div className="chips">
        {STARTS.map((s) => (
          <button key={s.id} className={start === s.id ? "on" : ""} onClick={() => setStart(s.id)}>{s.label}</button>
        ))}
      </div>
      <p className="sub">{STARTS.find((s) => s.id === start)!.about}</p>
      <div className="buttons">
        <button className="primary" onClick={make}>Start</button>
      </div>
    </div>
  );
}

// Import a world (owner, 1 Dec): a file exported here (YAML), the same as JSON, or a backup holding one
// world. A world already here with the same key: asked whether to replace it or add this beside it.
function ImportWorld({ data, onMade }: { data: AppData; onMade: (world: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const read = async (file: File | undefined) => {
    if (!file) return;
    const got = readWorldFile(await file.text());
    if (!got.world) return alert(`Not imported:\n${got.problems.join("\n")}`);
    const here = itemOf(data.items, got.world);
    const clash = here && confirm(`${here.name} is here already.\n\nOK: replace it with the file.\nCancel: add the file as a copy beside it.`) ? "replace" : "copy";
    const made = addWorld(data.items, got.items, got.world, clash);
    await data.setItems(made.items);
    if (got.problems.length) alert(`Imported, but ${counted(got.problems.length, "item was", "items were")} left out:\n${got.problems.slice(0, 10).join("\n")}`);
    if (input.current) input.current.value = "";
    onMade(made.key);
  };
  return (
    <div className="form">
      <h2>Import a world</h2>
      <p className="sub">A world exported from here (a .world.yaml file), or the same as JSON. Each world's Export, above, makes one.</p>
      <div className="buttons">
        <button onClick={() => input.current?.click()}>Import a world…</button>
      </div>
      <input ref={input} type="file" hidden onChange={(e) => read(e.target.files?.[0])} />
    </div>
  );
}
