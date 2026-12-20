// World → Diagram: a tree drawn as boxes, across or down, arranged by hand (owner, 25–26 Nov).
// Tap a box to select it (tap more for a bulk move); double-tap it to open the item; double-tap
// empty space for a new item there (inside the one selected box, if one is).
// Two ways to drag (everything selected moves together if the box dragged is selected):
//   - Arrange: move boxes where you like, each branch following or not; kept on the world;
//   - Move inside: the same, and dropped on another box they move inside it (on the world's box: to
//     the top). Dropped on empty space they stay where dropped, as in Arrange (owner, 27 Nov: "move
//     inside should just allow holding but not stop arrangement").
//   - Connect: the same, but dropped on another box it connects them instead (owner, 27 Nov: "a third mode
//     … same as move, but just creates a link"): the Join choices open, the dragged box first; the
//     boxes go back where they were. Dropped on empty space they stay where dropped.
// A container's round button folds its branch away (and shows how many are hidden).
// Undo and Redo step back through the moves. Drag the background to pan; pinch or wheel to zoom.
// Design: design/world-structure.md §3 (one parent at a time, no loops: a drop that would make a loop
// is refused), §5 (abstract views laid out by containment); spec/session-20-notes-3.md §0.1 (a
// canvas as another view on the same structure). Layout: src/world/diagram.ts.
import { keepSpansAt } from "../../../world/spans";
import { RenamePopup } from "./rename-popup";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent } from "react";
import type { Item, Link, Thing } from "../../../items/items";
import { bringIntoScope, descendantsOf, differencesOf, holdersOf, isInScope, looseItems, pathOf, removeBranchFromScope, removeFromScope, setParent, setParentWithBranch } from "../../../world/places";
import { elsewhereOf, groupOfBox, kindsOfView, memberOfBox, networkOfThing, outOfScope, treesOfView } from "../../../world/views";
import { addToGroup, membersOf, broughtByGroupIn, collapseNestedGroup, effectiveMembers, excludeFromGroup, groupKindsFor, groupsOf, removeFromGroup, type Brings, type Membership } from "../../../world/groups";
import { cloneLinkKind, kindsForNewItems, linkKindsOf } from "../../../world/kinds";
import { groupKindFor } from "../../../world/bulk";
import { GROUP_FRAME, groupLayout, groupLookOf, moveFrames, moveGroupBoxes, type GroupLook } from "../../../world/diagram";
import { containersGoingWith, join, joinPairs, linkKindStyle, plainLinks as connectorsOf, removeLink } from "../../../world/links";
import { ScopePanel } from "./scope-panel";
import { RouteSidebar } from "./route-sidebar";
import { EventDots, eventRuns, EventsKey, EventsSlider, placesOfRuns, type Geometry } from "./events-on-diagram";
import { worldSettings } from "../../../world/world-settings";
import { groupOutlines, treeOutlines, type Outline } from "../../../world/outlines";
import { colourOf } from "./area-colours";
import { OverlayList, OverlayMenu, type OverlayRow, type OverlaySet } from "./overlays";
import { itemsWithMisfits, flagsIn, knownAs, refusal, tickWithFlavours, withLinkFlavours } from "../../../world/kinds";
import { containerOf } from "../../../world/containers";
import { shownAs, byName } from "../../../world/world";
import { FlagButtons, MisfitList, type FlagView } from "./misfit-list";
import { iconOf, lookOf as iconLookOf } from "../../../world/kinds";
import { DragThumb } from "./board";
import { KindLead } from "./icon-look";
import { linkKindsIn, removeThing, thingsIn, worldOf } from "../../../world/world";
import { arrangedLayout, compactLayout, boxesThatMove, hasHandPlacing, LOOSE_BLOCK, moveBoxes, NODE_H, NODE_W, ROOT, setThumbOffset, thumbOffsets, tidyLayout, type Box, type Direction } from "../../../world/diagram";
import { allOfView, drawnView, useDiagramView, viewKeyOf, ViewPicker, type DiagramView } from "./tree-picker";
import { recall, remember, useKept, useRemembered } from "./remembered";
import { whenMade } from "./pending";
import type { Part } from "./WorldScreen";
import { useUndo } from "./undo";
import { QuickAddPopup } from "./QuickAddPopup";
import { GroupPopup } from "./GroupPopup";
import { JoinPopup } from "./JoinPopup";
import { ContainerBands, containerBands, containerRowId, LINK_CONTAINERS_SET, linkContainerSet, linkContainersIn, LinkBar, LinkContainerPopup, LinkLines, takeResume, linkLines, linkRowId, LINKS_SET, linkSet, markPoints, SitterMarks, type Mark, curvesByLink, type Curve } from "./link-lines";
import { alongLinks, linkStyle, linkTitle, plainLinks } from "../../../world/links";
import { isLoose, isNetwork } from "../../../world/views";
import { rangesToDraw, sittersOffStretch, sittersOnStretch, sitsBeside, spansNear } from "../../../world/positions";
import { alongEntryOf, alongName, alongParts, isAlongKey } from "../../../world/along";
import { selectedLook } from "./selected-look";
import { DOUBLE_TAP_MS, swallowNextClick, tapSlop } from "./gestures";
import { DiagramList } from "./diagram-list";
import { BringsPopup, needsBringsChoice } from "./brings-popup";
import { SplitPopup } from "./split-popup";
import { endRoutePick, keepPicked, routePickFor, startRoutePick, takeRouteToShow } from "./route-pick";
import { routeFromLinks, routeFromPlaces } from "../../../world/routes";
import { thingOf, linkOf, itemName, eventOf, storedLinkKind } from "../../../world/lookups";
import { explodeFactor, nearest, outlineId, clip, distance, middle, clamp, FINGER, TAB_H, type Point, type View } from "./diagram-helpers";
import { frameBorder, FrameInfo, GroupLookMenu } from "./group-frame-parts";
import { counted } from "../../words";
import { Segments } from "./segments";
import { Popup } from "./popup";

const SITTERS_SET = "sitters";
const THUMBS_SET = "sitter-thumbs";
// Several trees: a row per tree switches off the layers drawn in it (owner, 6 Dec: "turn layers off by tree").
const TREE_LAYERS_SET = "tree-layers";
const treeLayerRowId = (tree: string) => `tree-layers|${tree}`;


type DragMode = "arrange" | "inside" | "join";
type Gesture =
  | { kind: "pan"; start: Point; from: View; moved: boolean }
  | { kind: "box"; key: string; start: Point; moved: boolean; press?: number }
  | { kind: "fold"; key: string; start: Point; from: View; moved: boolean }
  | { kind: "pinch"; startDistance: number; startCentre: Point; from: View }
  | { kind: "link"; link: string; start: Point; from: View; moved: boolean }
  | { kind: "sitter" | "thumb"; key: string; start: Point; from: View; moved: boolean }
  | null;
// A drag under way: the boxes dragged, those drawn moving (with their branches, if they follow), by
// how much, and (Move inside) the box it would drop into, or one it's over that can't take it.
// While dragging, dx and dy stay 0 in the state and the moving pieces are shifted directly (paintDrag): a
// pointer move doesn't work the whole Diagram out again (owner, 20 Dec: "the pieces that are moving and their
// visible connections"). `frame`: on a group view, the frame its middle is over.
type Drag = { key: string; dragged: string[]; moving: string[]; dx: number; dy: number; over: string | null; refused: string | null; frame?: string | null };

// `local`: the diagram opened on an event's card (owner, 12 Dec: "the show on a diagram section should
// either open it locally … The route should also be able to be built on this local copy of the diagram by
// laying an already constructed route out in a sidebar and being able to drag new items in and drag and
// drop the order"): the route picked for that event, laid out in a side bar; done goes back to the card.
type LocalDiagram = { event: string; onDone: () => void };

export function TreeDiagram({ data, nav, world, save, local: localTo }: Part & { local?: LocalDiagram }) {
  // What's shown (owner, 28 Nov): a tree, or networks or groups, several at once.
  const [rawView, setDview] = useDiagramView(data, world);
  // The Events view is drawn as the networks its routes use (owner, 12 Dec), with the routes' dots on it.
  const eventsView = rawView.type === "events";
  const dview = drawnView(rawView);
  const [eventsT, setEventsT] = useState(0);
  const tree = viewKeyOf(dview);
  const groupView = dview.type === "group";
  // A box's item: in a group view a box key is "group::member".
  const itemOf = (boxKey: string) => memberOfBox(boxKey);
  const thingOfKey = (key: string) => thingOf(data.items, itemOf(key));
  // A network (a connection link kind) instead of a tree (owner, 27 Nov): no world box, no branches,
  // nothing to move inside; its own links drawn between the boxes.
  const network = isNetwork(data.items, world, tree);
  // Several trees at once (owner, 2 Dec): boxes keyed "tree::item"; a box's own tree is its prefix.
  const multiTrees = treesOfView(tree);
  const multi = multiTrees.length > 0;
  // Boxes where a derived tree differs from its base (owner, 2 Dec): marked ◆, the tooltip says how.
  const differs = new Map<string, string>();
  for (const t of multi ? multiTrees : tree && !network && !groupView ? [tree] : []) {
    for (const d of differencesOf(data.items, world, t)) if (d.what !== "out") differs.set(multi ? `${t}::${d.thing}` : d.thing, `moved here (${itemName(data.items, storedLinkKind(data.items, t)?.basedOn, "base")}: ${d.base ? itemName(data.items, d.base) : "the top"})`);
  }
  // The world's box, or with several trees each tree's own box ("tree::(world)": owner, 2 Dec).
  const isRoot = (boxKey: string | null | undefined) => boxKey === ROOT || (multi && !!boxKey && memberOfBox(boxKey) === ROOT);
  // Several trees (owner, 2 Dec: "layers only resolve on one tree"): a link is drawn in every tree that
  // has both its ends, between their boxes there; with its ends only in different trees, between the
  // nearest two. Its ends then name boxes ("tree::item"), which the line's end finds as they are.
  const inBlocks = (links: Link[]): Link[] => {
    if (!multi) return links;
    const boxesOf = (thing: string) => boxes.filter((b) => itemOf(b.key) === thing && !isRoot(b.key) && !layersOffIn.includes(treeOfBox(b.key)!));
    return links.flatMap((l) => {
      const [froms, tos] = [boxesOf(l.from), boxesOf(l.to)];
      const same = froms.flatMap((a) => tos.filter((b) => treeOfBox(b.key) === treeOfBox(a.key)).map((b) => ({ ...l, from: a.key, to: b.key })));
      if (same.length || !froms.length || !tos.length) return same;
      const pairs = froms.flatMap((a) => tos.map((b) => ({ a, b, d: Math.hypot(a.x - b.x, a.y - b.y) })));
      const near = pairs.sort((x, y) => x.d - y.d)[0];
      return [{ ...l, from: near.a.key, to: near.b.key }];
    });
  };
  const isLooseBox = (boxKey: string | null | undefined) => multi && !!boxKey && groupOfBox(boxKey) === LOOSE_BLOCK;
  const treeOfBox = (boxKey: string) => (multi ? groupOfBox(boxKey) ?? multiTrees[0] : tree);
  // The network types drawn: those chosen and their flavours (owner, 1 Dec).
  const shownKinds = network && tree ? withLinkFlavours(data.items, world, kindsOfView(tree)) : [];
  const [direction, setDirection] = useKept<Direction>("diagram-direction", "across");
  const [keptMode, setMode] = useKept<DragMode>("diagram-drag", "arrange");
  const mode: DragMode = (network || dview.type === "loose") && keptMode === "inside" ? "arrange" : keptMode; // groups have all three (owner, 30 Nov)
  const [withBranch, setWithBranch] = useKept("diagram-branch", true);
  const [view, setViewRaw] = useState<View | null>(null);
  // Never a pan or zoom that can't be drawn (a pinch from one point, a size of 0): back to Fit instead.
  const setView = (v: View | null) => setViewRaw(v && [v.k, v.tx, v.ty].every(Number.isFinite) && v.k > 0 ? v : null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  // `drag`: what the drawing shows (only what's over, refused, the frame); `dragNow`: the drag itself.
  const [drag, setDragState] = useState<Drag | null>(null);
  const dragNow = useRef<Drag | null>(null);
  // Where the drag is now (diagram units), and what paintDrag has changed by hand, to put back.
  const dragAt = useRef({ dx: 0, dy: 0 });
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragLayer = useRef<SVGGElement | null>(null);
  const dragHidden = useRef<SVGElement[]>([]);
  const painted = useRef<Drag | null>(null);
  const found = useRef<{ drag: Drag | null; nodes: Map<string, Element>; edges: { el: Element; b: Box; parent: Box }[] }>({ drag: null, nodes: new Map(), edges: [] });
  const carriedFor = useRef<{ drag: Drag | null; lines: { l: { link: { key: string; from: string; to: string }; a: Point; b: Point; style: { colour: string; line?: string } }; a: boolean; b: boolean }[] }>({ drag: null, lines: [] });
  // A new drag state only when what it shows changes (what's over, refused, the frame), not on every move.
  const setDrag = (next: Drag | null) => {
    if (!next) {
      dragAt.current = { dx: 0, dy: 0 };
      unpaintDrag();
      dragNow.current = null;
      return setDragState(null);
    }
    dragAt.current = { dx: next.dx, dy: next.dy };
    const prev = dragNow.current;
    const same = !!prev && prev.key === next.key && prev.over === next.over && prev.refused === next.refused && (prev.frame ?? null) === (next.frame ?? null);
    const now = same ? prev! : { ...next, dx: 0, dy: 0 };
    dragNow.current = now;
    // Drawn again only for a box or frame to light up (or go out): a plain move draws nothing.
    if (!same && (now.over || now.refused || now.frame || (prev && (prev.over || prev.refused || prev.frame)))) setDragState(now);
    paintDrag(now);
  };
  const [selected, setSelected] = useState<string[]>(() => takeRouteToShow(world) ?? []); // a route shown from its event comes up selected, in order
  // Kept while the app is open, for World → Bulk (owner, 8 Dec: "all could be a selection").
  useEffect(() => remember(`${world}|selected`, [...new Set(selected.map((k) => (k.includes("::") ? k.slice(k.lastIndexOf("::") + 2) : k)))]), [selected, world]);
  const [grouping, setGrouping] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null); // an item renamed in place (rename-popup.tsx)
  const [quick, setQuick] = useState(false);
  const [joining, setJoining] = useState<[string | string[], string] | null>(null); // items to join to one, in order (owner, 27 & 30 Nov)
  // Taking out of a group what a group in it brought: a new group with the rest, or one that holds the
  // same already (owner, 30 Nov).
  const [splitting, setSplitting] = useState<{ group: string; nested: Membership; out: string[] } | null>(null);
  const [pickedLinks, setPickedLinks] = useState<string[]>([]); // links tapped (several, as items: owner, 28 Nov)
  const [linkContainer, setLinkContainer] = useState(false); // a link tapped on the Diagram
  // Back from a new kind made from the Link container pop-up: it reopens, the links still chosen.
  const [containerKind, setContainerKind] = useState<string | undefined>(undefined);
  useEffect(() => {
    const back = takeResume(world);
    if (!back) return;
    setPickedLinks(back.links);
    setContainerKind(back.kind);
    setLinkContainer(true);
  }, []);
  const [linksShown, setLinksShown] = useKept(`diagram-links|${world}`, true); // the Links set
  const [containersShown, setContainersShown] = useKept(`diagram-link-containers|${world}`, true); // the Made of links set
  const [sittersShown, setSittersShown] = useKept(`diagram-sitters|${world}`, true); // Places along roads (owner, 1 Dec)
  // Per view, on this device (owner, 1 Dec): dots hidden from view, dots or thumbnails, dots switched one
  // by one, and Explode (spread out to see everything; viewing only).
  const [hiddenByView, setHiddenByView] = useKept<Record<string, string[]>>(`diagram-sitters-hidden|${world}`, {});
  const [thumbsByView, setThumbsByView] = useKept<Record<string, boolean>>(`diagram-sitter-thumbs|${world}`, {});
  const [flippedByView, setFlippedByView] = useKept<Record<string, string[]>>(`diagram-sitters-flipped|${world}`, {});
  const [explode, setExplode] = useKept(`diagram-explode|${world}`, false);
  // Compact (owner, 8 Dec): each level in line, leaves packed `perRow` to a row; viewing only.
  const [compact, setCompact] = useKept(`diagram-compact|${world}`, false);
  const [perRow, setPerRow] = useKept("diagram-compact-per-row", 3);
  const [thumbDrag, setThumbDrag] = useState<{ key: string; dx: number; dy: number } | null>(null);
  // Delete pressed on a laptop (owner, 1 Dec): what's selected, waiting for Out of scope or Delete.
  const [deleting, setDeleting] = useState<{ keys: string[]; links: string[] } | null>(null);
  const flagged = itemsWithMisfits(data.items, world, tree); // in one of this tree's links that doesn't fit
  // Every link in the world that doesn't fit (owner, 30 Nov: kept from Items): a ⚠ button, a pop-up list.
  const misfits = flagsIn(data.items, world);
  const [misfitsShown, setMisfitsShown] = useState(false);
  // A setting (owner, 8 Dec: "can the highlighting of an error run up the tree (as a setting)"): every
  // box holding a flagged item, at any level, is marked too, so a folded branch shows where to look.
  const [flagsUp, setFlagsUp] = useKept("diagram-flags-up", false);
  const flaggedAnywhere = itemsWithMisfits(data.items, world);
  const holdersByTree = new Map<string, Set<string>>();
  const holdsFlagged = (boxKey: string): boolean => {
    const t = treeOfBox(boxKey);
    if (!flagsUp || !t || network || groupView || isRoot(boxKey)) return false;
    if (!holdersByTree.has(t)) holdersByTree.set(t, holdersOf(data.items, world, flaggedAnywhere, t));
    return holdersByTree.get(t)!.has(itemOf(boxKey));
  };
  // Scope (owner, 28 Nov): a network's workspace holds items brought in to be connected (for now,
  // not stored); the Out of scope panel shows what the view would take but isn't in it.
  const [workspaces, setWorkspaces] = useRemembered<Record<string, string[]>>(`${world}|workspaces`, {});
  // The Loose view (owner, 1 Dec): every loose item, and every one seen loose since the view was opened,
  // so an item connected or grouped here stays on screen until the view is left.
  const looseView = dview.type === "loose";
  const looseNow = looseView ? looseItems(data.items, world).map((t) => t.key) : [];
  const [looseKept, setLooseKept] = useState<string[]>([]);
  useEffect(() => setLooseKept(looseView ? looseItems(data.items, world).map((t) => t.key) : []), [looseView, world]);
  useEffect(() => {
    if (looseView && looseNow.some((k) => !looseKept.includes(k))) setLooseKept([...new Set([...looseKept, ...looseNow])]);
  }, [data.items]);
  const workspace = looseView ? [...new Set([...looseKept, ...looseNow])] : multi && tree ? (workspaces[tree] ?? []).filter((k) => !multiTrees.some((t) => isInScope(data.items, world, k, t))) : (network && tree ? workspaces[tree] : undefined) ?? [];
  const setWorkspace = (next: string[]) => tree && setWorkspaces({ ...workspaces, [tree]: next });
  const [scopeShown, setScopeShown] = useKept(`diagram-scope|${world}`, false);
  // Diagram or List (owner, 28 Nov: "a tab in diagrams"): the same view, as lists to move in bulk.
  const [tab, setTab] = useKept<"diagram" | "list">(`diagram-tab|${world}`, "diagram");
  const [showAll, setShowAll] = useKept<boolean>(`diagram-list-all|${world}`, false); // the list's Everything else
  const [scopePicked, setScopePicked] = useState<string[]>([]);
  // Adding to a group items that hold things or have members: what each brings is asked (owner, 30 Nov).
  const [bringing, setBringing] = useState<{ keys: string[]; group: string; kinds: string[] } | null>(null);
  // Bring in, on a group view: into which group (owner, 30 Nov: "Bring in at the top for groups makes no sense").
  const [intoGroup, setIntoGroup] = useState<string | null>(null);
  // A box to show once drawn (brought in, it may be off screen: owner, 30 Nov "the item just disappears").
  const [focus, setFocus] = useState<string | null>(null);
  // Several trees: in none of those shown; a new item kept in the view's loose row is listed too (owner, 6 Dec).
  const outside = !tree || dview.type === "loose" ? [] : multi ? outOfScope(data.items, world, "tree", multiTrees) : outOfScope(data.items, world, dview.type, network ? kindsOfView(tree) : groupView ? dview.groups : [tree], workspace);
  // Carrying items out of the panel onto the diagram: where the pointer is, until let go.
  const [carry, setCarry] = useState<{ keys: string[]; at: { x: number; y: number }; moved: boolean; touch?: boolean } | null>(null);
  const lastTap = useRef<{ key: string; time: number; before: string[] } | null>(null);
  const undo = useUndo(data, world, save);
  const wrap = useRef<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture>(null);
  const [foldedList, setFoldedList] = useRemembered<string[]>(`${world}|folded|${tree}`, []);
  const folded = new Set(foldedList);
  const toggleFold = (key: string) => setFoldedList(folded.has(key) ? foldedList.filter((k) => k !== key) : [...foldedList, key]);
  // Groups as mini diagrams (owner, 28 Nov): each group's frame, drawn round its members, as its own
  // card says (as trees or as items, dotted lines) unless changed here for the view (owner, 30 Nov).
  const [lookHere, setLookHere] = useKept<Partial<GroupLook>>(`diagram-group-look|${world}`, {});
  const [lookMenu, setLookMenu] = useState(false);
  // Each frame's own changes for this view (owner, 1 Dec: switch all frames at once, then any one back).
  const [frameLook, setFrameLook] = useKept<Record<string, Partial<GroupLook>>>(`diagram-frame-look|${world}`, {});
  const lookOf = (g: Thing): GroupLook => ({ ...groupLookOf(data.items, world, g), ...lookHere, ...(frameLook[g.key] ?? {}) });
  const setAllTrees = (trees: boolean) => {
    setLookHere({ ...lookHere, trees });
    setFrameLook(Object.fromEntries(Object.entries(frameLook).map(([k, v]) => { const { trees: _t, ...rest } = v; return [k, rest]; })));
  };
  const setFrame = (g: string, patch: Partial<GroupLook>) => setFrameLook({ ...frameLook, [g]: { ...(frameLook[g] ?? {}), ...patch } });
  // Empty groups (just made, or emptied) are drawn as empty frames unless switched off (owner, 30 Nov).
  const [includeEmpty, setIncludeEmpty] = useKept(`diagram-include-empty|${world}`, true);
  const framed = includeEmpty ? dview.groups : dview.groups.filter((g) => membersOf(data.items, world, g).length > 0);
  const groupDrawing = groupView ? groupLayout(data.items, world, framed, direction, lookOf) : null;
  // A network or group view with nothing chosen is blank (owner, 1 Dec), not the tree underneath.
  const emptyView = dview.type !== "tree" && !tree;
  // A branch isolated (owner, 6 Dec: "a node that temporarily acts as the top level"): one tree shown,
  // kept per tree until Whole tree; only it and what's below it are drawn, the rest of the tree is listed
  // in Out of scope, and "at the top" means inside it.
  const [isolatedByTree, setIsolatedByTree] = useKept<Record<string, string>>(`diagram-isolated|${world}`, {});
  const canIsolate = dview.type === "tree" && !!tree && !multi && !network;
  const isolated = canIsolate && isolatedByTree[tree!] && isInScope(data.items, world, isolatedByTree[tree!], tree) ? isolatedByTree[tree!] : undefined;
  const isolate = (key: string | null) => tree && setIsolatedByTree(key ? { ...isolatedByTree, [tree]: key } : Object.fromEntries(Object.entries(isolatedByTree).filter(([k]) => k !== tree)));
  const inBranch = isolated ? new Set([isolated, ...descendantsOf(data.items, world, isolated, tree).map((t) => t.key)]) : null;
  const wholeLayout = emptyView ? [] : groupDrawing ? groupDrawing.boxes : arrangedLayout(data.items, world, tree, direction, folded, workspace);
  // Part of a network collapsed (owner, 6 Dec): the items inside a container (by the first tree) drawn as
  // that container's one box, where they were on average; their connectors drawn to it. Kept per view.
  const [collapsedByView, setCollapsedByView] = useKept<Record<string, string[]>>(`diagram-collapsed|${world}`, {});
  const collapsed = network && tree ? (collapsedByView[tree] ?? []).filter((k) => thingsIn(data.items, world).some((t) => t.key === k)) : [];
  const setCollapsed = (keys: string[]) => tree && setCollapsedByView({ ...collapsedByView, [tree]: keys });
  const collapsedAbove = (thing: string): string | undefined => (collapsed.length ? pathOf(data.items, world, thing).map((t) => t.key).find((k) => collapsed.includes(k)) : undefined);
  const collapsedCount = new Map<string, number>(); // a collapsed box → how many it stands for
  const collapseInto = (layout: Box[]): Box[] => {
    if (!collapsed.length) return layout;
    const kept = layout.filter((b) => !b.thing || !collapsedAbove(b.key));
    const folds = collapsed.flatMap((c) => {
      const inside = layout.filter((b) => b.thing && collapsedAbove(b.key) === c);
      const thing = thingOf(data.items, c, world);
      if (!inside.length || !thing || kept.some((b) => b.key === c)) return [];
      const at = (f: (b: Box) => number) => inside.reduce((sum, b) => sum + f(b), 0) / inside.length;
      collapsedCount.set(c, inside.length);
      return [{ key: c, thing, parent: null, x: at((b) => b.x), y: at((b) => b.y), holds: 0, hidden: 0 }];
    });
    return [...kept, ...folds];
  };
  const laidOut = network ? collapseInto(wholeLayout) : inBranch ? wholeLayout.filter((b) => inBranch.has(b.key)).map((b) => (b.key === isolated ? { ...b, parent: null } : b)) : wholeLayout;
  const restOfTree = inBranch ? thingsIn(data.items, world).filter((t) => !inBranch.has(t.key) && isInScope(data.items, world, t.key, tree)).sort(byName) : [];
  // Explode (owner, 1 Dec: "all text and boxes visible"): spread out for viewing only, so the dots and
  // names on each line fit; drags and new items are put back to the unspread layout before they're kept.
  const compactNow = compact && !network && !groupView && !looseView;
  const shaped = compactNow ? compactLayout(laidOut, direction, perRow) : laidOut;
  const factor = explode && !groupView ? explodeFactor(data.items, world, shaped, sittersShown) : 1;
  const spread = factor === 1 ? shaped : shaped.map((b) => ({ ...b, x: b.x * factor, y: b.y * factor }));
  // The Events view: the events worked out; only their routes' places unless the whole network is asked for.
  const runs = eventsView ? eventRuns(data.items, rawView.events) : [];
  const onRoutes = placesOfRuns(runs);
  const boxes = eventsView && !rawView.whole ? spread.filter((b) => onRoutes.has(itemOf(b.key))) : spread;
  const unspread = (p: Point): Point => ({ x: p.x / factor, y: p.y / factor });
  const frames = groupDrawing?.frames ?? [];
  // A group's own handle on its frame (owner, 30 Nov: "a tap to be able to select a group"): its key
  // is the group's own, as an item; dragged into another frame, the group goes in that group too.
  const isFrame = (key: string) => frames.some((f) => f.group.key === key);
  const groupAt = (boxKey: string | null) => (boxKey ? groupOfBox(boxKey) ?? (isFrame(boxKey) ? boxKey : null) : null);
  const target = (intoGroup && dview.groups.includes(intoGroup) ? intoGroup : dview.groups[0]) ?? null;
  // Outlines of groups and of other trees' containers round the boxes they hold (owner, 26 Nov).
  const [outlined, setOutlined] = useKept<string[]>(`diagram-outlines|${world}`, []); // "groups" and tree keys
  const [outlineMenu, setOutlineMenu] = useState(false);
  const otherTrees = linkKindsOf(data.items, world, "one parent").filter((k) => k.key !== tree);
  const [hiddenOutlines, setHiddenOutlines] = useKept<string[]>(`diagram-outlines-hidden|${world}`, []); // single ones switched off
  const [outlineHover, setOutlineHover] = useState<string | null>(null);
  // Every outline there could be; those drawn (their kind on, not switched off); one pointed at is drawn too.
  const everyOutline = [...groupOutlines(data.items, world), ...otherTrees.flatMap((k) => treeOutlines(data.items, world, k.key))];
  const categoryOf = (o: Outline) => (o.by === "group" ? "groups" : o.tree!);
  const [outlinesAll, setOutlinesAll] = useKept(`diagram-outlines-all|${world}`, true); // "Show outlines"
  const drawnOutlines = outlinesAll ? everyOutline.filter((o) => outlined.includes(categoryOf(o)) && !hiddenOutlines.includes(outlineId(o))) : [];
  const hovered = everyOutline.find((o) => outlineId(o) === outlineHover);
  const outlines = hovered && !drawnOutlines.includes(hovered) ? [...drawnOutlines, hovered] : drawnOutlines;
  const toggleOutline = (id: string) => setOutlined(outlined.includes(id) ? outlined.filter((o) => o !== id) : [...outlined, id]);
  // A row in the key switches one outline on or off, as the menu does (owner, 26 Nov).
  const toggleOne = (o: Outline) => {
    const id = outlineId(o);
    if (drawnOutlines.includes(o)) return setHiddenOutlines([...hiddenOutlines, id]);
    if (!outlinesAll) setOutlinesAll(true);
    if (outlined.includes(categoryOf(o))) return setHiddenOutlines(hiddenOutlines.filter((h) => h !== id));
    // Its kind was off: turn the kind on with only this one showing.
    const others = everyOutline.filter((x) => categoryOf(x) === categoryOf(o) && x !== o).map(outlineId);
    setHiddenOutlines([...hiddenOutlines.filter((h) => h !== id && !others.includes(h)), ...others]);
    setOutlined([...outlined, categoryOf(o)]);
  };
  const outlineColour = (o: Outline) => colourOf(o.thing, o.by, otherTrees.findIndex((k) => k.key === o.tree));
  // The sets for the filter menu and key: groups, then each other tree.
  const outlineRow = (o: Outline): OverlayRow => ({ id: outlineId(o), name: o.thing.name, key: o.thing.key, opens: "place", depth: 0, on: drawnOutlines.includes(o), colour: outlineColour(o), line: o.by === "group" ? "dashed" : "dotted" });
  const outlineSets: OverlaySet[] = [
    { id: "groups", title: "Groups", on: outlined.includes("groups"), rows: everyOutline.filter((o) => o.by === "group").map(outlineRow) },
    ...otherTrees.map((k) => ({ id: k.key, title: k.name, on: outlined.includes(k.key), rows: everyOutline.filter((o) => o.tree === k.key).map(outlineRow) })),
  ];
  // Links (owner, 27 Nov): a set in the same menu and key, a row per plain link kind; switched off one
  // by one with the outlines' list of single ones off.
  const linksOn = outlinesAll && linksShown;
  outlineSets.push(linkSet(data.items, world, linksShown, (kind) => !hiddenOutlines.includes(linkRowId(kind))));
  outlineSets.push(linkContainerSet(data.items, world, containersShown, (c) => !hiddenOutlines.includes(containerRowId(c))));
  const anySitters = data.items.some((i) => (i.kind === "link" && i.world === world && (i.measuredFrom !== undefined || !!i.along?.length)) || (i.kind === "thing" && i.world === world && !!i.along?.length));
  if (anySitters) outlineSets.push({ id: SITTERS_SET, title: "Places along roads", on: sittersShown, rows: [] });
  if (anySitters) outlineSets.push({ id: THUMBS_SET, title: "Along roads as thumbnails", on: !!thumbsByView[tree ?? ""], rows: [] });
  // Trees whose layers are switched off: their boxes stay; no links, containers or outlines are drawn in them.
  const layersOffIn = multi ? multiTrees.filter((t) => hiddenOutlines.includes(treeLayerRowId(t))) : [];
  if (multi) outlineSets.push({ id: TREE_LAYERS_SET, title: "Layers in each tree", on: layersOffIn.length < multiTrees.length, rows: multiTrees.map((t) => ({ id: treeLayerRowId(t), name: itemName(data.items, t), key: t, opens: "link-kind", depth: 0, on: !layersOffIn.includes(t), colour: "#777", line: "solid" })) });
  const toggleTreeLayers = (ids: string[], off: boolean) => setHiddenOutlines(off ? [...hiddenOutlines, ...ids.filter((r) => !hiddenOutlines.includes(r))] : hiddenOutlines.filter((h) => !ids.includes(h)));
  const containersOn = outlinesAll && containersShown;
  const toggleContainer = (id: string) => {
    if (containersOn && !hiddenOutlines.includes(id)) return setHiddenOutlines([...hiddenOutlines, id]);
    const quiet = containersOn ? [] : outlineSets.find((x) => x.id === LINK_CONTAINERS_SET)!.rows.map((r) => r.id).filter((r) => r !== id);
    setHiddenOutlines([...hiddenOutlines.filter((h) => h !== id && !quiet.includes(h)), ...quiet]);
    if (!outlinesAll) setOutlinesAll(true);
    if (!containersShown) setContainersShown(true);
  };
  // Network types shown now: as the view's networks, or as Layers rows switched on.
  const kindsShownNow = () => [...(network ? shownKinds : []), ...(linksOn ? linkKindsIn(data.items, world).filter((k) => k.hierarchy === "none" && !hiddenOutlines.includes(linkRowId(k.key))).map((k) => k.key) : [])];
  const toggleLinkKind = (id: string) => {
    // With its flavours (owner, 6 Dec): ticked, they come on too; unticked, they and its parents go off.
    const rows = outlineSets.find((x) => x.id === LINKS_SET)?.rows ?? [];
    const kind = rows.find((r) => r.id === id)?.key;
    if (!kind) return;
    const shown = linksOn ? rows.filter((r) => !hiddenOutlines.includes(r.id)).map((r) => r.key) : [];
    const next = tickWithFlavours(data.items, world, shown, kind);
    const off = shown.filter((k) => !next.includes(k));
    if (off.length) {
      // Its link containers follow it (owner, 1 Dec), unless a type still shown is in them too (6 Dec).
      const boxes = containersGoingWith(data.items, world, off, kindsShownNow().filter((k) => !off.includes(k))).map(containerRowId);
      return setHiddenOutlines([...hiddenOutlines, ...[...off.map(linkRowId), ...boxes].filter((r) => !hiddenOutlines.includes(r))]);
    }
    const on = next.filter((k) => !shown.includes(k)).map(linkRowId);
    const boxes = containersFor(next.filter((k) => !shown.includes(k))).map((c) => containerRowId(c.key));
    if (boxes.length && !containersShown) setContainersShown(true);
    const quiet = linksOn ? [] : rows.map((r) => r.id).filter((r) => !on.includes(r));
    setHiddenOutlines([...hiddenOutlines.filter((h) => !on.includes(h) && !quiet.includes(h) && !boxes.includes(h)), ...quiet]);
    if (!outlinesAll) setOutlinesAll(true);
    if (!linksShown) setLinksShown(true);
  };
  const pickSet = (id: string) => (id === TREE_LAYERS_SET ? toggleTreeLayers(multiTrees.map(treeLayerRowId), layersOffIn.length < multiTrees.length) : id === LINKS_SET ? setLinksShown(!linksShown) : id === LINK_CONTAINERS_SET ? setContainersShown(!containersShown) : id === SITTERS_SET ? setSittersShown(!sittersShown) : id === THUMBS_SET ? (setThumbsByView({ ...thumbsByView, [tree ?? ""]: !thumbsByView[tree ?? ""] }), setFlippedByView({ ...flippedByView, [tree ?? ""]: [] })) : toggleOutline(id));
  const pickRow = (row: OverlayRow) => {
    if (row.id.startsWith("tree-layers|")) return toggleTreeLayers([row.id], row.on);
    if (row.opens === "link-kind") return toggleLinkKind(row.id);
    if (row.id.startsWith("link-container|")) return toggleContainer(row.id);
    const o = outlineByRow(row);
    if (o) toggleOne(o);
  };
  const outlineByRow = (row: OverlayRow) => everyOutline.find((o) => outlineId(o) === row.id);
  const byKey = new Map(boxes.map((b) => [b.key, b]));
  // A box and, with Branch follows, every box below it in its frame's drawn tree.
  const branchIn = (key: string): string[] => (withBranch ? [key, ...boxes.filter((b) => b.parent === key).flatMap((b) => branchIn(b.key))] : [key]);

  // The drawing area is measured whenever it appears (owner, 1 Dec: the Diagram stayed blank until the
  // world was left and opened again: it had been measured only once, when it opened on the List tab
  // or on a network view with nothing chosen, so it had no size to draw at).
  const [wrapEl, setWrapEl] = useState<HTMLDivElement | null>(null);
  const wrapRef = useCallback((el: HTMLDivElement | null) => {
    wrap.current = el;
    setWrapEl(el);
  }, []);
  useEffect(() => {
    const el = wrapEl;
    if (!el) return;
    const measure = () => el.clientWidth > 0 && el.clientHeight > 0 && setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [wrapEl]);

  // The whole diagram in view, but never smaller than 60% so names stay readable.
  const fit = (): View | null => {
    if (!size) return null;
    if (boxes.length === 0 && frames.length === 0) return { k: 1, tx: 24, ty: 24 }; // an empty network: ready for the first box
    // Everything drawn: the boxes, and a group view's frames round them.
    const spans = [...boxes.map((b) => ({ x: b.x, y: b.y, w: NODE_W, h: NODE_H })), ...frames.map((f) => ({ x: f.x, y: f.y, w: f.w, h: f.h }))];
    const left = Math.min(...spans.map((b) => b.x));
    const top = Math.min(...spans.map((b) => b.y));
    const width = Math.max(...spans.map((b) => b.x + b.w)) - left;
    const height = Math.max(...spans.map((b) => b.y + b.h)) - top;
    const k = clamp(Math.min((size.w - 24) / width, (size.h - 24) / height), 0.6, 1);
    const fits = width * k <= size.w - 24 && height * k <= size.h - 24;
    if (fits) return { k, tx: (size.w - width * k) / 2 - left * k, ty: 12 - top * k };
    // Too big for the screen: start at the world's box (the top of the tree), to be panned from.
    const root = boxes.find((b) => isRoot(b.key)) ?? boxes[0]; // a network: its first box
    return direction === "down"
      ? { k, tx: size.w / 2 - (root.x + NODE_W / 2) * k, ty: 12 - root.y * k }
      : { k, tx: 12 - root.x * k, ty: size.h / 2 - (root.y + NODE_H / 2) * k };
  };
  useEffect(() => {
    if (size && !view) setView(fit());
  }, [size, view]);
  useEffect(() => setView(fit()), [direction, tree, explode, compact, perRow]); // a new shape: start from the whole of it
  // Centre on a box just brought in, once it's drawn.
  useEffect(() => {
    if (!focus || !size || !view) return;
    const b = byKey.get(focus) ?? boxes.find((x) => memberOfBox(x.key) === focus);
    if (!b) return;
    setFocus(null);
    setView({ k: view.k, tx: size.w / 2 - (b.x + NODE_W / 2) * view.k, ty: size.h / 2 - (b.y + NODE_H / 2) * view.k });
  }, [focus, boxes.length, size]);

  const local = (e: { clientX: number; clientY: number }): Point => {
    const box = wrap.current!.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const toDiagram = (p: Point, v: View): Point => ({ x: (p.x - v.tx) / v.k, y: (p.y - v.ty) / v.k });
  const boxAt = (p: Point, skip: string[], slack = 0): Box | undefined =>
    boxes.find((b) => !skip.includes(b.key) && p.x >= b.x && p.x <= b.x + NODE_W && p.y >= b.y && p.y <= b.y + NODE_H) ??
    (slack ? byKey.get(nearest(boxes.filter((b) => !skip.includes(b.key)).map((b) => ({ key: b.key, x: b.x, y: b.y, w: NODE_W, h: NODE_H })), p, slack)?.key ?? "") : undefined);
  // A group's name tab: where it is, as a box to hit.
  const tabOf = (f: { group: { key: string; name: string }; x: number; y: number; w: number }) => ({ key: f.group.key, x: f.x + 8, y: f.y + 6, w: Math.min(f.w - 16, 12 + [...tabText(f.group.key)].length * 8), h: TAB_H });
  // What's dropped on in a group view: a member's box, or a group's tab.
  const dropAt = (p: Point, skip: string[], slack: number): string | undefined =>
    boxAt(p, skip, slack)?.key ?? (groupView ? nearest(frames.map(tabOf).filter((t) => !skip.includes(t.key)), p, slack)?.key : undefined);
  const nodeNear = (p: Point, slack: number): string | null => nearest([...boxes.map((b) => ({ key: b.key, x: b.x, y: b.y, w: NODE_W, h: NODE_H })), ...frames.map(tabOf)], p, slack)?.key ?? null;

  // Where a box may be moved inside: not itself or anything it holds.
  const canDrop = (dragged: string, target: string | undefined): boolean => {
    if (!target || target === dragged) return false;
    if (isRoot(target)) return true;
    if (isLooseBox(target)) return false; // the loose row holds nothing
    // Several trees: into a box in its own block's tree, by item (owner, 2 Dec).
    const [here, into, what] = [treeOfBox(target), itemOf(target), itemOf(dragged)];
    if (multi && into === what) return false;
    if (here && refusal(data.items, world, here, "to", into)) return false; // e.g. a Person holds nothing
    return !descendantsOf(data.items, world, what, here).some((d) => d.key === into);
  };

  // Move inside on a group view (owner, 30 Nov): onto a group's tab, or a group's own box in another
  // frame (1 Dec), into that group; onto a box in a tree drawn in a frame, inside it in that tree.
  const canDropIn = (dragged: string, target: string): boolean => {
    if (!groupView) return canDrop(dragged, target);
    if (isFrame(target)) return itemOf(dragged) !== target;
    const t = groupDrawing?.treeOf.get(target);
    // A group's own box (not in a drawn tree): into that group (owner, 1 Dec), if it would take it.
    if (!t) return itemOf(dragged) !== itemOf(target) && containerOf(data.items, world, itemOf(target)).type === "group" && groupKindsFor(data.items, world, [itemOf(dragged)], itemOf(target)).length > 0;
    if (itemOf(dragged) === itemOf(target) || refusal(data.items, world, t, "to", itemOf(target))) return false;
    return !descendantsOf(data.items, world, itemOf(dragged), t).some((d) => d.key === itemOf(target));
  };

  const down = (e: ReactPointerEvent) => {
    if (!view) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { kind: "pinch", startDistance: distance(a, b), startCentre: middle(a, b), from: view };
      setDrag(null);
      return;
    }
    const fold = (e.target as Element).closest("[data-fold]")?.getAttribute("data-fold");
    if (fold) {
      gesture.current = { kind: "fold", key: fold, start: local(e), from: view, moved: false };
      return;
    }
    // A place drawn on a stretch: tap selects, double-tap opens, a drag pans (its position is set on its card).
    const sitter = (e.target as Element).closest("[data-sitter]")?.getAttribute("data-sitter");
    if (sitter) {
      // A thumbnail is dragged to where it's drawn; a dot isn't (its place is set on its card): a drag pans.
      const thumb = (e.target as Element).closest("[data-thumb]") !== null;
      gesture.current = { kind: thumb ? "thumb" : "sitter", key: sitter, start: local(e), from: view, moved: false };
      return;
    }
    const node = (e.target as Element).closest("[data-node]")?.getAttribute("data-node");
    const link = (e.target as Element).closest("[data-link]")?.getAttribute("data-link");
    // A link container's band (owner, 1 Dec): tap selects it, double-tap opens it; a drag pans.
    const band = (e.target as Element).closest("[data-container]")?.getAttribute("data-container");
    if (band && !node && !link) {
      gesture.current = { kind: "sitter", key: band, start: local(e), from: view, moved: false };
      return;
    }
    if (link && !node) {
      gesture.current = { kind: "link", link, start: local(e), from: view, moved: false }; // a drag pans
      return;
    }
    // A finger is wide (owner, 30 Nov: "the drag is quite finicky on a phone"): a touch just off a box
    // or a group's tab counts as on it.
    const hit = node ?? (e.pointerType === "mouse" ? null : nodeNear(toDiagram(local(e), view), FINGER / view.k));
    gesture.current = hit && (!isRoot(hit) || (multi && hit !== ROOT)) ? { kind: "box", key: hit, start: local(e), moved: false } : { kind: "pan", start: local(e), from: view, moved: false };
    const g = gesture.current;
    if (g.kind === "box" && e.pointerType !== "mouse" && !isRoot(g.key)) {
      g.press = window.setTimeout(() => {
        if (gesture.current !== g || g.moved || pointers.current.size !== 1) return;
        gesture.current = null; // the lift that follows is not a tap
        setDrag(null);
        setSelected([g.key]);
        setBoxMenu(g.key);
      }, PRESS_MS);
    }
  };

  const move = (e: ReactPointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !view) return;
    pointers.current.set(e.pointerId, local(e));
    const g = gesture.current;
    const at = local(e);
    if (g?.kind === "pinch" && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const k = clamp(g.from.k * (distance(a, b) / g.startDistance), 0.2, 3);
      const anchor = toDiagram(g.startCentre, g.from);
      const centre = middle(a, b);
      setView({ k, tx: centre.x - anchor.x * k, ty: centre.y - anchor.y * k });
    } else if (g?.kind === "pan" || g?.kind === "fold" || g?.kind === "link" || g?.kind === "sitter") {
      if (!g.moved && distance(at, g.start) < tapSlop(e.pointerType)) return;
      g.moved = true;
      setView({ k: g.from.k, tx: g.from.tx + at.x - g.start.x, ty: g.from.ty + at.y - g.start.y });
    } else if (g?.kind === "thumb") {
      if (!g.moved && distance(at, g.start) < tapSlop(e.pointerType)) return;
      g.moved = true;
      setThumbDrag({ key: g.key, dx: (at.x - g.start.x) / view.k, dy: (at.y - g.start.y) / view.k });
    } else if (g?.kind === "box") {
      if (!g.moved && distance(at, g.start) < tapSlop(e.pointerType)) return;
      g.moved = true;
      window.clearTimeout(g.press);
      const dx = (at.x - g.start.x) / view.k;
      const dy = (at.y - g.start.y) / view.k;
      // A tree's box (several trees: owner, 2 Dec, "all the trees move together"): its whole tree moves.
      if (isRoot(g.key)) return setDrag({ key: g.key, dragged: [g.key], moving: boxes.filter((b) => treeOfBox(b.key) === treeOfBox(g.key) && !isLooseBox(b.key)).map((b) => b.key), dx, dy, over: null, refused: null });
      const held = dragNow.current?.key === g.key ? dragNow.current : null;
      const dragged = held ? held.dragged : selected.includes(g.key) ? selected : [g.key]; // a selected box brings the rest of the selection
      // In a group's frame, a box in a tree drawn there brings its branch too (owner, 1 Dec). Worked out once a drag.
      const moving = held ? held.moving : [...new Set(dragged.flatMap((k) => (groupView ? (isFrame(k) ? [k, ...boxes.filter((b) => b.key.startsWith(`${k}::`)).map((b) => b.key)] : branchIn(k)) : boxesThatMove(data.items, world, tree, k, withBranch))))];
      // A network (owner, 29 Nov: "drag and drop to connect"): dropped on another box, they connect,
      // whichever mode; on empty space, it's arranged.
      if (mode === "arrange" && !network) return setDrag({ key: g.key, dragged, moving, dx, dy, over: null, refused: null, frame: groupView ? frameAt(dragCentre({ key: g.key, dragged, moving, dx, dy, over: null, refused: null })) : null });
      const joins = mode === "join" || network;
      // Connect: any box but the one held takes the drop, even another selected one (owner, 30 Nov:
      // "nothing came up connecting Kleindorf to Heideck"); Move inside: not what's moving.
      const target = dropAt(toDiagram(at, view), joins ? [g.key] : moving, e.pointerType === "mouse" ? 0 : FINGER / view.k);
      // Join: any other item's box (not the world's) takes the drop; the choices say what fits.
      const fits = joins ? !!target && !isRoot(target) : !!target && dragged.every((k) => canDropIn(k, target));
      setDrag({ key: g.key, dragged, moving, dx, dy, over: fits ? target! : null, refused: target && !fits ? target : null, frame: groupView ? frameAt(dragCentre({ key: g.key, dragged, moving, dx, dy, over: null, refused: null })) : null });
    }
  };

  const up = async (e: ReactPointerEvent) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (g?.kind === "box") window.clearTimeout(g.press);
    if (g?.kind === "pinch") {
      if (pointers.current.size === 0) gesture.current = null;
      return;
    }
    gesture.current = null;
    if (g?.kind === "pan" && !g.moved && view) return tapSpace(toDiagram(local(e), view));
    if (g?.kind === "fold" && !g.moved) return toggleFold(g.key);
    if (g?.kind === "link" && !g.moved) return tapLink(g.link);
    if ((g?.kind === "sitter" || g?.kind === "thumb") && !g.moved) return tapBox(g.key);
    if (g?.kind === "thumb" && thumbDrag) {
      const base = thumbBase.get(g.key) ?? { x: 0, y: 0 };
      setThumbDrag(null);
      return undo.apply(setThumbOffset(data.items, world, tree, direction, g.key, { x: base.x + thumbDrag.dx, y: base.y + thumbDrag.dy }));
    }
    if (g?.kind !== "box") return;
    if (!g.moved) return tapBox(g.key);
    const done = dragNow.current ? { ...dragNow.current, ...dragAt.current } : null;
    setDrag(null);
    if (!done) return;
    // Dropped on the Out of scope panel: out of scope (owner, 28 Nov).
    if (document.elementFromPoint(e.clientX, e.clientY)?.closest(".scope-panel")) return takeOutOfScope(done.dragged.filter((k) => !isRoot(k)));
    // Onto the route's side bar (a local diagram): onto the end of the route.
    if (localTo && document.elementFromPoint(e.clientX, e.clientY)?.closest(".route-sidebar")) return setSelected([...selected, ...done.dragged.filter((k) => !isRoot(k) && !selected.includes(k))]);
    if (done.refused) return; // dropped on a box that can't take it: back where it was
    // Everything held, onto one (owner, 30 Nov: "it should just offer up the connect and connect both").
    const froms = [...new Set(done.dragged.filter((k) => k !== done.over).map(itemOf))].filter((k) => k !== itemOf(done.over ?? ""));
    if (done.over && network && tree && kindsOfView(tree).length === 1) return connectByDrop(froms, done.over, kindsOfView(tree)[0]);
    if (done.over && (mode === "join" || network)) return froms.length && setJoining([froms, itemOf(done.over)]); // back where they were; choose how
    if (groupView) return dropInGroups(done, view ? toDiagram(local(e), view) : null);
    // Several trees: a box dropped into another tree that holds things in its own asks whether its
    // branch comes too (owner, 8 Dec).
    if (done.over && multi) {
      const into = treeOfBox(done.over);
      const withBranch = done.dragged.filter((k) => !isRoot(k) && !isLooseBox(k) && treeOfBox(k) && treeOfBox(k) !== into && descendantsOf(data.items, world, itemOf(k), treeOfBox(k)).length > 0);
      if (withBranch.length) return setBranchDrop({ dragged: done.dragged, over: done.over });
    }
    if (done.over) {
      let items = data.items;
      for (const key of done.dragged) items = setParent(items, world, itemOf(key), isRoot(done.over) ? null : itemOf(done.over), treeOfBox(done.over)).items;
      await undo.apply(items);
      return setSelected([]);
    }
    if (compactNow) return setSelected([]); // Compact is for viewing: boxes go back to their places
    await undo.apply(moveBoxes(data.items, world, tree, direction, done.moving, done.dx / factor, done.dy / factor, workspace));
    setSelected([]); // a move is done: start afresh (owner, 26 Nov)
  };

  // Into another tree: just the boxes dropped, or each with the rest of its branch from its own tree.
  const [branchDrop, setBranchDrop] = useState<{ dragged: string[]; over: string } | null>(null);
  const dropIntoTree = async (withBranch: boolean) => {
    if (!branchDrop) return;
    const { dragged, over } = branchDrop;
    const [parent, into] = [isRoot(over) ? null : itemOf(over), treeOfBox(over)];
    let items = data.items;
    const problems: string[] = [];
    const left: string[] = [];
    for (const key of dragged) {
      const from = treeOfBox(key);
      const result = withBranch && from && from !== into && into ? setParentWithBranch(items, world, itemOf(key), parent, from, into) : { ...setParent(items, world, itemOf(key), parent, into), left: [] };
      if (result.problem) problems.push(`${nameOfKey(itemOf(key))}: ${result.problem}`);
      else (items = result.items, left.push(...result.left));
    }
    setBranchDrop(null);
    await undo.apply(items);
    setSelected([]);
    if (problems.length) alert(`Not moved:\n${problems.join("\n")}`);
    if (left.length) alert(`Already in that tree, left where they are: ${left.map(nameOfKey).join(", ")}`);
  };
  const branchCount = branchDrop ? new Set(branchDrop.dragged.filter((k) => !isRoot(k) && !isLooseBox(k) && treeOfBox(k) && treeOfBox(k) !== treeOfBox(branchDrop.over)).flatMap((k) => descendantsOf(data.items, world, itemOf(k), treeOfBox(k)).map((d) => d.key))).size : 0;

  // Dropped on another box in a network showing one type: connected by it straight away.
  const connectByDrop = async (froms: string[], to: string, linkKind: string) => {
    const result = joinPairs(data.items, world, froms.map((f) => [f, itemOf(to)]), linkKind);
    if (result.links.length) await undo.apply(result.items);
    if (result.problems.length) alert(result.problems.join("\n"));
    setSelected([]);
  };

  // A drop on a group view (owner, 30 Nov: groups get Arrange, Move inside and Connect):
  //   - Move inside, onto a group's tab: into that group; onto a box in a tree: inside it in that tree;
  //   - otherwise, in another group's frame: members move there (out of the one they were in), a
  //     group's tab joins it too (still its own frame); in its own frame: arranged where dropped.
  const dropInGroups = async (done: Drag, at: Point | null) => {
    const members = done.dragged.filter((k) => !isFrame(k));
    const groupsDragged = done.dragged.filter(isFrame);
    if (done.over && mode === "inside") {
      if (isFrame(done.over)) return (addMembers(done.dragged.filter((k) => k !== done.over), done.over), setSelected([]));
      const tree = groupDrawing?.treeOf.get(done.over);
      // Onto a group's own box inside another frame (owner, 1 Dec: Zweibrücken inside Aver valley): into
      // that group, out of the frame's group it came from.
      if (!tree && containerOf(data.items, world, itemOf(done.over)).type === "group") {
        const items = movedBetweenGroups(data.items, done.dragged.filter((k) => !isFrame(k) && k !== done.over), itemOf(done.over));
        if (items !== data.items) await undo.apply(items);
        return setSelected([]);
      }
      let items = data.items;
      const problems: string[] = [];
      for (const k of done.dragged) {
        const result = setParent(items, world, itemOf(k), itemOf(done.over), tree);
        if (result.problem) problems.push(`${nameOfKey(k)}: ${result.problem}`);
        else items = result.items;
      }
      if (items !== data.items) await undo.apply(items);
      if (problems.length) alert(`Not moved:\n${problems.join("\n")}`);
      return setSelected([]);
    }
    // Dropped outside every frame: arranged in its own frame, which grows round it. A frame dragged by its
    // name: onto another frame, into that group; anywhere else, the frame moves there (owner, 1 Dec).
    const frame = at ? frames.find((f) => !groupsDragged.includes(f.group.key) && at.x >= f.x && at.x <= f.x + f.w && at.y >= f.y && at.y <= f.y + f.h)?.group.key ?? null : null;
    if (frame && groupsDragged.length) addMembers(groupsDragged.filter((g) => g !== frame), frame);
    if (!frame && groupsDragged.length && groupDrawing) {
      await undo.apply(moveFrames(data.items, world, groupDrawing, groupsDragged, done.dx, done.dy, direction));
      return setSelected([]);
    }
    const staying = [...new Set([...members, ...done.moving.filter((k) => !isFrame(k))])].filter((k) => !frame || groupOfBox(k) === frame);
    const leaving = frame ? members.filter((k) => groupOfBox(k) !== frame) : [];
    let items = groupDrawing && staying.length ? moveGroupBoxes(data.items, world, groupDrawing, staying, done.dx, done.dy, direction) : data.items;
    if (leaving.length && frame) items = movedBetweenGroups(items, leaving, frame);
    if (items !== data.items) await undo.apply(items);
    setSelected([]);
  };

  // A tap on a link's line selects it (and nothing else); a second soon after opens its card.
  const tapLink = (key: string) => {
    const before = lastTap.current;
    if (before && before.key === `link:${key}` && Date.now() - before.time < DOUBLE_TAP_MS) {
      lastTap.current = null;
      swallowNextClick();
      return nav.open({ name: "link", key });
    }
    lastTap.current = { key: `link:${key}`, time: Date.now(), before: selected };
    if (!routePickFor(world)) setSelected([]); // picking a route: the places tapped stay (owner, 9 Dec)
    setPickedLinks(pickedLinks.includes(key) ? pickedLinks.filter((k) => k !== key) : [...pickedLinks, key]);
  };

  // One tap selects or unselects; a second on the same box soon after opens it.
  const tapBox = (key: string) => {
    const before = lastTap.current;
    if (isAlongKey(key)) {
      // Something along a connector that isn't an item (owner, 7 Dec): a double tap opens the card it's
      // kept on; it can't be selected.
      lastTap.current = { key, time: Date.now(), before: selected };
      const holder = alongParts(key)?.holder ?? "";
      const onLink = data.items.some((i) => i.kind === "link" && i.key === holder);
      if (before && before.key === key && Date.now() - before.time < DOUBLE_TAP_MS) (swallowNextClick(), nav.open(onLink ? { name: "link", key: holder } : { name: "place", key: holder }));
      return;
    }
    if (isRoot(key)) {
      // A tree's box: a double tap opens the tree's card; a tap alone selects nothing.
      lastTap.current = { key, time: Date.now(), before: selected };
      if (before && before.key === key && Date.now() - before.time < DOUBLE_TAP_MS) (swallowNextClick(), nav.open({ name: "link-kind", key: treeOfBox(key)! }));
      return;
    }
    if (before && before.key === key && Date.now() - before.time < DOUBLE_TAP_MS) {
      lastTap.current = null;
      setSelected(before.before); // the first tap of a double tap doesn't count as a select
      swallowNextClick();
      return nav.open({ name: "place", key: itemOf(key) });
    }
    lastTap.current = { key, time: Date.now(), before: selected };
    setPickedLinks([]);
    setSelected(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);
  };

  // One tap on empty space clears the selection; a double tap makes a new item there.
  const tapSpace = (at: Point) => {
    const before = lastTap.current;
    if (before && before.key === "" && Date.now() - before.time < DOUBLE_TAP_MS) {
      lastTap.current = null;
      setSelected(before.before);
      swallowNextClick();
      const one = selected.length === 1 ? selected[0] : null;
      return nav.open({ name: "new-item", world, token: madeAt(at), title: "A new item, made on the Diagram", only: kindsHere(one) });
    }
    lastTap.current = { key: "", time: Date.now(), before: selected };
    setPickedLinks([]);
    setSelected([]);
  };

  // A new item from a double tap: inside the one selected box (in this tree), placed where tapped; made
  // in the view, it's in its scope (owner, 28 Nov): at the top of a tree, in a network's workspace.
  // A new item made by double-tapping here: made through its card (owner, 28 Nov), then placed where
  // tapped and in the view's scope: inside the one selected box (a tree), at the top, in a network's
  // workspace, or in the group whose frame it was made in.
  // `drawn` null (made from the List: owner, 10 Dec): in the view's scope, at the top, not placed by hand.
  const madeAt = (drawn: Point | null, beside?: string) => {
    const at = drawn ? unspread(drawn) : null;
    const one = beside ?? (drawn && selected.length === 1 ? selected[0] : null);
    const inside = one && !isRoot(one) ? itemOf(one) : drawn ? isolated ?? null : null;
    const [viewKey, kind, groupsShown, dir, inGroup] = [tree, network, dview.groups, direction, groupView ? groupAt(beside ?? null) || (at && frameAt(at)) || (drawn ? dview.groups[0] : target ?? dview.groups[0]) : null];
    return whenMade((items, key) => {
      let out = items;
      let ws = (recall<Record<string, string[]>>(`${world}|workspaces`, {})[viewKey ?? ""] ?? []);
      if (inGroup) {
        const groupKind = groupKindsFor(out, world, [key], inGroup)[0] ?? linkKindsOf(out, world, "several parents")[0];
        return groupKind ? addToGroup(out, world, key, groupKind.key, inGroup).items : out;
      }
      if (isLoose(viewKey)) {
        ws = looseItems(out, world).map((t) => t.key); // the Loose view: it stays loose, beside the others
      } else if (kind && viewKey) {
        ws = [...ws, key];
        remember(`${world}|workspaces`, { ...recall<Record<string, string[]>>(`${world}|workspaces`, {}), [viewKey]: ws });
      } else if (multi) {
        // Several trees: inside the selected box, in its tree; with nothing selected, loose, in no tree
        // (owner, 2 Dec: it "automatically joins all trees"); Move inside onto a tree's box puts it at its top.
        if (inside && !isLooseBox(one)) return setParent(out, world, key, inside, treeOfBox(one!)).items;
        const loose = [...ws, key];
        remember(`${world}|workspaces`, { ...recall<Record<string, string[]>>(`${world}|workspaces`, {}), [viewKey!]: loose }); // in view, in no tree
        const made = arrangedLayout(out, world, viewKey, dir, new Set(), loose).find((b) => b.key === `${LOOSE_BLOCK}::${key}`);
        return made && at ? moveBoxes(out, world, viewKey, dir, [made.key], at.x - NODE_W / 2 - made.x, at.y - NODE_H / 2 - made.y, loose) : out; // where tapped
      } else if (inside) out = setParent(out, world, key, inside, viewKey).items;
      else if (viewKey) out = bringIntoScope(out, viewKey, key);
      const box = arrangedLayout(out, world, viewKey, dir, new Set(), ws).find((b) => b.key === key);
      if (box && at) out = moveBoxes(out, world, viewKey, dir, [key], at.x - NODE_W / 2 - box.x, at.y - NODE_H / 2 - box.y, ws);
      void groupsShown;
      return out;
    });
  };

  // --- Scope: bringing items in and taking them out (owner, 28 Nov) ---------------------------------
  // Into a tree: inside a box (if dropped on one), else at the top. Into a network: connected to a box
  // (with the network type shown), else into the workspace. Placed where dropped.
  const bringIn = async (all: string[], drawn: Point | null, onto: string | null) => {
    if (!tree) return;
    // A dot hidden from view, brought back (owner, 1 Dec): it snaps back to its place on the line.
    const unhide = all.filter((k) => hiddenHere.includes(k));
    if (unhide.length) setHiddenByView({ ...hiddenByView, [tree]: hidden.filter((k) => !unhide.includes(k)) });
    const keys = all.filter((k) => !unhide.includes(k));
    if (keys.length === 0) return setScopePicked([]);
    const at = drawn && unspread(drawn);
    if (groupView) {
      // Into the group whose frame (or member box) it was dropped on; Bring in: the group chosen beside it.
      const into = groupAt(onto) ?? frameAt(at) ?? target;
      if (into) addMembers(keys, into);
      return setScopePicked([]);
    }
    let items = data.items;
    let ws = workspace;
    const problems: string[] = [];
    for (const key of keys) {
      if (multi) {
        // Onto a box: inside it, in its tree; onto a tree's box: at that tree's top; else the loose row.
        if (onto && isRoot(onto)) items = bringIntoScope(items, treeOfBox(onto)!, key);
        else if (onto && !isLooseBox(onto)) {
          const result = setParent(items, world, key, itemOf(onto), treeOfBox(onto));
          if (result.problem) problems.push(`${nameOfKey(key)}: ${result.problem}`);
          else items = result.items;
        } else ws = [...new Set([...ws, key])];
      } else if (network) {
        if (onto && !isRoot(onto)) {
          const kinds = kindsOfView(tree);
          if (kinds.length > 1) {
            setJoining([key, onto]); // several network types shown: choose which
            continue;
          }
          const result = join(items, world, key, kinds[0], onto);
          if (result.problem) problems.push(`${nameOfKey(key)}: ${result.problem}`);
          else items = result.items;
        } else ws = [...new Set([...ws, key])];
      } else if (onto && !isRoot(onto)) {
        const result = setParent(items, world, key, onto, tree);
        if (result.problem) problems.push(`${nameOfKey(key)}: ${result.problem}`);
        else items = result.items;
      } else if (isolated) {
        // A branch isolated: "at the top" is inside it; an item of the rest of the tree moves here.
        const result = setParent(items, world, key, isolated, tree);
        if (result.problem) problems.push(`${nameOfKey(key)}: ${result.problem}`);
        else items = result.items;
      } else items = bringIntoScope(items, tree, key);
    }
    if (network || multi) setWorkspace(ws);
    // Where it was dropped (empty space only): each one a step down from the last.
    if (at && !onto) {
      keys.forEach((key, n) => {
        const box = arrangedLayout(items, world, tree, direction, new Set(), ws).find((b) => itemOf(b.key) === key && (!multi || isLooseBox(b.key)));
        if (box) items = moveBoxes(items, world, tree, direction, [box.key], at.x - NODE_W / 2 - box.x, at.y - NODE_H / 2 - box.y + n * (NODE_H + 10), ws);
      });
    }
    await undo.apply(items);
    setScopePicked([]);
    if (!at && keys.length) setFocus(keys[0]); // Bring in: shown where it landed
    if (problems.length) alert(`Not brought in:\n${problems.join("\n")}`);
  };
  // Out of scope: off a tree (what they held moves up); out of a network's workspace, and its connectors
  // of this type gone (asked first).
  // A branch copied into a new tree (owner, 2 Dec: "copy half way down a branch into a new tree"): the
  // same items, the box at its top; the new tree's card opens to settle its name and settings.
  const copyBranch = async (top: string, tree: string | undefined) => {
    if (!tree) return;
    const name = prompt(`Name for the new tree, starting at ${nameOfKey(top)}:`, `${linkKindsOf(data.items, world, "one parent").find((k) => k.key === tree)?.name ?? "tree"} (${nameOfKey(top)})`);
    if (!name) return;
    setCopyHow({ top, tree, name });
  };
  // How (owner, 2 Dec; 8 Dec: "also give the option to independently duplicate the objects"): derived,
  // a copy of the tree with the same items, or a copy with new items, duplicates of these.
  const [copyHow, setCopyHow] = useState<{ top: string; tree: string; name: string } | null>(null);
  const finishCopy = async (how: "derive" | "same" | "duplicate") => {
    if (!copyHow) return;
    const { top, tree, name } = copyHow;
    setCopyHow(null);
    const copy = cloneLinkKind(data.items, world, tree, name, { branch: top, duplicate: how === "duplicate" }, how === "derive");
    if (copy.problem) return alert(copy.problem);
    await undo.apply(copy.items);
    setSelected([]);
    setCopied({ key: copy.key!, name: name.trim() });
  };
  // Then where to look (owner, 8 Dec: "copy tree … with the option to switch on/to a new tree"): switch
  // the Diagram to the new tree, show it beside the ones shown, or open its card to settle it.
  const [copied, setCopied] = useState<{ key: string; name: string } | null>(null);
  const showCopied = (alongside: boolean) => {
    if (!copied) return;
    const wanted = alongside ? [...dview.trees, copied.key] : [copied.key];
    changeView({ type: "tree", trees: linkKindsOf(data.items, world, "one parent").map((k) => k.key).filter((k) => wanted.includes(k)) });
    setCopied(null);
  };

  // What can be done with the boxes selected: in the bar, and in a long press's pop-up (owner, 6 Dec).
  // A route through what's selected, in the order tapped (owner, 9 Dec: "built from diagrams … nodes
  // plus edges"): onto the event it's being picked for, or a new event.
  const picking = routePickFor(world);
  const pickingFor = picking?.event;
  const pickingName = eventOf(data.items, pickingFor)?.name;
  useEffect(() => keepPicked(world, selected), [selected, world]);
  const useAsRoute = async (route: { places: string[]; links: string[] }) => {
    if (picking && !pickingFor) (endRoutePick(), setSelected([]), setPickedLinks([]));
    if (pickingFor) {
      await save(data.items.map((i) => (i.key === pickingFor && i.kind === "event" ? { ...i, journey: { ...(i.journey ?? { places: [], links: [] }), ...route } } : i)));
      endRoutePick();
      setSelected([]);
      setPickedLinks([]);
      return localTo ? localTo.onDone() : nav.open({ name: "event", key: pickingFor });
    }
    nav.open({ name: "new-event", world, draft: { journey: route } });
  };
  const routeButton = (route: () => { places: string[]; links: string[] }) =>
    <button className={picking ? "primary" : ""} onClick={() => useAsRoute(route())}>{pickingFor ? "Use as the route" : picking ? "Make the journey" : "Journey along these…"}</button>;
  const selectionButtons = () => (
    <div className="selection-buttons">
      {selected.length >= 2 && routeButton(() => routeFromPlaces(data.items, world, selected.map(itemOf), shownKinds))}
      {selected.length === 2 && <button className={picking ? "" : "primary"} onClick={() => setJoining([itemOf(selected[0]), itemOf(selected[1])])}>Connect…</button>}
      {selected.length > 2 && <button onClick={() => setJoining([selected.slice(0, -1).map(itemOf), itemOf(selected[selected.length - 1])])}>Connect to the last…</button>}
      {selected.length > 1 && <button className={selected.length === 2 ? "" : "primary"} onClick={() => setGrouping(true)}>Create Container…</button>}
      {selected.length === 1 && <button onClick={() => createBeside(selected[0])}>+ Create new</button>}
      {selected.length === 1 && !isRoot(selected[0]) && !isFrame(selected[0]) && <button onClick={() => setRenaming(itemOf(selected[0]))}>Rename…</button>}
      {selected.length === 1 && network && collapsed.includes(selected[0]) && <button onClick={() => (setCollapsed(collapsed.filter((k) => k !== selected[0])), setSelected([]))}>Expand {nameOfKey(selected[0])}</button>}
      {selected.length === 1 && network && !collapsed.includes(selected[0]) && (() => {
        const up = pathOf(data.items, world, itemOf(selected[0])).slice(0, -1).reverse();
        return up.slice(0, 2).map((c) => <button key={c.key} onClick={() => (setCollapsed([...collapsed.filter((k) => !up.some((u) => u.key === k)), c.key]), setSelected([c.key]))}>Collapse into {c.name}</button>);
      })()}
      {selected.length === 1 && canIsolate && !isRoot(selected[0]) && selected[0] !== isolated && <button onClick={() => (isolate(selected[0]), setSelected([]), setView(null))}>Isolate branch</button>}
      {selected.length === 1 && tree && !network && !groupView && !looseView && !isRoot(selected[0]) && !isLooseBox(selected[0]) && !isFrame(selected[0]) && <button onClick={() => copyBranch(itemOf(selected[0]), treeOfBox(selected[0]))}>Copy branch…</button>}
      {tree && !looseView && selected.some((k) => !isRoot(k) && !isFrame(k) && !collapsed.includes(k)) && <button onClick={() => takeOutOfScope(selected.filter((k) => !isRoot(k) && !isFrame(k) && !collapsed.includes(k)))}>Remove {selected.length > 1 ? `${selected.length} ` : ""}from scope</button>}
      <button onClick={() => setSelected([])}>Clear</button>
    </div>
  );
  // A long press on a box, on a touch screen (owner, 6 Dec: "long press to bring up the box options"):
  // it's selected and its options come up beside it, Open card first.
  const [boxMenu, setBoxMenu] = useState<string | null>(null);
  const [looseEnd, setLooseEnd] = useState<{ box: string; link: string } | null>(null); // a missing connector's dot, tapped
  const PRESS_MS = 500;
  // The ✕ on a selected box (owner, 6 Dec, "quick remove from a tree"): out of scope at once (Undo
  // brings it back), in a tree, several trees, or a group (out of that group).
  const quickRemoves = (key: string) => !!tree && !network && !looseView && !isRoot(key) && !isFrame(key) && !isLooseBox(key);

  // `branch`: what they hold goes too (owner, 8 Dec: "the option should be given to take all branch
  // items out of scope"). Not given, in a tree, with something under one of them: asked first.
  const [outAsk, setOutAsk] = useState<string[] | null>(null);
  const underIn = (keys: string[]) => new Set(keys.filter((k) => !isRoot(k) && !isLooseBox(k)).flatMap((k) => descendantsOf(data.items, world, itemOf(k), treeOfBox(k)).map((d) => `${treeOfBox(k)}|${d.key}`))).size;
  const takeOutOfScope = async (keys: string[], branch?: boolean) => {
    if (!tree) return;
    const fromTree = !network && !groupView && !looseView;
    if (fromTree && branch === undefined && underIn(keys) > 0) return setOutAsk(keys);
    const out = (items: Item[], key: string, t: string | undefined) => (branch ? removeBranchFromScope(items, world, key, t) : removeFromScope(items, world, key, t));
    if (multi) {
      // Off the loose row, or out of the box's own tree.
      let items = data.items;
      for (const k of keys.filter((x) => !isRoot(x))) if (!isLooseBox(k)) items = out(items, itemOf(k), treeOfBox(k));
      setWorkspace(workspace.filter((w) => !keys.some((k) => isLooseBox(k) && itemOf(k) === w)));
      await undo.apply(items);
      return setSelected([]);
    }
    if (groupView) {
      // Out of the group it's shown in (the box's frame). Brought in by a group in that group: the
      // first such group is split (asked: a new group with the rest, or one holding the same already).
      let items = data.items;
      type Split = { group: string; nested: Membership; out: string[] };
      const splits: Split[] = [];
      for (const k of keys.filter((x) => !isFrame(x))) {
        const g = groupOfBox(k);
        if (!g) continue;
        const link = groupsOf(items, world, itemOf(k)).find((m) => m.thing.key === g);
        const nested = link ? undefined : broughtByGroupIn(data.items, world, g, itemOf(k));
        if (link) items = removeFromGroup(items, world, itemOf(k), link.linkKind.key, g);
        else if (nested && (!splits[0] || (splits[0].group === g && splits[0].nested.thing.key === nested.thing.key))) splits[0] = { group: g, nested, out: [...(splits[0]?.out ?? []), itemOf(k)] };
        else items = excludeFromGroup(items, g, itemOf(k), true); // brought in by a member: left out
      }
      // One item (or none) left of the group in it: that item alone, no question; more: asked.
      const collapsed = splits[0] ? collapseNestedGroup(items, world, splits[0].group, splits[0].nested, splits[0].out) : null;
      if (collapsed) items = collapsed;
      if (items !== data.items) await undo.apply(items);
      if (splits[0] && !collapsed) setSplitting(splits[0]);
      return setSelected([]);
    }
    if (network) {
      const gone = connectorsOf(data.items, world).filter((l) => shownKinds.includes(l.linkKind) && (keys.includes(l.from) || keys.includes(l.to)));
      if (gone.length && !confirm(`Take ${keys.length === 1 ? nameOfKey(keys[0]) : `${keys.length} items`} out of this network? ${counted(gone.length, "connector")} go too.`)) return;
      let items = data.items;
      for (const l of gone) items = removeLink(items, l.key);
      setWorkspace(workspace.filter((k) => !keys.includes(k)));
      await undo.apply(items);
    } else {
      let items = data.items;
      for (const key of keys) items = out(items, key, tree);
      await undo.apply(items);
    }
    setSelected([]);
  };
  const nameOfKey = (key: string) => itemName(data.items, itemOf(key), key);
  const tabText = (group: string) => {
    const frame = frames.find((f) => f.group.key === group);
    return clip(`${frame ? iconOf(data.items, frame.group) : ""} ${nameOfKey(group)} (${effectiveMembers(data.items, world, group).length})`, 28);
  };
  // A selected box in a network: the look of the network type it's in (owner, 30 Nov).
  const lookIn = (boxKey: string) => {
    const kind = storedLinkKind(data.items, networkOfThing(data.items, world, kindsOfView(tree ?? ""), itemOf(boxKey)), world);
    return selectedLook(kind, kind ? linkKindStyle(data.items, world, kind).colour : undefined);
  };
  // Once a new tree, network type or group is named, the Diagram shows it, empty, with Out of scope
  // open to bring items in (owner, 28 and 30 Nov): one step for all three.
  const showOnceMade = (type: "tree" | "network" | "group") =>
    whenMade((items, key) => {
      remember(`${world}|view-type`, type);
      if (type === "tree") remember(`${world}|tree`, key);
      else remember(`${world}|${type === "network" ? "view-networks" : "view-groups"}`, [key]);
      try {
        localStorage.setItem(`worldbuilder.view.diagram-scope|${world}`, "true");
      } catch {
        // not kept: the panel stays as it was
      }
      return items;
    });
  // A new tree or network type: its card first.
  const newView = (what: "one parent" | "none") => nav.open({ name: "new-kind", world, what, token: showOnceMade(what === "one parent" ? "tree" : "network") });
  // A new group (owner, 30 Nov: "also need new group"): an item, made through its card, of a kind a group
  // kind takes as the group; shown as its own frame. It becomes a group as its first member comes in.
  // Its card opens with Container set to Group (owner, 30 Nov): pick a group kind there, or make one.
  const newGroup = () => {
    const kinds = linkKindsOf(data.items, world, "several parents");
    const token = showOnceMade("group");
    remember("card-fold|item|container", true);
    nav.open({ name: "new-item", world, kind: groupKindFor(data.items, world), title: "A new group", token, container: "group", only: kinds.length ? kindsForNewItems(data.items, world, kinds.map((k) => k.key), ["to"]) : undefined });
  };
  // "+ Create new" with one box selected (owner, 28 Nov): inside it (a tree), connected to it (a
  // network showing one type; with several, into the workspace), or in its group; placed beside it.
  const createBeside = (boxKey: string) => {
    const box = byKey.get(boxKey);
    const at = box ? { x: box.x + NODE_W * 1.6, y: box.y + NODE_H * 2 } : { x: 0, y: 0 };
    if (network && tree) {
      const kinds = kindsOfView(tree);
      const other = itemOf(boxKey);
      const token = whenMade((items, key) => {
        if (kinds.length !== 1 || isRoot(boxKey)) {
          remember(`${world}|workspaces`, { ...recall<Record<string, string[]>>(`${world}|workspaces`, {}), [tree]: [...(recall<Record<string, string[]>>(`${world}|workspaces`, {})[tree] ?? []), key] });
          return items;
        }
        const result = join(items, world, other, kinds[0], key);
        return result.problem ? items : result.items;
      });
      return nav.open({ name: "new-item", world, token, title: `A new item, connected to ${nameOfKey(boxKey)}`, only: kindsHere(boxKey) });
    }
    const title = looseView ? "A new item, loose" : groupView ? `A new item, in ${groupAt(boxKey) ? nameOfKey(groupAt(boxKey)!) : "its group"}` : isRoot(boxKey) ? "A new item, at the top" : `A new item, inside ${nameOfKey(boxKey)}`;
    nav.open({ name: "new-item", world, token: madeAt(at, boxKey), title, only: kindsHere(boxKey) });
  };
  // The kinds a new item made here may have (owner, 29 Nov: "default is to not allow" what the view
  // doesn't take): inside a box in a tree, or in a group, the inside end; at a tree's top, either end;
  // in a network, either end of a type shown. Undefined: any kind (the view's card allows any).
  const kindsHere = (boxKey: string | null): string[] | undefined => {
    if (!tree || looseView) return undefined;
    if (groupView) return kindsForNewItems(data.items, world, linkKindsOf(data.items, world, "several parents").map((k) => k.key).slice(0, 1), ["from"]);
    if (network) return kindsForNewItems(data.items, world, kindsOfView(tree), ["from", "to"]);
    return kindsForNewItems(data.items, world, [tree], boxKey && !isRoot(boxKey) ? ["from"] : ["from", "to"]);
  };
  const frameAt = (p: Point | null) => (p ? frames.find((f) => p.x >= f.x && p.x <= f.x + f.w && p.y >= f.y && p.y <= f.y + f.h)?.group.key ?? null : null);
  // Into a group: straight in when none of them holds anything or has members; otherwise what each
  // brings is asked first (owner, 30 Nov).
  // What can't go in (already in it, a loop, not taken) is said first and left out.
  // Which group kind: one that fits them all and the group; more than one fits, the owner picks
  // (owner, 30 Nov: "what is the point of group kind given that I can't seem to allocate one").
  const addMembers = (boxKeys: string[], group: string) => {
    if (linkKindsOf(data.items, world, "several parents").length === 0) return alert("This world has no group kind yet (Kinds → Containers → + New group kind).");
    const keys = boxKeys.map(itemOf);
    const problems = keys.map((k) => ({ k, problem: addToGroup(data.items, world, k, kindFor([k], group), group).problem })).filter((p) => p.problem);
    if (problems.length) alert(`Not added to ${nameOfKey(group)}:\n${problems.map((p) => `${nameOfKey(p.k)}: ${p.problem}`).join("\n")}`);
    const fine = keys.filter((k) => !problems.some((p) => p.k === k));
    if (fine.length === 0) return;
    const kinds = groupKindsFor(data.items, world, fine, group).map((k) => k.key);
    if (needsBringsChoice(data.items, world, fine) || kinds.length > 1) return setBringing({ keys: fine, group, kinds });
    return addAll(fine, group, new Map(), kinds[0] ?? kindFor(fine, group));
  };
  const kindFor = (keys: string[], group: string) => (groupKindsFor(data.items, world, keys, group)[0] ?? groupKindsFor(data.items, world, keys)[0] ?? linkKindsOf(data.items, world, "several parents")[0]).key;
  const addAll = async (keys: string[], group: string, scopes: Map<string, Brings>, kind: string) => {
    let items = data.items;
    const problems: string[] = [];
    for (const key of keys) {
      const result = addToGroup(items, world, key, kind, group, scopes.get(key));
      if (result.problem) problems.push(`${nameOfKey(key)}: ${result.problem}`);
      else items = result.items;
    }
    await undo.apply(items);
    if (keys.length) setFocus(`${group}::${keys[0]}`);
    if (problems.length) alert(`Not added:\n${problems.join("\n")}`);
  };
  // Dragged from one group's frame to another group: in the new group (by its own kind), out of the old
  // one if it was in it directly. What can't go says why.
  const movedBetweenGroups = (start: Item[], boxKeys: string[], to: string): Item[] => {
    let items = start;
    const problems: string[] = [];
    for (const k of boxKeys) {
      const from = groupOfBox(k);
      if (from === to) continue;
      const kind = groupKindsFor(items, world, [itemOf(k)], to)[0];
      if (!kind) { problems.push(`${nameOfKey(k)}: ${nameOfKey(to)} doesn't take it`); continue; }
      const added = addToGroup(items, world, itemOf(k), kind.key, to);
      if (added.problem && !/already/.test(added.problem)) { problems.push(`${nameOfKey(k)}: ${added.problem}`); continue; }
      items = added.items;
      const link = from ? groupsOf(items, world, itemOf(k)).find((m) => m.thing.key === from) : undefined;
      if (link) items = removeFromGroup(items, world, itemOf(k), link.linkKind.key, from!);
    }
    if (problems.length) alert(`Not moved:\n${problems.join("\n")}`);
    return items;
  };
  // A carry from the panel: follows the pointer anywhere on the page; let go over the diagram, it lands.
  // `holdMs` (a row on a touch screen): only once held that long without moving; moving first is a scroll.
  // While carrying, the page scrolls near its top and bottom edges, so a box off screen can be reached
  // (owner, 6 Dec: on a phone the panel sits below the diagram).
  const startCarry = (keys: string[], e: ReactPointerEvent, holdMs = 0) => {
    if (keys.length === 0) return;
    const start = { x: e.clientX, y: e.clientY };
    let current = { keys, at: start, moved: false, touch: holdMs > 0 };
    let armed = holdMs === 0;
    // The row it came from is outlined once it's ready (owner, 12 Dec: as on the boards).
    const source = e.currentTarget as HTMLElement;
    let scroll = 0; // page scroll per frame while near an edge
    let frame = 0;
    const hold = holdMs ? window.setTimeout(() => {
      armed = true;
      current = { ...current, moved: true };
      setCarry(current);
      source.classList.add("drag-ready");
      navigator.vibrate?.(15);
    }, holdMs) : 0;
    const edgeScroll = () => {
      if (scroll) window.scrollBy(0, scroll);
      frame = requestAnimationFrame(edgeScroll);
    };
    frame = requestAnimationFrame(edgeScroll);
    const noScroll = (ev: TouchEvent) => armed && ev.cancelable && ev.preventDefault();
    const onMove = (ev: PointerEvent) => {
      const far = Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > tapSlop(ev.pointerType);
      if (!armed) return far ? stop() : undefined; // moved before the hold: a scroll, not a carry
      const moved = current.moved || far;
      current = { ...current, keys, at: { x: ev.clientX, y: ev.clientY }, moved };
      if (moved) source.classList.add("drag-ready");
      scroll = !moved ? 0 : ev.clientY < 80 ? -12 : ev.clientY > window.innerHeight - 110 ? 12 : 0;
      if (moved) setCarry(current);
    };
    const stop = () => {
      window.clearTimeout(hold);
      source.classList.remove("drag-ready");
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("touchmove", noScroll);
      setCarry(null);
    };
    const onUp = (ev: PointerEvent) => {
      stop();
      if (!armed || !current.moved || !view || !wrap.current) return;
      swallowNextClick();
      const r = wrap.current.getBoundingClientRect();
      if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
      const onto = document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-node]")?.getAttribute("data-node") ?? null;
      bringIn(keys, toDiagram({ x: ev.clientX - r.left, y: ev.clientY - r.top }, view), onto);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("touchmove", noScroll, { passive: false });
  };

  const wheel = (e: WheelEvent) => {
    if (!view) return;
    const at = local(e);
    const k = clamp(view.k * Math.exp(-e.deltaY * 0.0015), 0.2, 3);
    const anchor = toDiagram(at, view);
    setView({ k, tx: at.x - anchor.x * k, ty: at.y - anchor.y * k });
  };

  // The middle of what's being dragged on a group view: a member's box, or a group's handle.
  const dragCentre = (d: Drag): Point => {
    const box = byKey.get(d.key);
    const frame = frames.find((f) => f.group.key === d.key);
    const at = box ? { x: box.x + NODE_W / 2, y: box.y + NODE_H / 2 } : frame ? { x: frame.x + 40, y: frame.y + 16 } : { x: 0, y: 0 };
    return { x: at.x + d.dx, y: at.y + d.dy };
  };
  // Where a box is drawn: moved along with an arrange drag, or still (inside: a ghost follows).
  const drawnAt = (b: Box): Point => (drag && drag.moving.includes(b.key) ? { x: b.x + drag.dx, y: b.y + drag.dy } : { x: b.x, y: b.y });
  const edge = (parent: Point, child: Point): string => {
    if (direction === "across") {
      const [x1, y1, x2, y2] = [parent.x + NODE_W, parent.y + NODE_H / 2, child.x, child.y + NODE_H / 2];
      return `M${x1} ${y1} C${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}`;
    }
    const [x1, y1, x2, y2] = [parent.x + NODE_W / 2, parent.y + NODE_H, child.x + NODE_W / 2, child.y];
    return `M${x1} ${y1} C${x1} ${(y1 + y2) / 2}, ${x2} ${(y1 + y2) / 2}, ${x2} ${y2}`;
  };
  // --- The light drag (owner, 20 Dec: "Build B+ with the connectors following") ---------------------------
  // Each move shifts by hand what's carried: its boxes, a group's frame and handle, the tree's edges to and
  // from them, and the connectors with an end on them (drawn plain, in their colour, until the drop). The
  // rest of the Diagram is left as it is; one full drawing on the drop.
  function paintDrag(d: Drag) {
    const root = svgRef.current;
    if (!root) return;
    painted.current = d;
    root.classList.add("dragging");
    const { dx, dy } = dragAt.current;
    const moving = new Set(d.moving);
    const at = (b: Box): Point => (moving.has(b.key) ? { x: b.x + dx, y: b.y + dy } : { x: b.x, y: b.y });
    // The elements each move changes, found once a drag (a branch can carry hundreds).
    if (found.current.drag !== d) {
      const nodes = new Map<string, Element>();
      root.querySelectorAll("[data-node]").forEach((el) => nodes.set(el.getAttribute("data-node")!, el));
      const edges: { el: Element; b: Box; parent: Box }[] = [];
      root.querySelectorAll("[data-edge]").forEach((el) => {
        const b = byKey.get(el.getAttribute("data-edge")!);
        const parent = b?.parent ? byKey.get(b.parent) : undefined;
        if (b && parent && (moving.has(b.key) || moving.has(parent.key))) edges.push({ el, b, parent });
      });
      found.current = { drag: d, nodes, edges };
    }
    const node = (key: string) => found.current.nodes.get(key);
    for (const k of d.moving) {
      const b = byKey.get(k);
      const el = b && node(k);
      if (!el) continue;
      el.setAttribute("transform", `translate(${b.x + dx} ${b.y + dy})`);
      el.classList.add("moving");
    }
    for (const f of frames) {
      if (!d.dragged.includes(f.group.key)) continue;
      const tab = tabOf(f);
      node(f.group.key)?.setAttribute("transform", `translate(${tab.x + dx} ${tab.y + dy})`);
      node(f.group.key)?.classList.add("moving");
      const rect = root.querySelector(`[data-frame="${CSS.escape(f.group.key)}"] > rect`);
      rect?.setAttribute("x", String(f.x + dx));
      rect?.setAttribute("y", String(f.y + dy));
    }
    for (const { el, b, parent } of found.current.edges) el.setAttribute("d", edge(at(parent), at(b)));
    const layer = dragLayer.current;
    if (!layer) return;
    // Which connectors are carried, and which of their ends move: worked out once a drag.
    if (carriedFor.current.drag !== d) {
      const moves = (t: string) => { const s = shownBox(t); return !!s && moving.has(s.box.key); };
      carriedFor.current = { drag: d, lines: lines.map((l) => ({ l, a: moves(l.link.from), b: moves(l.link.to) })).filter((x) => x.a || x.b) };
    }
    const carried = carriedFor.current.lines;
    if (!dragHidden.current.length) {
      for (const { l } of carried) root.querySelectorAll<SVGElement>(`.link-lines [data-link="${CSS.escape(l.link.key)}"]`).forEach((el) => {
        el.style.visibility = "hidden";
        dragHidden.current.push(el);
      });
    }
    const shift = (moves: boolean, p: Point): Point => (moves ? { x: p.x + dx, y: p.y + dy } : p);
    layer.innerHTML = carried.map(({ l, a: am, b: bm }) => {
      const a = shift(am, l.a);
      const b = shift(bm, l.b);
      const dash = l.style.line === "dashed" ? "8 5" : l.style.line === "dotted" ? "1.5 4" : "";
      return `<path d="M${a.x} ${a.y}L${b.x} ${b.y}" stroke="${l.style.colour}" stroke-width="2.2" fill="none"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
    }).join("");
  }
  // Back where React drew them (it doesn't redo what it drew the same), then the hidden connectors shown.
  function unpaintDrag() {
    if (painted.current) {
      dragAt.current = { dx: 0, dy: 0 };
      paintDrag(painted.current);
      svgRef.current?.querySelectorAll(".diagram-node.moving").forEach((el) => el.classList.remove("moving"));
      svgRef.current?.classList.remove("dragging");
      painted.current = null;
      found.current = { drag: null, nodes: new Map(), edges: [] };
      carriedFor.current = { drag: null, lines: [] };
    }
    for (const el of dragHidden.current) el.style.visibility = "";
    dragHidden.current = [];
    if (dragLayer.current) dragLayer.current.innerHTML = "";
  }
  // After any drawing while a drag is under way, what's carried is put where the drag is.
  useLayoutEffect(() => {
    if (dragNow.current) paintDrag(dragNow.current);
  });
  // Where a link's end is drawn: its box, else the nearest box above it that's showing (its branch is
  // folded: the line is marked "via"); not in this tree at all: not drawn (owner, 27 Nov).
  // The box an item is drawn in: its own, else (folded away in a tree) the nearest box above it.
  const shownBox = (thing: string): { box: Box; via: boolean } | null => {
    const own = byKey.get(thing) ?? (multi ? boxes.find((b) => itemOf(b.key) === thing) : undefined); // several trees: its first box
    if (own) return { box: own, via: false };
    if (network) {
      // A network folds nothing away, unless part of it is collapsed into a container's box.
      const c = collapsedAbove(thing);
      return c && byKey.has(c) ? { box: byKey.get(c)!, via: true } : null;
    }
    const above = pathOf(data.items, world, thing, tree).slice(0, -1).reverse().find((t) => byKey.has(t.key));
    return above ? { box: byKey.get(above.key)!, via: true } : null;
  };
  // Where a line leaves a box: the middle of the side facing the other end (owner, 28 Nov: "snap to
  // whichever facing is most reasonable rather than … the bottom of a thumbnail").
  const endAt = (thing: string, other: string) => {
    const mine = shownBox(thing);
    if (!mine) return null;
    const a = drawnAt(mine.box);
    const theirs = shownBox(other);
    const b = theirs ? drawnAt(theirs.box) : a;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    // Far apart in one column (or row): a straight line would run behind the boxes between, so it
    // leaves from the outer side and bows out round them.
    const rect = { x: a.x, y: a.y, w: NODE_W, h: NODE_H }; // for ends anywhere on the edge
    if (Math.abs(dx) < NODE_W / 2 && Math.abs(dy) > NODE_H * 1.6) return { p: { x: a.x + NODE_W, y: a.y + NODE_H / 2 }, via: mine.via, bow: { x: 1, y: 0 }, rect };
    if (Math.abs(dy) < NODE_H / 2 && Math.abs(dx) > NODE_W * 1.6) return { p: { x: a.x + NODE_W / 2, y: a.y + NODE_H }, via: mine.via, bow: { x: 0, y: 1 }, rect };
    const p = Math.abs(dx) / NODE_W > Math.abs(dy) / NODE_H
      ? { x: dx > 0 ? a.x + NODE_W : a.x, y: a.y + NODE_H / 2 }
      : { x: a.x + NODE_W / 2, y: dy > 0 ? a.y + NODE_H : a.y };
    return { p, via: mine.via, rect };
  };
  // The network's own links are always drawn (they are its lines); others as Layers says.
  const linksAsked = groupView ? [] : plainLinks(data.items, world).filter((l) => (network && shownKinds.includes(l.linkKind)) || (linksOn && !hiddenOutlines.includes(linkRowId(l.linkKind))));
  const lines = linkLines(data.items, world, inBlocks(linksAsked), endAt);
  // A connector shown in Layers whose other end isn't drawn here (owner, 6 Dec): a dot on the box at the
  // end that is, in the connector's colour; tapping it says what's missing.
  const boxesHolding = (thing: string): Box[] => {
    if (!multi) return shownBox(thing) ? [shownBox(thing)!.box] : [];
    return boxes.filter((b) => itemOf(b.key) === thing && !isRoot(b.key) && !layersOffIn.includes(treeOfBox(b.key)!));
  };
  const looseEnds = new Map<string, Link[]>(); // box key → its connectors that end out of view
  for (const l of linksAsked) {
    for (const [here, there] of [[l.from, l.to], [l.to, l.from]]) {
      if (boxesHolding(there).length) continue;
      for (const b of boxesHolding(here)) looseEnds.set(b.key, [...(looseEnds.get(b.key) ?? []), l]);
    }
  }
  // Places sitting on a drawn stretch, on its line (owner, 1 Dec); on a road with no stretch derived,
  // hollow, spread evenly over the road. Hidden ones go to Out of scope; a world item can be a thumbnail.
  const viewKey = tree ?? "";
  const hidden = hiddenByView[viewKey] ?? [];
  const thumbsHere = thumbsByView[viewKey] ?? false;
  const flipped = flippedByView[viewKey] ?? [];
  const isThumb = (key: string) => thumbsHere !== flipped.includes(key);
  const hiddenHere: string[] = [];
  const marks = new Map<string, Mark[]>();
  const markLabel = (key: string, thumb: boolean) => {
    const t = thingOf(data.items, key);
    if (isAlongKey(key)) return clip(alongName(data.items, key), 14);
    return thumb && t ? clip(`${iconOf(data.items, t)} ${t.name}`, 15) : clip(nameOfKey(key), 14);
  };
  const addMark = (link: string, key: string, share: number | undefined, hollow: boolean, beside = false) => {
    if (hidden.includes(key)) return void (hiddenHere.includes(key) || hiddenHere.push(key));
    const m: Mark = { key, label: markLabel(key, isThumb(key)), share, hollow, selected: selected.includes(key), ...(beside ? { beside } : {}) };
    marks.set(link, [...(marks.get(link) ?? []), m]);
  };
  if (sittersShown && anySitters) {
    const drawn = new Set(lines.map((l) => l.link.key));
    const named = new Set<string>(); // a range's name, once, on the first line it's on
    // Ranges (owner, 13 Dec: "two dots, start and end, with a body in the middle"), as rangesToDraw says.
    const spans = rangesToDraw(data.items, world, lines.filter((l) => l.link.partOf?.length || l.link.asThing || l.link.along?.length).map((l) => l.link));
    for (const l of lines) {
      if (!l.link.partOf?.length && !l.link.asThing && !l.link.along?.length) continue;
      const ranges = new Set(spansNear(data.items, l.link));
      // An item's range is keyed by its sitting link; it's drawn, picked and hidden as the item.
      const placeOf = (k: string) => (isAlongKey(k) ? k : (linkOf(data.items, k)?.from ?? k));
      const rangePlaces = new Set([...ranges].map(placeOf));
      const points = sittersOnStretch(data.items, world, l.link);
      for (const x of points) if (!rangePlaces.has(x.place)) addMark(l.link.key, x.place, x.share, x.share === undefined, sitsBeside(data.items, x.link));
      for (const range of ranges) {
        const span = spans.get(l.link.key)?.get(range);
        if (!span) continue;
        const key = placeOf(range);
        if (hidden.includes(key)) {
          if (!hiddenHere.includes(key)) hiddenHere.push(key);
          continue;
        }
        const sat = isAlongKey(range) ? undefined : linkOf(data.items, range);
        const beside = sat ? !!sat.beside : !!alongEntryOf(data.items, range)?.beside;
        const m: Mark = { key, label: named.has(key) ? "" : markLabel(key, false), share: span.from, to: span.to, ends: [span.from > 1e-9, span.to < 1 - 1e-9], selected: selected.includes(key), ...(beside ? { beside, ...(span.back ? { back: true } : {}) } : {}) };
        named.add(key);
        marks.set(l.link.key, [...(marks.get(l.link.key) ?? []), m]);
      }
    }
    for (const road of new Set(lines.flatMap((l) => l.link.partOf ?? []))) {
      const off = sittersOffStretch(data.items, world, road);
      const run = alongLinks(data.items, world, road).pieces[0]?.runs[0];
      if (!off.length || !run) continue;
      off.forEach((x, i) => {
        // Evenly over the road, each in the middle of its share of it, never on a town's box.
        const u = ((i + 0.5) / off.length) * run.links.length;
        const n = Math.min(Math.floor(u), run.links.length - 1);
        const link = run.links[n];
        const along = Math.min(0.8, Math.max(0.2, u - n));
        if (drawn.has(link.key)) addMark(link.key, x.place, run.points[n] === link.from ? along : 1 - along, true);
      });
    }
  }
  // Thumbnails: where they were dragged, else beside their dot, alternate sides; the drag under way on top.
  const thumbBase = new Map<string, Point>();
  {
    const stored = thumbOffsets(data.items, world, tree, direction);
    markPoints(lines, marks, 1, 14).forEach(({ mark, normal }, n) => {
      if (!isThumb(mark.key)) return;
      const side = n % 2 ? -1 : 1;
      const base = stored.get(mark.key) ?? { x: normal.x * 60 * side, y: normal.y * 60 * side };
      thumbBase.set(mark.key, base);
      mark.thumb = thumbDrag?.key === mark.key ? { x: base.x + thumbDrag.dx, y: base.y + thumbDrag.dy } : base;
    });
  }
  const bands = containersOn && !groupView ? containerBands(data.items, world, linkContainersIn(data.items, world).filter((c) => !hiddenOutlines.includes(containerRowId(c.key))), endAt, lines, 1, 14, inBlocks) : [];
  const sitterKeys = new Set([...marks.values()].flat().map((m) => m.key));
  const bandKeys = new Set(bands.map((b) => b.container.key));
  const onlyBands = selected.length > 0 && selected.every((k) => bandKeys.has(k) && !byKey.has(k));
  const onlySitters = selected.length > 0 && selected.every((k) => sitterKeys.has(k) && !byKey.has(k));
  const hiddenThings = hiddenHere.map((k) => thingOf(data.items, k)).filter((t): t is Thing => !!t && !outside.some((o) => o.key === t.key));
  const outsideShown = [...outside, ...hiddenThings];
  // Boxes there, but none on screen (panned or zoomed away): a note with Fit.
  const nothingInView = !!(size && view && (boxes.length || frames.length) && ![...boxes.map((b) => ({ x: b.x, y: b.y, w: NODE_W, h: NODE_H })), ...frames].some((b) => {
    const x = b.x * view.k + view.tx;
    const y = b.y * view.k + view.ty;
    return x + b.w * view.k > 0 && y + b.h * view.k > 0 && x < size.w && y < size.h;
  }));
  const bulge = undefined; // lines run side to side, straight (spread apart when several share ends)
  // Where the events' dots go: along each connector's curve as drawn (owner, 12 Dec).
  const eventCurves = eventsView ? curvesByLink(lines, 1, 14, bulge) : new Map<string, Curve>();
  const eventGeometry: Geometry = {
    centreOf: (place) => {
      const b = boxes.find((x) => itemOf(x.key) === place);
      if (!b) return undefined;
      const p = drawnAt(b);
      return { x: p.x + NODE_W / 2, y: p.y + NODE_H / 2 };
    },
    curveOf: (link) => eventCurves.get(link),
  };
  const thingNamed = (key: string) => itemName(data.items, key);
  const worldName = worldOf(data.items, world)?.name ?? "World";
  // An item's name in this tree, or its other name shown here (owner, 2 Dec).
  // With several trees, each tree's own box shows its name (and what a derived tree follows).
  const treeName = (t: string | undefined) => { const k = linkKindsOf(data.items, world, "one parent").find((x) => x.key === t); const base = k?.basedOn ? data.items.find((i) => i.key === k.basedOn)?.name : undefined; return `${k?.name ?? ""}${base ? ` ← ${base}` : ""}`; };
  const label = (b: Box) => (multi && isRoot(b.key) ? treeName(treeOfBox(b.key)) : b.thing ? `${iconOf(data.items, b.thing)} ${shownAs(b.thing, groupView ? undefined : treeOfBox(b.key))?.name ?? b.thing.name}` : rootName);
  // The black box at the top of one tree: the tree's name (owner, 8 Dec: "instead of the world name …
  // the tree name in the black box"); a network or group keeps the world's.
  const rootName = dview.type === "tree" && tree && !network ? treeName(tree) || worldName : worldName;
  const frameViews = frames.map((f) => `${GROUP_FRAME}${f.group.key}`);
  const handPlaced = groupView ? frameViews.some((v) => hasHandPlacing(data.items, world, v, direction)) : hasHandPlacing(data.items, world, tree, direction);
  const tidy = () => (groupView ? frameViews.reduce((items, v) => tidyLayout(items, world, v, direction), data.items) : tidyLayout(data.items, world, tree, direction));

  // Network types ticked or unticked in the view (owner, 1 Dec): their layer rows, and the link
  // containers holding their connectors, are switched on or off with them.
  const containersFor = (kinds: string[]) =>
    linkContainersIn(data.items, world).filter((c) => data.items.some((i) => i.kind === "link" && i.world === world && i.partOf?.includes(c.key) && kinds.includes(i.linkKind)));
  const layerRowsFor = (kinds: string[]) => [...kinds.map(linkRowId), ...containersFor(kinds).map((c) => containerRowId(c.key))];
  const changeView = (v: Partial<DiagramView>) => {
    if (v.networks) {
      const added = v.networks.filter((k) => !dview.networks.includes(k));
      const removed = dview.networks.filter((k) => !v.networks!.includes(k));
      const on = layerRowsFor(added);
      const stillShown = [...v.networks, ...kindsShownNow().filter((k) => !removed.includes(k))];
      const off = [...removed.map(linkRowId), ...containersGoingWith(data.items, world, removed, stillShown).map(containerRowId)].filter((r) => !layerRowsFor(v.networks!).includes(r));
      setHiddenOutlines([...hiddenOutlines.filter((h) => !on.includes(h)), ...off.filter((r) => !hiddenOutlines.includes(r))]);
      if (added.length && !containersShown) setContainersShown(true);
    }
    setDview(v);
  };

  // A flag's view (owner, 6 Dec: the ⚠ offers "open the tree"): switched to, its items picked.
  const showFlag = (v: FlagView) => {
    changeView(v.type === "tree" ? { type: "tree", trees: [v.kind] } : v.type === "network" ? { type: "network", networks: [v.kind] } : { type: "group", groups: [v.kind] });
    setSelected(v.type === "group" ? v.items.map((k) => `${v.kind}::${k}`) : v.items);
    setMisfitsShown(false);
  };
  // Zoom to (owner, 8 Dec: "a 'zoom to' to centre the screen on the offending item (if not already on
  // it)"): its view, if this isn't it, then centred on its box unless the box is in sight already.
  const [zoomTo, setZoomTo] = useState<{ key: string; switched: boolean } | null>(null);
  const zoomToFlag = (key: string, v: FlagView | undefined) => {
    const shown = !v || (v.type === dview.type && (v.type === "tree" ? dview.trees : v.type === "network" ? dview.networks : dview.groups).includes(v.kind));
    if (!shown && v) showFlag(v);
    else (setSelected(boxes.filter((b) => !isRoot(b.key) && itemOf(b.key) === key).map((b) => b.key)), setMisfitsShown(false));
    setZoomTo({ key, switched: !shown });
  };
  useEffect(() => {
    if (!zoomTo || !size || !view) return;
    setZoomTo(null);
    const b = boxes.find((x) => !isRoot(x.key) && itemOf(x.key) === zoomTo.key);
    if (!b) return alert(`${nameOfKey(zoomTo.key)} isn't drawn here: folded away, hidden or out of scope.`);
    const k = view.k < 0.5 ? 1 : view.k;
    const [x, y] = [b.x * view.k + view.tx, b.y * view.k + view.ty];
    const inSight = x >= 0 && y >= 0 && x + NODE_W * view.k <= size.w && y + NODE_H * view.k <= size.h;
    if (zoomTo.switched || !inSight) setView({ k, tx: size.w / 2 - (b.x + NODE_W / 2) * k, ty: size.h / 2 - (b.y + NODE_H / 2) * k });
    wrap.current?.scrollIntoView({ block: "nearest" }); // the Diagram itself in sight, on a phone
  }, [zoomTo, boxes.length, size]);

  // --- Delete and Backspace (owner, 1 Dec) -----------------------------------------------------------
  // On what's selected: Delete asks (out of scope, or delete completely); Shift+Delete deletes at once.
  // Undo brings it back. Ignored while typing in a box.
  const outOfView = async (keys: string[]) => {
    const dots = keys.filter((k) => sitterKeys.has(k) && !byKey.has(k));
    const rest = keys.filter((k) => !dots.includes(k) && !bandKeys.has(k));
    if (dots.length) setHiddenByView({ ...hiddenByView, [viewKey]: [...new Set([...hidden, ...dots])] });
    if (rest.length) await takeOutOfScope(rest);
    setSelected([]);
  };
  const deleteCompletely = async (keys: string[], links: string[]) => {
    let items = data.items;
    for (const k of new Set(keys.map(itemOf))) if (!isRoot(k)) items = keepSpansAt(items, k); // a span to it stays where it was (13 Dec)
    for (const l of links) items = removeLink(items, l);
    for (const k of new Set(keys.map(itemOf))) if (!isRoot(k)) items = removeThing(items, k);
    await undo.apply(items);
    setSelected([]);
    setPickedLinks([]);
    setDeleting(null);
  };
  const onDeleteKey = useRef<(e: KeyboardEvent) => void>(() => {});
  onDeleteKey.current = (e: KeyboardEvent) => {
    if (e.key !== "Delete" && e.key !== "Backspace") return;
    const t = e.target as HTMLElement | null;
    if (t && (t.closest("input, textarea, select, [contenteditable=true]") || t.isContentEditable)) return;
    const keys = selected.filter((k) => !isRoot(k));
    if (keys.length === 0 && pickedLinks.length === 0) return;
    e.preventDefault();
    if (e.shiftKey) return void deleteCompletely(keys, pickedLinks);
    setDeleting({ keys, links: pickedLinks });
  };
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onDeleteKey.current(e);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  // Which group Bring in puts them in: one shown, said; several, chosen.
  const intoChoice = { groups: frames.map((f) => ({ key: f.group.key, name: f.group.name })), value: target, onChange: setIntoGroup };

  const body = (
    <>
      <div className="diagram-bar">
        <Segments value={tab} options={[["diagram", "Diagram"], ["list", "List"]]} onChange={setTab} />
        <ViewPicker data={data} world={world} view={rawView} onChange={changeView} onOpen={(key) => nav.open({ name: groupView ? "place" : "link-kind", key })} />
        {misfits.length > 0 && <span className="tool-row"><FlagButtons flags={misfits} onOpen={() => setMisfitsShown(true)} /></span>}
        <span className="tool-row">
          <button className="tool" onClick={() => newView("one parent")}>+ New tree</button>
          <button className="tool" onClick={() => newView("none")}>+ New network type</button>
          <button className="tool" onClick={newGroup}>+ New group</button>
          {/* A journey made here, as Connect makes a connector (owner, 9 Dec): tap the places in order. */}
          <button className="tool" onClick={() => {
            startRoutePick(world);
            setSelected([]);
            setPickedLinks([]);
            // Shown on the networks, as a route is picked (owner, 9 Dec: "a diagram showing the networks").
            if (!network) setDview({ type: "network", networks: linkKindsIn(data.items, world).filter((k) => k.hierarchy === "none").map((k) => k.key) });
          }}>+ New journey</button>
          <button className="tool" onClick={() => setQuick(true)}>Quick add</button>
        </span>
        {tab === "diagram" && <>
        <Segments value={direction} options={[["across", "Across"], ["down", "Down"]]} onChange={setDirection} />
        {groupView && (
          <span className="tool-row areas-menu">
            <button className={Object.keys(lookHere).length ? "tool on" : "tool"} onClick={() => setLookMenu(!lookMenu)}>Look ▾</button>
            {lookMenu && frames[0] && <GroupLookMenu look={lookOf(frames[0].group)} changed={Object.keys(lookHere).length + Object.keys(frameLook).length > 0} onChange={(patch) => setLookHere({ ...lookHere, ...patch })} onReset={() => (setLookHere({}), setFrameLook({}))} onClose={() => setLookMenu(false)} />}
          </span>
        )}
        {groupView && <label className="choice"><input type="checkbox" checked={includeEmpty} onChange={() => setIncludeEmpty(!includeEmpty)} /> Include empty</label>}
        {groupView && (
          <span className="all-frames">
            <span className="sub">All frames</span>
            <Segments value={frames.length === 0 ? undefined : frames.every((f) => lookOf(f.group).trees) ? true : frames.every((f) => !lookOf(f.group).trees) ? false : undefined} options={[[true, "As trees"], [false, "As items"]]} onChange={(trees) => setAllTrees(!!trees)} />
          </span>
        )}
        <Segments value={mode} options={[["arrange", "Arrange"], !network && !looseView && ["inside", "Move inside"], ["join", "Connect"]]} onChange={setMode} />
        {!network && !looseView && <label className="choice"><input type="checkbox" checked={withBranch} onChange={() => setWithBranch(!withBranch)} /> Branch follows</label>}
        <label className="choice"><input type="checkbox" checked={scopeShown} onChange={() => setScopeShown(!scopeShown)} /> Out of scope ({outsideShown.length + restOfTree.length})</label>
        {isolated && <span className="isolated-chip">Only {nameOfKey(isolated)} <button className="tool" onClick={() => (isolate(null), setView(null))}>Whole tree</button></span>}
        {!groupView && <label className="choice"><input type="checkbox" checked={explode} onChange={() => setExplode(!explode)} /> Explode</label>}
        {!groupView && !network && !looseView && (
          <span className="compact-setting">
            <label className="choice"><input type="checkbox" checked={compact} onChange={() => setCompact(!compact)} /> Compact</label>
            {compact && <label className="sub per-row"><input type="number" min={1} max={12} value={perRow} onChange={(e) => setPerRow(Math.max(1, Math.min(12, Number(e.target.value) || 1)))} /> to a row</label>}
          </span>
        )}
        <span className="tool-row outlines-menu">
          <button className={outlined.length || linksOn ? "tool on" : "tool"} onClick={() => setOutlineMenu(!outlineMenu)}>Layers ▾</button>
          {outlineMenu && (
            <OverlayMenu label="outlines and links" master={outlinesAll} onMaster={() => setOutlinesAll(!outlinesAll)} sets={outlineSets} onSet={pickSet} onRow={pickRow} onClose={() => setOutlineMenu(false)} onOpen={(row) => (setOutlineMenu(false), nav.open({ name: row.opens, key: row.key }))} />
          )}
        </span>
        <span className="tool-row">
          <button className="tool" disabled={!undo.canUndo} onClick={undo.undo} aria-label="Undo">↶ Undo</button>
          <button className="tool" disabled={!undo.canRedo} onClick={undo.redo} aria-label="Redo">↷ Redo</button>
          {handPlaced && <button className="tool" onClick={() => confirm("Back to the automatic layout for this tree, this way round?") && undo.apply(tidy())}>Tidy</button>}
          <button className="tool" onClick={() => setView(fit())}>Fit</button>
        </span>
        </>}
        {tab === "list" && (
          <span className="tool-row">
            {/* Show all: a box of everything not in the list's other sections (owner, 11 Dec); picking every
                tree, network or group is its own button. */}
            <label className="choice"><input type="checkbox" checked={showAll} onChange={() => setShowAll(!showAll)} /> Show all</label>
            {dview.type !== "loose" && <button className="tool" onClick={() => changeView(allOfView(data, world, dview.type))}>{dview.type === "tree" ? "All trees" : dview.type === "network" ? "All networks" : "All groups"}</button>}
            <button className="tool" disabled={!undo.canUndo} onClick={undo.undo} aria-label="Undo">↶ Undo</button>
            <button className="tool" disabled={!undo.canRedo} onClick={undo.redo} aria-label="Redo">↷ Redo</button>
          </span>
        )}
      </div>
      {tab === "list" ? (
        tree ? (
          <DiagramList
            data={data}
            nav={nav}
            world={world}
            network={network}
            inScope={boxes.filter((b) => !isRoot(b.key) && b.thing).map((b) => ({ key: b.key, thing: b.thing!, note: groupView ? nameOfKey(groupOfBox(b.key) ?? "") : undefined }))}
            outOfScope={outside}
            loose={looseItems(data.items, world)}
            connectors={network ? connectorsOf(data.items, world).filter((l) => shownKinds.includes(l.linkKind)) : []}
            onBringIn={(keys) => bringIn(keys, null, null)}
            onTakeOut={takeOutOfScope}
            into={groupView ? intoChoice : undefined}
            onNew={(kind, inView) => nav.open({ name: "new-item", world, kind, title: inView ? "A new item, in this view" : "A new item, not in this view", ...(inView ? { token: madeAt(null) } : {}) })}
            takes={kindsHere(null)}
            elsewhere={showAll ? elsewhereOf(data.items, world, new Set([...boxes.filter((b) => b.thing).map((b) => b.thing!.key), ...outside.map((t) => t.key), ...looseItems(data.items, world).map((t) => t.key)])) : undefined}
          />
        ) : <p className="hint">Choose what to show above.</p>
      ) : <>
      {eventsView && <EventsSlider runs={runs} t={eventsT} set={setEventsT} settings={worldSettings(data.items, world)} />}
      {emptyView && <p className="hint">Nothing chosen: tick {dview.type === "network" ? "network types" : "groups"} to show in the list above.</p>}
      {network && boxes.length === 0 && <p className="hint">Nothing in this network yet: bring items in from Out of scope (drag one onto another to connect them), or connect two with Connect.</p>}
      {/* What's selected, in a bar of its own that keeps its height (owner, 26 Nov: the Group button
          was cut off in the hint line until something else changed). */}
      {picking && (
        <p className="route-picking">
          {pickingFor ? <>Picking the route for <b>{pickingName ?? "the event"}</b></> : <>A new journey</>}: tap the places in order, or the connectors, then <b>{pickingFor ? "Use as the route" : "Make the journey"}</b>. A connector tapped on the way can be opened to edit; the places stay picked.{" "}
          <button className="link" onClick={() => (endRoutePick(), setSelected([]), localTo ? localTo.onDone() : pickingFor ? nav.open({ name: "event", key: pickingFor }) : undefined)}>Cancel</button>
        </p>
      )}
      <div className="selection-bar diagram-selection">
        {pickedLinks.length > 0 && (selected.length === 0 || picking) ? (
          <LinkBar data={data} world={world} linkKeys={pickedLinks} onOpen={(key) => nav.open({ name: "link", key })} onContainer={() => setLinkContainer(true)} apply={(items) => undo.apply(items)} onClose={() => setPickedLinks([])} extra={routeButton(() => (picking && selected.length >= 2 ? routeFromPlaces(data.items, world, selected.map(itemOf), shownKinds) : routeFromLinks(data.items, pickedLinks)))} />
        ) : selected.length === 1 && isFrame(selected[0]) ? (
          <FrameInfo data={data} group={frames.find((f) => f.group.key === selected[0])!.group} look={lookOf(frames.find((f) => f.group.key === selected[0])!.group)} onChange={(patch) => setFrame(selected[0], patch)} onOpen={() => nav.open({ name: "place", key: selected[0] })} onClose={() => setSelected([])} />
        ) : onlyBands ? (
          <>
            <div className="title">{selected.length === 1 ? nameOfKey(selected[0]) : `${selected.length} selected`} <span className="sub">· link container</span></div>
            <div className="selection-buttons">
              {selected.length === 1 && <button className="primary" onClick={() => nav.open({ name: "place", key: selected[0] })}>Open</button>}
              <button onClick={() => setSelected([])}>Clear</button>
            </div>
          </>
        ) : onlySitters ? (
          <>
            <div className="title">{selected.length === 1 ? nameOfKey(selected[0]) : `${selected.length} selected`} <span className="sub">· on a road</span></div>
            <div className="selection-buttons">
              {selected.length === 1 && <button className="primary" onClick={() => nav.open({ name: "place", key: selected[0] })}>Open</button>}
              <button onClick={() => (setHiddenByView({ ...hiddenByView, [viewKey]: [...new Set([...hidden, ...selected])] }), setSelected([]))}>Hide from view</button>
              <button onClick={() => setFlippedByView({ ...flippedByView, [viewKey]: [...flipped.filter((k) => !selected.includes(k)), ...selected.filter((k) => !flipped.includes(k))] })}>{isThumb(selected[0]) ? "As a dot" : "As a thumbnail"}</button>
              <button onClick={() => setSelected([])}>Clear</button>
            </div>
          </>
        ) : selected.length > 0 ? (
          <>
            <div className="title">{selected.length} selected <span className="sub">· drag one to move them all</span></div>
            {selectionButtons()}
          </>
        ) : (
          <span className="sub">
            Tap: select (two to connect) · lines: select (several: a link container) · double-tap: open, or a new item ·{" "}
            {groupView ? (mode === "arrange" ? "drag to arrange; into another group: moved there" : mode === "inside" ? "drop on a group's name: into it; on a box in a tree: inside it" : "drop on a box: connect") : mode === "arrange" ? (network ? "drag to arrange" : compactNow ? "Compact: for viewing, boxes stay in place (untick it to arrange)" : withBranch ? "branches follow" : "boxes move on their own") : mode === "inside" ? "drop on a box: inside" : "drop on a box: connect"}
          </span>
        )}
      </div>
      <div className="diagram-layout">
      <div className="canvas-wrap diagram-wrap" ref={wrapRef} onTouchStart={(e) => e.stopPropagation()} onTouchEnd={(e) => e.preventDefault()} onWheel={wheel}>
        {size && view && nothingInView && (
          <p className="nothing-in-view">Nothing in view · <button className="link" onClick={() => setView(fit())}>Fit</button></p>
        )}
        {size && view && (
          <svg ref={svgRef} style={network || groupView ? undefined : selectedLook(storedLinkKind(data.items, tree, world))} width={size.w} height={size.h} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            <g transform={`translate(${view.tx} ${view.ty}) scale(${view.k})`}>
              {/* Each outlined member's box gets a border (offset per outline, so several nest), joined by a
                  line to the next member, the name on the first: no shape round boxes that aren't in it. */}
              {outlines.flatMap((o, i) => (multi ? multiTrees.filter((t) => !layersOffIn.includes(t)) : [null]).map((block) => {
                // Several trees: by item, one outline per tree drawn (owner, 2 Dec: groups didn't show).
                const inBlock = (b: Box) => !block || treeOfBox(b.key) === block;
                const members = boxes.filter((b) => inBlock(b) && !isRoot(b.key) && (o.members.includes(itemOf(b.key)) || itemOf(b.key) === o.thing.key)).map(drawnAt);
                if (members.length === 0) return null;
                const gap = 4 + (i % 4) * 4;
                const centres = members.map((p) => ({ x: p.x + NODE_W / 2, y: p.y + NODE_H / 2 }));
                const n = otherTrees.findIndex((k) => k.key === o.tree);
                return (
                  <g key={`${outlineId(o)}|${block ?? ""}`} className={(o.by === "group" ? "outline group" : `outline tree-${n % 3}`) + (outlineHover === outlineId(o) ? " lit" : "")} style={{ color: outlineColour(o) }}>
                    {centres.length > 1 && <path className="outline-join" d={centres.map((p, j) => `${j ? "L" : "M"}${p.x} ${p.y}`).join(" ")} />}
                    {members.map((p, j) => <rect key={j} x={p.x - gap} y={p.y - gap} width={NODE_W + gap * 2} height={NODE_H + gap * 2} rx={10} />)}
                    <text x={members[0].x - gap + 2} y={members[0].y - gap - 3}>{o.thing.name}</text>
                  </g>
                );
              }))}
              {frames.map((f) => (
                <g key={f.group.key} data-frame={f.group.key} className={"group-frame" + (drag && groupView && drag.frame === f.group.key && groupAt(drag.key) !== f.group.key ? " target" : "")}>
                  <rect x={f.x + (drag?.dragged.includes(f.group.key) ? drag.dx : 0)} y={f.y + (drag?.dragged.includes(f.group.key) ? drag.dy : 0)} width={f.w} height={f.h} rx={12} style={drag && groupView && drag.frame === f.group.key && groupAt(drag.key) !== f.group.key ? undefined : frameBorder(lookOf(f.group))} />
                </g>
              ))}
              {frames.map((f) => {
                // The group's own handle: tap to select, double-tap to open, drag into another frame.
                const moved = drag?.dragged.includes(f.group.key) ? { x: drag.dx, y: drag.dy } : { x: 0, y: 0 };
                const tab = tabOf(f);
                return (
                  <g key={`handle-${f.group.key}`} data-node={f.group.key} className={"diagram-node frame-handle" + (selected.includes(f.group.key) ? " selected" : "") + (drag?.dragged.includes(f.group.key) ? " moving" : "")} transform={`translate(${tab.x + moved.x} ${tab.y + moved.y})`}>
                    <rect width={tab.w} height={TAB_H} rx={TAB_H / 2} />
                    <text x={10} y={TAB_H / 2 + 4}>{tabText(f.group.key)}</text>
                  </g>
                );
              })}
              {boxes.filter((b) => b.parent).map((b) => (
                <path key={`edge-${b.key}`} data-edge={b.key} className="diagram-edge" d={edge(drawnAt(byKey.get(b.parent!)!), drawnAt(b))} />
              ))}
              {/* A group view's rings (owner, 30 Nov): dotted round an item's copies, and round a group in the
                  group with the members it brings; each in its own frame. */}
              {groupDrawing?.rings.map((r, i) => {
                const at = r.boxes.map((k) => byKey.get(k)).filter((b): b is Box => !!b).map(drawnAt);
                const gap = r.why === "nested" ? 6 : 4;
                return (
                  <g key={`ring-${i}`} className={`group-line ${r.why}`}>
                    {/* A group in the group drawn here: a line from it to each member it brings; otherwise one after another. */}
                    {at.length > 1 && <path d={r.hub ? at.slice(1).map((p) => `M${at[0].x + NODE_W / 2} ${at[0].y + NODE_H / 2}L${p.x + NODE_W / 2} ${p.y + NODE_H / 2}`).join(" ") : at.map((p, j) => `${j ? "L" : "M"}${p.x + NODE_W / 2} ${p.y + NODE_H / 2}`).join(" ")} />}
                    {at.map((p, j) => <rect key={j} x={p.x - gap} y={p.y - gap} width={NODE_W + gap * 2} height={NODE_H + gap * 2} rx={10} />)}
                  </g>
                );
              })}
              {groupDrawing?.notes.map((n) => {
                const b = byKey.get(n.box);
                return b ? <text key={`note-${n.box}`} className="tree-note" x={drawnAt(b).x} y={drawnAt(b).y - 5}>{n.text}</text> : null;
              })}
              <ContainerBands bands={bands} k={1} bulge={bulge} picked={selected} />
              <LinkLines lines={lines} k={1} picked={pickedLinks} gap={14} bulge={bulge} />
              {boxes.map((b) => {
                const p = drawnAt(b);
                const classes = ["diagram-node", isRoot(b.key) ? "root" : "", flagged.has(b.key) ? "misfit" : holdsFlagged(b.key) ? "misfit-above" : "", selected.includes(b.key) ? "selected" : "", drag?.moving.includes(b.key) ? "moving" : "", drag?.over === b.key ? "target" : "", drag?.refused === b.key ? "refused" : ""];
                return (
                  <g key={b.key} data-node={b.key} transform={`translate(${p.x} ${p.y})`} className={classes.join(" ")} style={network ? lookIn(b.key) : undefined}>
                    <rect width={NODE_W} height={NODE_H} rx={8} />
                    {/* The template name it goes by under its name (owner, 8 Dec: "on thumbnails … show the 'known as'"). */}
                    {b.thing && !isRoot(b.key) && knownAs(b.thing).length > 0 ? (
                      <>
                        <text x={10} y={NODE_H / 2 - 1}>{clip(label(b), 17)}</text>
                        <text className="box-known-as" x={10} y={NODE_H - 5}>{clip(knownAs(b.thing).join(", "), 22)}</text>
                      </>
                    ) : (
                      <text x={10} y={NODE_H / 2 + 5}>{clip(label(b), 17)}</text>
                    )}
                    {/* The order tapped, in a network (owner, 9 Dec): a route goes through them in this order. */}
                    {network && selected.length > 1 && selected.includes(b.key) && (
                      <g className="tap-order" transform="translate(0 0)"><circle r={10} /><text y={4}>{selected.indexOf(b.key) + 1}</text></g>
                    )}
                    {network && collapsed.includes(b.key) && <text className="collapsed-count" x={NODE_W - 8} y={NODE_H / 2 + 5}>+{collapsedCount.get(b.key)}</text>}
                    {(looseEnds.get(b.key) ?? []).slice(0, 8).map((l, i) => (
                      <circle key={l.key} className="loose-end" cx={12 + i * 10} cy={NODE_H} r={4} style={{ fill: linkStyle(data.items, world, l).colour }} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => (e.stopPropagation(), setLooseEnd({ box: b.key, link: l.key }))}><title>{linkTitle(data.items, l)}</title></circle>
                    ))}
                    {selected.includes(b.key) && quickRemoves(b.key) && (
                      <g className="quick-remove" transform={`translate(${NODE_W} 0)`} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => (e.stopPropagation(), takeOutOfScope([b.key]))}>
                        <title>{groupView ? "Out of this group" : "Out of scope"}</title>
                        <circle r={11} />
                        <text y={4}>✕</text>
                      </g>
                    )}
                    {differs.has(b.key) && <text className="differs-mark" x={NODE_W - 16} y={NODE_H / 2 + 5}><title>{differs.get(b.key)}</title>◆</text>}
                    {b.holds > 0 && !isRoot(b.key) && (
                      // Fold or unfold what it holds; folded, how many are hidden.
                      <g data-fold={b.key} className={b.hidden ? "fold-toggle folded" : "fold-toggle"} transform={direction === "across" ? `translate(${NODE_W} ${NODE_H / 2})` : `translate(${NODE_W / 2} ${NODE_H})`}>
                        <circle r={b.hidden ? 12 : 9} />
                        <text y={4}>{b.hidden ? `+${b.hidden}` : "–"}</text>
                      </g>
                    )}
                  </g>
                );
              })}
              {/* The connectors of what's being dragged, drawn plain while it moves (paintDrag). */}
              <g ref={dragLayer} className="drag-lines" />
              <SitterMarks lines={lines} marks={marks} k={1} gap={14} bulge={bulge} />
              {eventsView && (
                <EventDots runs={runs} t={eventsT} onOpen={(key) => nav.open({ name: "event", key })} geometry={eventGeometry} nameOf={thingNamed} />
              )}
            </g>
          </svg>
        )}
      </div>
      <div className="side-column">
        {/* At the side, not above (owner, 12 Dec: "on diagram maybe sidebar the key rather than at the top -
            a lot of journeys would become an issue"); below the diagram on a phone. */}
        {eventsView && runs.length > 0 && (
          <section className="events-key-side">
            <h3 className="label">Events · {runs.length}</h3>
            <EventsKey runs={runs} t={eventsT} geometry={eventGeometry} nameOf={thingNamed} />
          </section>
        )}
        {scopeShown && tree && (
          <ScopePanel data={data} world={world} things={outsideShown} inTree={restOfTree} network={network} into={groupView ? intoChoice : undefined} selected={scopePicked} onSelect={setScopePicked} onOpen={(key) => nav.open({ name: "place", key })} onBringIn={(keys) => bringIn(keys, null, null)} onCarry={startCarry} />
        )}
        <OverlayList heading="Key" sets={outlineSets} picked={outlineHover} onRow={pickRow} onHover={setOutlineHover} onOpen={(row) => nav.open({ name: row.opens, key: row.key })} />
      </div>
      {carry?.moved && (
        <DragThumb x={carry.at.x} y={carry.at.y} touch={!!carry.touch} name={carry.keys.length === 1 ? nameOfKey(carry.keys[0]) : `${carry.keys.length} items`}
          icon={carry.keys.length === 1 && thingOfKey(carry.keys[0]) ? <KindLead icon={iconOf(data.items, thingOfKey(carry.keys[0])!)} look={iconLookOf(data.items, thingOfKey(carry.keys[0])!)} /> : undefined} />
      )}
      </div>
      </>}
      {looseEnd && (() => {
        const l = linkOf(data.items, looseEnd.link);
        if (!l) return null;
        const there = l.from === itemOf(looseEnd.box) ? l.to : l.from;
        return (
          <Popup onClose={() => setLooseEnd(null)} onClickCapture={(e) => (e.target as Element).closest("button") && window.setTimeout(() => setLooseEnd(null))}>
            <h2>{linkTitle(data.items, l)}</h2>
            <p className="sub">{nameOfKey(there)} isn't in this view, so the connector isn't drawn.</p>
            <div className="selection-buttons">
              <button className="primary" onClick={() => nav.open({ name: "link", key: l.key })}>Open the connector</button>
              <button onClick={() => nav.open({ name: "place", key: there })}>Open {nameOfKey(there)}</button>
            </div>
          </Popup>
        );
      })()}
      {boxMenu && selected.includes(boxMenu) && (
        <Popup onClose={() => setBoxMenu(null)} className="box-menu" onClickCapture={(e) => (e.target as Element).closest("button") && window.setTimeout(() => setBoxMenu(null))}>
          <h2>{nameOfKey(boxMenu)}</h2>
          <div className="selection-buttons">
            <button className="primary" onClick={() => nav.open({ name: "place", key: itemOf(boxMenu) })}>Open card</button>
          </div>
          {selectionButtons()}
        </Popup>
      )}
      {renaming && <RenamePopup data={data} thingKey={renaming} apply={(items) => undo.apply(items)} onClose={() => setRenaming(null)} />}
      {outAsk && (
        <Popup onClose={() => setOutAsk(null)}>
          <h2>Take {outAsk.length === 1 ? nameOfKey(itemOf(outAsk[0])) : `${outAsk.length} items`} out of scope</h2>
          <p className="sub">{underIn(outAsk)} more {underIn(outAsk) === 1 ? "item sits" : "items sit"} under {outAsk.length === 1 ? "it" : "them"} here.</p>
          <div className="buttons">
            <button className="primary" onClick={() => (setOutAsk(null), takeOutOfScope(outAsk, true))}>With everything under {outAsk.length === 1 ? "it" : "them"}</button>
            <button onClick={() => (setOutAsk(null), takeOutOfScope(outAsk, false))}>Just {outAsk.length === 1 ? "it" : "these"}: what {outAsk.length === 1 ? "it holds" : "they hold"} moves up</button>
            <button onClick={() => setOutAsk(null)}>Cancel</button>
          </div>
        </Popup>
      )}
      {branchDrop && (
        <Popup onClose={() => setBranchDrop(null)}>
          <h2>Into {treeName(treeOfBox(branchDrop.over))}{isRoot(branchDrop.over) ? "" : `, inside ${nameOfKey(itemOf(branchDrop.over))}`}</h2>
          <p className="sub">{branchCount} more {branchCount === 1 ? "item sits" : "items sit"} under it in its own tree.</p>
          <div className="buttons">
            <button className="primary" onClick={() => dropIntoTree(true)}>With its branch</button>
            <button onClick={() => dropIntoTree(false)}>Just {branchDrop.dragged.length === 1 ? nameOfKey(itemOf(branchDrop.dragged[0])) : `these ${branchDrop.dragged.length}`}</button>
            <button onClick={() => setBranchDrop(null)}>Cancel</button>
          </div>
        </Popup>
      )}
      {copyHow && (
        <Popup onClose={() => setCopyHow(null)}>
          <h2>{copyHow.name}: from {nameOfKey(copyHow.top)} down</h2>
          <ul className="copy-how">
            <li><button className="primary" onClick={() => finishCopy("derive")}>Derive it</button> <span className="sub">It follows this tree; changes made in it stay in it.</span></li>
            <li><button onClick={() => finishCopy("same")}>Copy, the same items</button> <span className="sub">Its own shape from now on; the items are shared with this tree.</span></li>
            <li><button onClick={() => finishCopy("duplicate")}>Copy, new items</button> <span className="sub">{descendantsOf(data.items, world, copyHow.top, copyHow.tree).length + 1} new items, duplicates of these, with their values; changing one leaves the original.</span></li>
          </ul>
        </Popup>
      )}
      {copied && (
        <Popup onClose={() => setCopied(null)}>
          <h2>{copied.name} made</h2>
          <p className="sub">Show it on the Diagram?</p>
          <div className="buttons">
            <button className="primary" onClick={() => showCopied(false)}>Switch to it</button>
            <button onClick={() => showCopied(true)}>Show it alongside</button>
            <button onClick={() => (setCopied(null), nav.open({ name: "link-kind", key: copied.key }))}>Open its card</button>
            <button onClick={() => setCopied(null)}>Stay as it is</button>
          </div>
        </Popup>
      )}
      {misfitsShown && (
        <Popup onClose={() => setMisfitsShown(false)}>
          <h2>Flagged</h2>
          <label className="choice"><input type="checkbox" checked={flagsUp} onChange={() => setFlagsUp(!flagsUp)} /> Mark what holds them, up the tree</label>
          <MisfitList data={data} nav={nav} misfits={misfits} save={(items) => undo.apply(items)} onShow={showFlag} onZoom={zoomToFlag} />
        </Popup>
      )}
      {deleting && (
        <Popup onClose={() => setDeleting(null)}>
          <h2>Delete {deleting.keys.length + deleting.links.length === 1 ? nameOfKey(deleting.keys[0] ?? "") || "this connector" : `${deleting.keys.length + deleting.links.length} things`}?</h2>
          <p className="sub">Shift+Delete deletes straight away. Undo brings it back.</p>
          <div className="buttons">
            {deleting.keys.length > 0 && !looseView && <button onClick={() => (outOfView(deleting.keys), setDeleting(null))}>{deleting.keys.every((k) => sitterKeys.has(k) && !byKey.has(k)) ? "Hide from view" : "Out of scope"}</button>}
            <button className="danger" onClick={() => deleteCompletely(deleting.keys, deleting.links)}>Delete completely</button>
            <button onClick={() => setDeleting(null)}>Cancel</button>
          </div>
        </Popup>
      )}
      {joining && (
        <JoinPopup
          data={data}
          nav={nav}
          world={world}
          ends={joining}
          apply={async (items) => {
            await undo.apply(items);
            setSelected([]);
          }}
          onClose={() => setJoining(null)}
        />
      )}
      {bringing && (
        <BringsPopup
          data={data}
          world={world}
          keys={bringing.keys}
          group={bringing.group}
          kinds={bringing.kinds}
          onAdd={(scopes, kind) => (setBringing(null), addAll(bringing.keys, bringing.group, scopes, kind))}
          onClose={() => setBringing(null)}
        />
      )}
      {splitting && (
        <SplitPopup data={data} world={world} {...splitting} apply={(items) => undo.apply(items)} onClose={() => setSplitting(null)} />
      )}
      {linkContainer && pickedLinks.length > 0 && (
        <LinkContainerPopup data={data} nav={nav} world={world} linkKeys={pickedLinks} startKind={containerKind} apply={async (items) => (await undo.apply(items), setPickedLinks([]))} onClose={() => (setLinkContainer(false), setContainerKind(undefined))} />
      )}
      {quick && <QuickAddPopup data={data} world={world} apply={(items) => undo.apply(items)} onClose={() => setQuick(false)} />}
      {grouping && (
        <GroupPopup
          data={data}
          nav={nav}
          world={world}
          selected={selected.map(itemOf)}
          tree={dview.type === "tree" ? tree : undefined}
          apply={async (items) => {
            await undo.apply(items);
            setSelected([]);
          }}
          onClose={() => setGrouping(false)}
        />
      )}
    </>
  );
  if (!localTo) return body;
  return (
    <div className="local-diagram">
      <RouteSidebar data={data} world={world} places={selected.map(itemOf)} set={(places) => setSelected(places)}
        use={() => useAsRoute(routeFromPlaces(data.items, world, selected.map(itemOf), shownKinds))} />
      <div className="local-diagram-main">{body}</div>
    </div>
  );
}
