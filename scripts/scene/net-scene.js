// The NET scene, as pure data. The architecture's graph is the master copy (docs/adr/0001);
// this module turns it into a scene plan, and a thin Foundry layer (net-scene-service.js)
// applies the plan. No Foundry globals here, except CONST's image extensions when it exists.
//
// Art: planScene's second argument holds the art folders' file lists, the chosen background
// and a random source. A node whose type has art (an image whose file name starts with the
// type) gets an `image`, making it a tile instead of a drawing. Picks live on the graph:
// a node's `artChoice` (set in the editor) wins over its `artPick` (made at random by an earlier
// build); the plan's `picks` lists the new random picks for the caller to store on the nodes.
// backgroundWindow and chosenBackground turn the build window's background choice into planScene's.
//
// The run view: runView takes a session view and the plan's node entries (matched by `nodeId`,
// which the Foundry layer also stores on each tile or drawing) and says what's hidden, where
// each runner's token stands, whether this user belongs on the scene and whether a drop is allowed.

/**
 * @typedef {object} PlannedNode One node of the architecture, as a tile (with `image`) or a drawing.
 * @property {string} nodeId
 * @property {number} x Top left, in scene pixels.
 * @property {number} y
 * @property {number} width
 * @property {number} height
 * @property {string|null} image The tile's image path, or null to draw the label.
 * @property {{type: string, name: string, icon: string}} label
 * @property {string} color The node's colour, as #rrggbb.
 *
 * @typedef {object} PlannedLine One edge, from the centre of one node to the centre of the other.
 * @property {string} edgeId
 * @property {{x: number, y: number}} from
 * @property {{x: number, y: number}} to
 *
 * @typedef {object} ScenePlan
 * @property {number} width Scene size in pixels, fitting every node with a margin.
 * @property {number} height
 * @property {PlannedNode[]} nodes In the architecture's node order.
 * @property {PlannedLine[]} lines In the architecture's edge order.
 * @property {{image: string|null|undefined, color: string}} background The image is undefined to leave the scene's own alone.
 * @property {Record<string, string>} picks New random picks, by node id, to store as each node's `artPick`.
 *
 * @typedef {object} SceneArt What planScene needs to dress the scene. Paths as Foundry's file browser lists them.
 * @property {string[]} [tiles] The tile art folder's files.
 * @property {string[]} [backgrounds] The scene backgrounds folder's files.
 * @property {string|null} [background] The background chosen from the folder, or null for None. Left out, or
 *   naming a file no longer in the folder, the scene keeps whatever background it has, such as one the GM set by hand.
 * @property {() => number} [random] A random source in [0, 1), for picking among several images.
 */

// A node's box in the graph editor (see .neta-node): its centre is where the node sits.
const GRAPH_NODE = { width: 200, height: 112 };
// Scene pixels per graph pixel, so square tiles have room between graph neighbours.
const SCALE = 1.5;
const TILE = 200;
// Empty space between the outermost tiles and the scene's edge.
const MARGIN = 200;
// Scene sizes round up to whole squares of Foundry's default grid.
const GRID = 100;
// The NET accent (--neta-accent), for nodes with no colour of their own.
const ACCENT = "#ff3653";
const BACKGROUND = "#05070b";

const graphCentre = n => ({ x: Math.round((Number(n.x) + GRAPH_NODE.width / 2) * SCALE), y: Math.round((Number(n.y) + GRAPH_NODE.height / 2) * SCALE) });
const roundUp = value => Math.ceil(value / GRID) * GRID;

/** A file's name, for lists and matching: the last part of a path as Foundry's file browser lists it, decoded. */
export const fileName = path => {
  const name = String(path).split("/").pop();
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
};
// Foundry's own image extensions; node tests have no CONST, so they get the same list as v12 has it.
const IMAGE_EXTENSIONS = Object.keys(globalThis.CONST?.IMAGE_FILE_EXTENSIONS ?? {
  apng: 1, avif: 1, bmp: 1, gif: 1, jpeg: 1, jpg: 1, png: 1, svg: 1, tif: 1, tiff: 1, webp: 1
});
const IMAGE = new RegExp(`\\.(?:${IMAGE_EXTENSIONS.join("|")})$`, "i");
// The art for a node type: images whose file name starts with the type.
const matching = (files, type) => files.filter(f => IMAGE.test(fileName(f)) && fileName(f).toLowerCase().startsWith(String(type).toLowerCase()));

// A node's image, and the pick to store on it when a new one was made. The GM's choice in the
// editor wins; then the node's stored pick; then a new random pick among the type's art.
function nodeArt(node, tiles, random) {
  if (node.artChoice && tiles.includes(node.artChoice)) return { image: node.artChoice };
  const matches = matching(tiles, node.type);
  if (!matches.length) return { image: null };
  if (matches.includes(node.artPick)) return { image: node.artPick };
  const pick = matches[matches.length > 1 ? Math.floor(random() * matches.length) : 0];
  return { image: pick, pick };
}

/**
 * Plan a NET scene for an architecture: node positions follow the graph, scaled up.
 * @param {object} architecture
 * @param {SceneArt} [art] Without art, every node is a labelled drawing on a plain dark background.
 * @returns {ScenePlan}
 */
export function planScene(architecture, { tiles = [], backgrounds = [], background, random = Math.random } = {}) {
  const centres = new Map(architecture.nodes.map(n => [n.id, graphCentre(n)]));
  const xs = [...centres.values()].map(c => c.x),
    ys = [...centres.values()].map(c => c.y);
  const left = Math.min(...xs) - TILE / 2 - MARGIN,
    top = Math.min(...ys) - TILE / 2 - MARGIN;
  const point = id => {
    const c = centres.get(id);
    return c && { x: c.x - left, y: c.y - top };
  };
  const art = new Map(architecture.nodes.map(n => [n.id, nodeArt(n, tiles, random)]));
  return {
    width: roundUp(Math.max(...xs) - left + TILE / 2 + MARGIN),
    height: roundUp(Math.max(...ys) - top + TILE / 2 + MARGIN),
    nodes: architecture.nodes.map(n => {
      const c = point(n.id);
      return {
        nodeId: n.id,
        x: c.x - TILE / 2,
        y: c.y - TILE / 2,
        width: TILE,
        height: TILE,
        // A node with an image becomes a tile; without one it's a drawing of its label.
        image: art.get(n.id).image,
        label: { type: n.type, name: n.name, icon: n.icon },
        color: /^#[0-9a-f]{6}$/i.test(n.color) ? n.color : ACCENT
      };
    }),
    lines: architecture.edges.map(edge => {
      const from = point(edge.from), to = point(edge.to);
      if (!from || !to) return null;
      // Foundry draws drawings over tiles, so a line ends at a tile's edge rather than crossing its art.
      const end = (id, at, other) => {
        const reach = Math.max(Math.abs(other.x - at.x), Math.abs(other.y - at.y));
        if (!art.get(id).image || !reach) return at;
        const t = TILE / 2 / reach;
        return { x: Math.round(at.x + (other.x - at.x) * t), y: Math.round(at.y + (other.y - at.y) * t) };
      };
      return { edgeId: edge.id, from: end(edge.from, from, to), to: end(edge.to, to, from) };
    }).filter(Boolean),
    background: { image: background === null ? null : backgrounds.includes(background) ? background : undefined, color: BACKGROUND },
    picks: Object.fromEntries([...art].filter(([, a]) => a.pick).map(([id, a]) => [id, a.pick]))
  };
}

/** The build window's choice to leave the scene's background as it is. No art path looks like it. */
export const KEEP_BACKGROUND = "*keep*";

/**
 * The build window's background list, and which entry starts selected. A rebuild can also keep the scene's
 * background, which it does by default unless the stored choice is still in the folder, so a background the
 * GM set by hand survives a rebuild unless they choose another, or None, on purpose.
 * @param {{backgrounds: string[], stored: string, rebuild: boolean}} input
 * @returns {{choices: [string, string][], selected: string}}
 */
export function backgroundWindow({ backgrounds, stored, rebuild }) {
  const choices = [["", "None (plain dark)"], ...backgrounds.map(path => [path, fileName(path)])];
  if (rebuild) choices.unshift([KEEP_BACKGROUND, "Keep the scene's current background"]);
  const selected = backgrounds.includes(stored) ? stored : rebuild ? KEEP_BACKGROUND : "";
  return { choices, selected };
}

/** What the build window's choice asks planScene for: undefined to keep, null for None, else the path. */
export const chosenBackground = value => value === KEEP_BACKGROUND ? undefined : value || null;

/**
 * The run view: what a NET scene shows during a run.
 * @param {object} view A session view, as the session service sends it (the GM's has every runner).
 * @param {PlannedNode[]} nodes The plan's node entries, or the scene's tiles and drawings in that shape.
 */
export function runView(view, nodes) {
  const a = view.architecture;
  // The view in one shape. `records`: the runners this view holds in full, by user id (every runner in the GM's
  // view, the player's own record in theirs). `standing`: each runner whose place this view may show (a player's
  // view lists the other runners only as playerRunners, placed where that player can see them).
  const gm = !!view.runners;
  const records = view.runners ?? { [view.runner?.userId]: view };
  const standing = !gm && view.playerRunners
    ? view.playerRunners.map(r => ({ runnerId: r.userId, status: r.status, nodeId: r.nodeId }))
    : Object.values(records).map(r => ({ runnerId: r.runner.userId, status: r.status, nodeId: r.currentNodeId }));
  // Found by any runner, plus always-visible nodes while someone is jacked in (as the window shows them).
  const found = new Set(Object.values(records).flatMap(r => r.discoveredNodeIds ?? []));
  if (Object.values(records).some(r => r.status === "active")) for (const n of a.nodes) if (n.alwaysVisible || n.remote) found.add(n.id);
  const shown = id => found.has(id);
  const entries = new Map(nodes.map(n => [n.nodeId, n]));
  const tokens = standing.filter(t => t.status === "active" && entries.has(t.nodeId)).map(({ runnerId, nodeId }) => ({ runnerId, nodeId })).map((t, _, all) => {
    const tile = entries.get(t.nodeId);
    const here = all.filter(o => o.nodeId === t.nodeId), i = here.indexOf(t);
    // One runner stands in the middle; several stand round it, so every token stays on the tile.
    const radius = here.length > 1 ? Math.min(tile.width, tile.height) / 4 : 0, angle = Math.PI + i * 2 * Math.PI / here.length;
    return { ...t, x: Math.round(tile.x + tile.width / 2 + radius * Math.cos(angle)), y: Math.round(tile.y + tile.height / 2 + radius * Math.sin(angle)) };
  });
  const nodeAt = point => nodes.filter(n => shown(n.nodeId) && point.x >= n.x && point.x <= n.x + n.width && point.y >= n.y && point.y <= n.y + n.height).at(-1)?.nodeId ?? null;
  // Whose token this view may move: the GM any jacked-in runner, a player only their own.
  const mover = runnerId => view.role === (gm ? "gm" : "runner") && records[runnerId]?.status === "active" ? records[runnerId] : null;
  // MOVE HERE's rule. A player's view leaves out autoResolve and requireApproval, so there the authority decides.
  const open = node => {
    const c = node.challenge ?? {};
    if (view.bypassNodeIds?.includes(node.id) || view.clearedNodeIds?.includes(node.id)) return true;
    if (!("autoResolve" in c && "requireApproval" in c)) return true;
    return !c.requireApproval && (!c.enabled || c.autoResolve);
  };
  const refuse = (reason, message) => ({ allowed: false, reason, message });
  return {
    hidden: nodes.map(n => n.nodeId).filter(id => !shown(id)),
    hiddenEdges: a.edges.filter(e => !shown(e.from) || !shown(e.to)).map(e => e.id),
    tokens,
    /** Whether this view's user belongs on the scene: a jacked-in runner, or an observer while anyone is jacked in. */
    onScene: view.role === "runner" ? view.status === "active"
      : view.role === "observer" && standing.some(r => r.status === "active"),
    /** The shown node under a scene point, or null. */
    nodeAt,
    /**
     * Whether dropping a runner's token at a scene point is a move to send. The move request still
     * runs MOVE HERE's checks on the authority; a refusal here just saves the round trip.
     * @returns {{allowed: true, nodeId: string} | {allowed: false, reason: "runner"|"tile"|"here"|"connected"|"locked", message: string}}
     */
    drop(runnerId, point) {
      const runner = mover(runnerId);
      if (!runner) return refuse("runner", "Drag only your own Netrunner, once jacked in.");
      const nodeId = nodeAt(point), node = a.nodes.find(n => n.id === nodeId);
      if (!node) return refuse("tile", "Drop your Netrunner on a node you've found.");
      if (nodeId === runner.currentNodeId) return refuse("here", "Your Netrunner is already there.");
      const connected = a.edges.some(e => e.from === runner.currentNodeId && e.to === nodeId || e.to === runner.currentNodeId && e.from === nodeId);
      if (!connected) return refuse("connected", "That node isn't connected to your Netrunner's node.");
      if (!open(node)) return refuse("locked", "Resolve the challenge or ask the GM to allow bypass before moving through it.");
      return { allowed: true, nodeId };
    }
  };
}
