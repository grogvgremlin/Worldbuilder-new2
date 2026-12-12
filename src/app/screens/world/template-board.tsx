// Kinds → Item templates → Board (owner, 11 Dec; 12 Dec: flavours indented in their groups, and a choice
// of which groups show). The board itself is board.tsx, shared by every Kinds list.
import type { Item } from "../../../items/items";
import type { AppData } from "../../app-data";
import type { Nav } from "../../App";
import { Board } from "./board";
import { templateSource } from "./board-sources";

export function TemplateBoard({ data, nav, world, save, showTucked, only }: { data: AppData; nav: Nav; world: string; save: (items: Item[]) => Promise<unknown>; showTucked: boolean; only?: (key: string) => boolean }) {
  return <Board source={templateSource(data.items, nav, world, showTucked, only)} items={data.items} save={save} />;
}
