// The NET scene, as pure data. The architecture's graph is the master copy (docs/adr/0001);
// this module turns it into a scene plan, and a thin Foundry layer (net-scene-service.js)
// applies the plan. No Foundry globals here.
//
// Art (ticket 08): planScene's second argument holds the art folders' file lists, the chosen
// background and a random source. A node whose type has art (an image whose file name starts
// with the type) gets an `image`, making it a tile instead of a drawing. Picks live on the graph:
// a node's `artChoice` (set in the editor) wins over its `artPick` (made at random by an earlier
// build); the plan's `picks` lists the new random picks for the caller to store on the nodes.
//
// Where later work plugs in:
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
 * @property {Record<string, string>} picks New random picks, by node id, to store as each node's `artPick`.
 *
 * @typedef {object} SceneArt What planScene needs to dress the scene. Paths as Foundry's file browser lists them.
 * @property {string[]} [tiles] The tile art folder's files.
 * @property {string[]} [backgrounds] The scene backgrounds folder's files.
 * @property {string|null} [background] The chosen background, or null for None.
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

// A file's name, from a path as Foundry's file browser lists it (URL-encoded).
const fileName = path => {
  const name = String(path).split("/").pop();
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
};
const IMAGE = /\.(?:apng|avif|bmp|gif|jpe?g|png|svg|tiff?|webp)$/i;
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
export function planScene(architecture, { tiles = [], backgrounds = [], background = null, random = Math.random } = {}) {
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
    background: { image: backgrounds.includes(background) ? background : null, color: BACKGROUND },
    picks: Object.fromEntries([...art].filter(([, a]) => a.pick).map(([id, a]) => [id, a.pick]))
  };
}
