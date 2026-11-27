// The NET scene, as pure data. The architecture's graph is the master copy (docs/adr/0001);
// this module turns it into a scene plan, and a thin Foundry layer (net-scene-service.js)
// applies the plan. No Foundry globals here.
//
// Where later work plugs in:
// - Art: planScene takes a second `options` argument (art folder file lists, the chosen
//   background, a random source). A node entry's `image` becomes a path, making it a tile
//   instead of a drawing, and `background.image` becomes the chosen backdrop.
// - The run view: a second export takes the session view and the plan's node entries
//   (matched by `nodeId`, which the Foundry layer also stores on each tile or drawing) and
//   says what's hidden, where the runner token goes and whether a drop is allowed.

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
 * @property {{image: string|null, color: string}} background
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

/**
 * Plan a NET scene for an architecture: node positions follow the graph, scaled up.
 * @returns {ScenePlan}
 */
export function planScene(architecture) {
  const centres = new Map(architecture.nodes.map(n => [n.id, graphCentre(n)]));
  const xs = [...centres.values()].map(c => c.x),
    ys = [...centres.values()].map(c => c.y);
  const left = Math.min(...xs) - TILE / 2 - MARGIN,
    top = Math.min(...ys) - TILE / 2 - MARGIN;
  const point = id => {
    const c = centres.get(id);
    return c && { x: c.x - left, y: c.y - top };
  };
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
        image: null,
        label: { type: n.type, name: n.name, icon: n.icon },
        color: /^#[0-9a-f]{6}$/i.test(n.color) ? n.color : ACCENT
      };
    }),
    lines: architecture.edges.map(edge => ({ edgeId: edge.id, from: point(edge.from), to: point(edge.to) })).filter(l => l.from && l.to),
    background: { image: null, color: BACKGROUND }
  };
}

/**
 * The run view: what a NET scene shows during a run.
 * @param {object} view A session view, as the session service sends it (the GM's has every runner).
 * @param {PlannedNode[]} nodes The plan's node entries, or the scene's tiles and drawings in that shape.
 */
export function runView(view, nodes) {
  const a = view.architecture;
  const records = view.runners ? Object.values(view.runners) : [view];
  const active = records.filter(r => r.status === "active");
  // Found by any runner, plus always-visible nodes while someone is jacked in (as the window shows them).
  const found = new Set(records.flatMap(r => r.discoveredNodeIds ?? []));
  if (active.length) for (const n of a.nodes) if (n.alwaysVisible || n.remote) found.add(n.id);
  const shown = id => found.has(id);
  const entries = new Map(nodes.map(n => [n.nodeId, n]));
  // A player's view lists the other runners only as playerRunners, placed where that player can see them.
  const standing = view.runners ? active.map(r => ({ runnerId: r.runner.userId, nodeId: r.currentNodeId }))
    : view.playerRunners ? view.playerRunners.filter(r => r.status === "active" && r.nodeId).map(r => ({ runnerId: r.userId, nodeId: r.nodeId }))
    : active.map(r => ({ runnerId: r.runner.userId, nodeId: r.currentNodeId }));
  const tokens = standing.filter(t => entries.has(t.nodeId)).map((t, _, all) => {
    const tile = entries.get(t.nodeId);
    const here = all.filter(o => o.nodeId === t.nodeId), i = here.indexOf(t);
    // One runner stands in the middle; several stand round it, so every token stays on the tile.
    const radius = here.length > 1 ? Math.min(tile.width, tile.height) / 4 : 0, angle = Math.PI + i * 2 * Math.PI / here.length;
    return { ...t, x: Math.round(tile.x + tile.width / 2 + radius * Math.cos(angle)), y: Math.round(tile.y + tile.height / 2 + radius * Math.sin(angle)) };
  });
  const nodeAt = point => nodes.filter(n => shown(n.nodeId) && point.x >= n.x && point.x <= n.x + n.width && point.y >= n.y && point.y <= n.y + n.height).at(-1)?.nodeId ?? null;
  // Whose token this view may move: the GM any jacked-in runner, a player only their own.
  const mover = runnerId => view.runners ? (view.role === "gm" && view.runners[runnerId]?.status === "active" ? view.runners[runnerId] : null)
    : view.role === "runner" && view.runner.userId === runnerId && view.status === "active" ? view : null;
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
      : view.role === "observer" && (view.playerRunners ?? [view]).some(r => r.status === "active"),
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
