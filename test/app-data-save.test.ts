// A save the device refuses (owner, 6 Dec: a world's items gone): the app says so, once, rather than
// carrying on as if it were kept. The store itself changes nothing (store-database.test.ts).
import { expect, it } from "vitest";
import { AppData } from "../src/app/app-data";
import { MemoryStore } from "../src/store/store";
import type { Item } from "../src/items/items";

class RefusingStore extends MemoryStore {
  refuse = false;
  async replaceItems(items: Item[]) {
    if (this.refuse) throw new Error("DataCloneError");
    return super.replaceItems(items);
  }
}

it("a refused save is reported, not thrown, and nothing stored changes", async () => {
  const store = new RefusingStore();
  const data = new AppData(store);
  await data.load();
  const told: string[] = [];
  data.onSaveProblem = (message) => told.push(message);
  const before = await store.listItems();
  store.refuse = true;
  await data.setItems([...data.items, { key: "x", kind: "sandbox", name: "X", world: true }]);
  expect(told).toHaveLength(1);
  expect(told[0]).toMatch(/not saved/i);
  expect(await store.listItems()).toEqual(before);
});
