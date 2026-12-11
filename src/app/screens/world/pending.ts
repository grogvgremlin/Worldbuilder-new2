// Creating through the edit card (owner, 28 Nov: "wherever 'create new' is found it should bring up
// the edit card for the thing being created"). Where a thing is made from somewhere (the Diagram,
// a pop-up), what should happen to it once made (pinned where tapped, put inside a box, connected,
// added to a group) waits here under a token; the card runs it when the thing is saved, with a name.
// Then Back returns to where it was made. Kept while the app is open.
import type { Item } from "../../../items/items";

type Then = (items: Item[], key: string) => Item[];
const waiting = new Map<string, Then>();
let next = 1;

export function whenMade(then: Then): string {
  const token = `made-${next++}`;
  waiting.set(token, then);
  return token;
}

// Runs (once) what was waiting on this token, if anything.
export function settle(token: string | undefined, items: Item[], key: string): Item[] {
  if (!token) return items;
  const then = waiting.get(token);
  waiting.delete(token);
  return then ? then(items, key) : items;
}

// A card not yet saved (no name) kept while you go elsewhere and come back (owner, 11 Dec: "Clicking
// the model on an unsaved (or at least unnamed) event sent it back to a completely fresh page"). Held
// against its screen on the stack, so it goes when that screen does.
const drafts = new WeakMap<object, Item>();

export function holdDraft(screen: object | undefined, item: Item): void {
  if (screen) drafts.set(screen, item);
}

export function heldDraft<T extends Item>(screen: object | undefined): T | undefined {
  return screen ? (drafts.get(screen) as T | undefined) : undefined;
}
