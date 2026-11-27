import { ID, FLAGS, requireGM, assert, setting, log, optionalDocument, gridSize } from "../constants.js";
import { planScene, runView } from "./net-scene.js";

// The thin Foundry layer for NET scenes: it applies a scene plan (net-scene.js) to a real scene.
// The graph is the master copy (docs/adr/0001), so a rebuild replaces everything this layer made
// and keeps what the GM set on the scene itself.

/** Not "NET" or "Net": NET Architecture lists the scenes in a folder by that name as its own. */
export const SCENE_FOLDER = "NET Architect";
const LINE_COLOR = "#55657b";
const TEXT_COLOR = "#edf0f5";

const madeHere = doc => {
  const flags = doc.flags?.[ID];
  return !!(flags?.[FLAGS.nodeId] || flags?.[FLAGS.edgeId]);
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
    flags: { [ID]: { [FLAGS.nodeId]: node.nodeId } }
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
    flags: { [ID]: { [FLAGS.nodeId]: node.nodeId } }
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
    flags: { [ID]: { [FLAGS.edgeId]: line.edgeId } }
  };
}

/**
 * The scene fields a plan sets. Everything else on the scene is the GM's: grid, lighting, ownership, and the
 * background image too unless the plan names one or None (see planScene's `background`).
 */
const planned = plan => ({
  width: plan.width,
  height: plan.height,
  backgroundColor: plan.background.color,
  ...(plan.background.image === undefined ? {} : { "background.src": plan.background.image })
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
    return game.scenes.find(s => s.getFlag(ID, FLAGS.architectureId) === architectureId) ?? null;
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
   * @param {{background?: string|null}} [options] The background chosen from the backgrounds folder, or null for None.
   *   Left out, the scene keeps the background it has.
   * @returns {Promise<{scene: Scene, rebuilt: boolean, picks: Record<string, string>}>}
   */
  async build(architecture, { background } = {}) {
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
        flags: { [ID]: { [FLAGS.architectureId]: architecture.id } }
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

// ---- The run on the NET scene ----
// Every client hands each session view it receives to follow(). The authority GM keeps the scene in
// step with the run: hidden nodes and lines, one token per jacked-in runner, and a sessionId flag
// on the scene so players' clients (whose views carry no architecture id) can find it. Each client
// then takes its own user to the scene and back: nobody else's view changes, nor the active scene.

/** The node entries as the scene holds them: each tile or drawing the build made for a node. */
function sceneNodes(scene) {
  const nodes = [];
  for (const tile of scene.tiles ?? []) {
    const nodeId = tile.flags?.[ID]?.[FLAGS.nodeId];
    if (nodeId) nodes.push({ nodeId, x: tile.x, y: tile.y, width: tile.width, height: tile.height });
  }
  for (const drawing of scene.drawings ?? []) {
    const nodeId = drawing.flags?.[ID]?.[FLAGS.nodeId];
    if (nodeId) nodes.push({ nodeId, x: drawing.x, y: drawing.y, width: drawing.shape.width, height: drawing.shape.height });
  }
  return nodes;
}
const runnerTokens = scene => [...(scene.tokens ?? [])].filter(t => t.flags?.[ID]?.[FLAGS.runnerId]);
/** Update options for the token moves the scene makes itself, so they aren't taken for a drag. */
const FOLLOW = { [ID]: { follow: true } };

export class NetSceneRun {
  constructor(runtime) {
    this.runtime = runtime;
    this.queue = Promise.resolve();
    this.latest = undefined;
    /** Authority only: the id of the scene the run is on, or null. */
    this.sceneId = null;
    /** This client's trip to the scene: where its user came from, and whether they're there now. */
    this.trip = null;
  }
  /** The scene the run in this view is on, or null if its architecture has no NET scene. */
  scene(view) {
    if (!view) return null;
    return game.scenes?.find(s => s.getFlag(ID, FLAGS.sessionId) === view.id)
      ?? (view.architectureId ? this.runtime.scenes.find(view.architectureId) : null);
  }
  /** Each session view this client receives, or null when the run ends or stops being shared with it. */
  follow(view) {
    this.latest = view;
    this.queue = this.queue.then(async () => {
      if (this.latest !== view) return;
      if (game.user.isGM && this.runtime.sessions.isAuthority()) await (view ? this.apply(view) : this.clear());
      await this.place(view);
    }).catch(log.error);
    return this.queue;
  }
  /** Authority only: the scene shows what's been found, and each jacked-in runner's token stands on their node. */
  async apply(view) {
    if (view.role !== "gm") return;
    const scene = this.scene(view);
    if (this.sceneId && this.sceneId !== scene?.id) await this.clear();
    if (!scene) return;
    this.sceneId = scene.id;
    if (scene.getFlag(ID, FLAGS.sessionId) !== view.id) await scene.setFlag(ID, FLAGS.sessionId, view.id);
    const run = await this.hide(scene, view);
    const existing = runnerTokens(scene), size = gridSize(scene);
    const stale = existing.filter(t => !run.tokens.some(r => r.runnerId === t.flags[ID][FLAGS.runnerId])).map(t => t.id);
    if (stale.length) await scene.deleteEmbeddedDocuments("Token", stale);
    for (const place of run.tokens) {
      const token = existing.find(t => t.flags[ID][FLAGS.runnerId] === place.runnerId);
      if (token) {
        const x = Math.round(place.x - token.width * size / 2), y = Math.round(place.y - token.height * size / 2);
        if (token.x !== x || token.y !== y) await token.update({ x, y }, FOLLOW);
        continue;
      }
      const actor = await optionalDocument(view.runners?.[place.runnerId]?.runner.actorUuid);
      if (!actor) continue;
      const data = (await actor.getTokenDocument()).toObject();
      delete data._id;
      Object.assign(data, { x: Math.round(place.x - data.width * size / 2), y: Math.round(place.y - data.height * size / 2), hidden: false });
      foundry.utils.setProperty(data, `flags.${ID}.${FLAGS.runnerId}`, place.runnerId);
      await scene.createEmbeddedDocuments("Token", [data]);
    }
  }
  /** Hide the nodes and lines the run in this GM's view hasn't found, and return its run view. */
  async hide(scene, view) {
    const run = runView(view, sceneNodes(scene));
    const hidden = new Set(run.hidden);
    const shownEdges = new Set(view.architecture.edges.map(e => e.id).filter(id => !run.hiddenEdges.includes(id)));
    // A line for an edge the run's copy of the graph doesn't have stays hidden too.
    await this.setHidden(scene, doc => doc.flags[ID][FLAGS.nodeId] ? hidden.has(doc.flags[ID][FLAGS.nodeId]) : !shownEdges.has(doc.flags[ID][FLAGS.edgeId]));
    return run;
  }
  /**
   * Any GM, straight after a build: a rebuild recreates the tiles and drawings shown, so when this scene is
   * the live run's, its hiding goes straight back on.
   */
  rebuilt(scene) {
    const view = this.runtime.view;
    if (!game.user.isGM || view?.role !== "gm" || this.scene(view)?.id !== scene.id) return this.queue;
    this.queue = this.queue.then(() => this.hide(scene, view)).catch(log.error);
    return this.queue;
  }
  /** Authority only: the run is over, so its scene goes back to how the build left it. */
  async clear() {
    const scenes = game.scenes?.filter(s => s.id === this.sceneId || s.getFlag(ID, FLAGS.sessionId)) ?? [];
    this.sceneId = null;
    for (const scene of scenes) await this.reset(scene);
  }
  /** Authority only, at ready: a scene still flagged with a run that's no longer live is tidied. */
  tidy(sessionId) {
    this.queue = this.queue.then(async () => {
      for (const scene of game.scenes?.filter(s => s.getFlag(ID, FLAGS.sessionId) && s.getFlag(ID, FLAGS.sessionId) !== sessionId) ?? []) await this.reset(scene);
    }).catch(log.error);
    return this.queue;
  }
  /** No runner tokens, nothing hidden, no run flag: the scene as the build made it. */
  async reset(scene) {
    const tokens = runnerTokens(scene).map(t => t.id);
    if (tokens.length) await scene.deleteEmbeddedDocuments("Token", tokens);
    await this.setHidden(scene, () => false);
    if (scene.getFlag(ID, FLAGS.sessionId)) await scene.unsetFlag(ID, FLAGS.sessionId);
  }
  async setHidden(scene, hide) {
    for (const [type, docs] of [["Tile", scene.tiles], ["Drawing", scene.drawings]]) {
      const updates = [...(docs ?? [])].filter(madeHere).filter(d => !!d.hidden !== hide(d)).map(d => ({ _id: d.id, hidden: hide(d) }));
      if (updates.length) await scene.updateEmbeddedDocuments(type, updates);
    }
  }
  /** Every client: take this user to the scene when they jack in or start watching, and back when that ends. */
  async place(view) {
    if (!view || this.trip?.sessionId !== view.id) {
      if (this.trip?.there) await this.goBack(this.trip);
      this.trip = view ? { sessionId: view.id, sceneId: null, from: null, there: false, left: false, role: null } : null;
      if (!view) return;
    }
    const trip = this.trip, scene = this.scene(view);
    // A runner who jacks out stays on as an observer, but goes back at jack out all the same.
    if (trip.role === "runner" && view.role === "observer") trip.left = true;
    trip.role = view.role;
    const want = !!scene && runView(view, sceneNodes(scene)).onScene && !(view.role === "observer" && trip.left);
    if (want && !trip.there) {
      Object.assign(trip, { there: true, sceneId: scene.id, from: globalThis.canvas?.scene?.id ?? null });
      if (globalThis.canvas?.scene?.id !== scene.id) await scene.view();
    } else if (!want && trip.there) await this.goBack(trip);
  }
  async goBack(trip) {
    trip.there = false;
    // Only if they're still on the NET scene: someone who has gone elsewhere is left there.
    if (globalThis.canvas?.scene?.id !== trip.sceneId) return;
    const back = game.scenes.get(trip.from) ?? game.scenes.active;
    if (back && back.id !== trip.sceneId) await back.view();
  }
  /** preUpdateToken, on every client: moving a runner's token during its run is a drag, sent as a move request instead. */
  preUpdate(token, changes, options) {
    const runnerId = token.flags?.[ID]?.[FLAGS.runnerId], view = this.runtime.view;
    if (!runnerId || options?.[ID]?.follow || !("x" in changes || "y" in changes)) return;
    if (!view || token.parent?.getFlag(ID, FLAGS.sessionId) !== view.id) return;
    this.dropped(token, changes, runnerId).catch(log.error);
    // The token stays put and moves when the run does, so a refused drag snaps back.
    return false;
  }
  async dropped(token, changes, runnerId) {
    const view = this.runtime.view, scene = token.parent, size = gridSize(scene);
    const point = { x: (changes.x ?? token.x) + token.width * size / 2, y: (changes.y ?? token.y) + token.height * size / 2 };
    const drop = runView(view, sceneNodes(scene)).drop(runnerId, point);
    if (!drop.allowed) {
      if (drop.reason !== "here") ui.notifications.warn(drop.message);
      return;
    }
    // The same request as MOVE HERE, so the authority runs the same checks.
    await this.runtime.runApp.send("move", { nodeId: drop.nodeId, runnerId });
    this.select(drop.nodeId);
  }
  /** A left click on the run's scene: a shown tile selects its node in the Live NETRUN window. */
  clicked(event) {
    const view = this.runtime.view, scene = canvas.scene;
    if (event.button !== 0 || !view || !scene || scene.getFlag(ID, FLAGS.sessionId) !== view.id) return;
    const nodeId = runView(view, sceneNodes(scene)).nodeAt(event.getLocalPosition(canvas.stage));
    if (nodeId) this.select(nodeId);
  }
  select(nodeId) {
    const app = this.runtime.runApp;
    app.selected = nodeId;
    app.reading = null;
    this.runtime.locallyClosed = false;
    app.render(!app.rendered, { focus: false });
  }
  /** canvasReady: listen for clicks on the canvas stage, once per stage. */
  bindCanvas() {
    const stage = globalThis.canvas?.stage;
    if (!stage || this.stage === stage) return;
    this.stage = stage;
    stage.on("pointertap", event => {
      try {
        this.clicked(event);
      } catch (error) {
        log.error(error);
      }
    });
  }
}
