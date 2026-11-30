// The colours outlines are drawn in, in one place, so a key's dot is the colour of what it stands for
// (owner, 26 Nov: "the dots … should be the same colour as the container").
import type { Thing } from "../../../items/items";

const GROUP_COLOUR = "#b07a1f"; // groups: dashed
const TREE_COLOURS = ["#2f6f8f", "#6b8f2f", "#8f2f5e"]; // other trees: dotted, one colour each

// A container's outline: its own colour if set, else a group's, else its tree's (by the tree's place
// among the other trees).
export function colourOf(thing: Thing, by: "group" | "tree", treeIndex: number): string {
  if (thing.colour) return thing.colour;
  if (by === "group") return GROUP_COLOUR;
  return TREE_COLOURS[Math.max(0, treeIndex) % 3];
}
