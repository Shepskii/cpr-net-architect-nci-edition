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
