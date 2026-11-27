import { ID, requireGM, assert, setting } from "../constants.js";
import { planScene } from "./net-scene.js";

// The thin Foundry layer for NET scenes: it applies a scene plan (net-scene.js) to a real scene.
// The graph is the master copy (docs/adr/0001), so a rebuild replaces everything this layer made
// and keeps what the GM set on the scene itself.

/** Not "NET" or "Net": NET Architecture lists the scenes in a folder by that name as its own. */
export const SCENE_FOLDER = "NET Architect";
const LINE_COLOR = "#55657b";
const TEXT_COLOR = "#edf0f5";

const madeHere = doc => {
  const flags = doc.flags?.[ID];
  return !!(flags?.nodeId || flags?.edgeId);
};

function nodeDrawing(node) {
  return {
    x: node.x,
    y: node.y,
    sort: 1,
    shape: { type: "r", width: node.width, height: node.height },
    fillType: 1,
    fillColor: node.color,
    fillAlpha: 0.25,
    strokeColor: node.color,
    strokeWidth: 6,
    strokeAlpha: 1,
    text: `${String(node.label.type).toUpperCase()}\n${node.label.icon} ${node.label.name}`,
    textColor: TEXT_COLOR,
    fontSize: 28,
    locked: true,
    flags: { [ID]: { nodeId: node.nodeId } }
  };
}

function nodeTile(node) {
  return {
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height,
    sort: 1,
    texture: { src: node.image },
    locked: true,
    flags: { [ID]: { nodeId: node.nodeId } }
  };
}

/** The settings holding the GM's art folders. The module ships no art. */
export const ART_FOLDERS = { tiles: "tileArtFolder", backgrounds: "backgroundFolder" };

// v13 moves FilePicker under foundry.applications.apps; v12 has only the global.
const filePicker = () => foundry.applications?.apps?.FilePicker?.implementation ?? FilePicker;

/** The image files in one of the art folders, or none when the setting is empty or the folder can't be read. */
async function listImages(key) {
  const folder = String(setting(key) ?? "").trim();
  if (!folder) return [];
  try {
    const extensions = Object.keys(CONST.IMAGE_FILE_EXTENSIONS).map(x => `.${x}`);
    const { files } = await filePicker().browse("data", folder, { extensions });
    return files ?? [];
  } catch (error) {
    ui.notifications.warn(`NET Architect: can't read the art folder "${folder}" (${error.message ?? error}). Check the module settings.`);
    return [];
  }
}

function lineDrawing(line) {
  const x = Math.min(line.from.x, line.to.x),
    y = Math.min(line.from.y, line.to.y);
  return {
    x,
    y,
    sort: 0,
    shape: {
      type: "p",
      width: Math.max(1, Math.abs(line.to.x - line.from.x)),
      height: Math.max(1, Math.abs(line.to.y - line.from.y)),
      points: [line.from.x - x, line.from.y - y, line.to.x - x, line.to.y - y]
    },
    fillType: 0,
    strokeColor: LINE_COLOR,
    strokeWidth: 8,
    strokeAlpha: 1,
    locked: true,
    flags: { [ID]: { edgeId: line.edgeId } }
  };
}

/** The scene fields a plan sets. Everything else on the scene is the GM's: grid, lighting, ownership. */
const planned = plan => ({
  width: plan.width,
  height: plan.height,
  backgroundColor: plan.background.color,
  "background.src": plan.background.image
});

export class NetSceneService {
  /**
   * The GM's art: the tile art folder's and scene backgrounds folder's images, as planScene takes them.
   * @returns {Promise<{tiles: string[], backgrounds: string[]}>}
   */
  async artFiles() {
    const [tiles, backgrounds] = await Promise.all([listImages(ART_FOLDERS.tiles), listImages(ART_FOLDERS.backgrounds)]);
    return { tiles, backgrounds };
  }
  /** The NET scene linked to an architecture, if one was built. */
  find(architectureId) {
    return game.scenes.find(s => s.getFlag(ID, "architectureId") === architectureId) ?? null;
  }
  async folder() {
    return game.folders.find(f => f.type === "Scene" && f.name === SCENE_FOLDER && !f.folder) ?? (await Folder.create({
      name: SCENE_FOLDER,
      type: "Scene",
      folder: null
    }));
  }
  /**
   * Build the architecture's NET scene, or rebuild it if it already exists, dressed with the GM's art.
   * The caller stores the returned `picks` on the architecture's nodes (as `artPick`), so rebuilds keep them.
   * @param {object} architecture
   * @param {{background?: string|null}} [options] The chosen background, from the backgrounds folder, or null for None.
   * @returns {Promise<{scene: Scene, rebuilt: boolean, picks: Record<string, string>}>}
   */
  async build(architecture, { background = null } = {}) {
    requireGM();
    const plan = planScene(architecture, { ...(await this.artFiles()), background });
    let scene = this.find(architecture.id);
    const rebuilt = !!scene;
    if (scene) {
      await scene.update(planned(plan));
      for (const type of ["Drawing", "Tile"]) {
        const ids = scene.getEmbeddedCollection(type).filter(madeHere).map(d => d.id);
        if (ids.length) await scene.deleteEmbeddedDocuments(type, ids);
      }
    } else {
      scene = await Scene.create(foundry.utils.expandObject({
        name: architecture.name,
        folder: (await this.folder()).id,
        navigation: false,
        tokenVision: false,
        ...planned(plan),
        flags: { [ID]: { architectureId: architecture.id } }
      }));
      assert(scene, "Foundry did not create the NET scene.");
    }
    // Lines first, so they sit under the nodes.
    await scene.createEmbeddedDocuments("Drawing", [...plan.lines.map(lineDrawing), ...plan.nodes.filter(n => !n.image).map(nodeDrawing)]);
    const tiles = plan.nodes.filter(n => n.image).map(nodeTile);
    if (tiles.length) await scene.createEmbeddedDocuments("Tile", tiles);
    return { scene, rebuilt, picks: plan.picks };
  }
}
