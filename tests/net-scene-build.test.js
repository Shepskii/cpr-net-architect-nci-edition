import test from "node:test";
import assert from "node:assert/strict";
import { NetSceneService, NetSceneRun } from "../scripts/scene/net-scene-service.js";
import { makeArchitecture, makeNode } from "../scripts/services/import-export-service.js";
import { ID } from "../scripts/constants.js";

// Just enough of Foundry for the scene layer: scenes with embedded tiles, drawings and tokens, and file listings.
const getProperty = (object, key) => key.split(".").reduce((o, k) => o?.[k], object);
function setProperty(object, key, value) {
  const keys = key.split("."), last = keys.pop();
  let target = object;
  for (const k of keys) target = target[k] ??= {};
  target[last] = value;
}
const expandObject = flat => {
  const out = {};
  for (const [key, value] of Object.entries(flat)) setProperty(out, key, value);
  return out;
};
let ids = 0;
class FakeDoc {
  constructor(data, parent) { Object.assign(this, structuredClone(data), { id: `doc${++ids}`, parent }); this.flags ??= {}; this.hidden ??= false; }
  async update(changes) { for (const [k, v] of Object.entries(changes)) setProperty(this, k, v); }
}
const COLLECTIONS = { Tile: "tiles", Drawing: "drawings", Token: "tokens" };
class FakeScene {
  constructor(data) {
    Object.assign(this, { id: `scene${++ids}`, tiles: [], drawings: [], tokens: [], flags: {}, background: { src: null }, grid: { size: 100 } }, data);
  }
  getFlag(scope, key) { return this.flags[scope]?.[key]; }
  async setFlag(scope, key, value) { setProperty(this.flags, `${scope}.${key}`, value); }
  async unsetFlag(scope, key) { delete this.flags[scope]?.[key]; }
  async update(changes) { for (const [k, v] of Object.entries(changes)) setProperty(this, k, v); }
  getEmbeddedCollection(type) { return this[COLLECTIONS[type]]; }
  async createEmbeddedDocuments(type, data) { const docs = data.map(d => new FakeDoc(d, this)); this[COLLECTIONS[type]].push(...docs); return docs; }
  async deleteEmbeddedDocuments(type, ids) { this[COLLECTIONS[type]] = this[COLLECTIONS[type]].filter(d => !ids.includes(d.id)); }
  async updateEmbeddedDocuments(type, updates) { for (const { _id, ...changes } of updates) await this[COLLECTIONS[type]].find(d => d.id === _id).update(changes); }
}

const BACKGROUNDS = "worlds/night-city/backgrounds";
function world({ backgrounds = [] } = {}) {
  const scenes = [];
  scenes.get = id => scenes.find(s => s.id === id);
  const settings = { backgroundFolder: backgrounds.length ? BACKGROUNDS : "", tileArtFolder: "" };
  globalThis.game = { user: { id: "gm", isGM: true }, scenes, folders: [], settings: { get: (_, key) => settings[key] } };
  globalThis.ui = { notifications: { warn() {}, info() {} } };
  globalThis.CONST = { IMAGE_FILE_EXTENSIONS: { png: "image/png", webp: "image/webp", jpg: "image/jpeg" } };
  globalThis.FilePicker = { browse: async (source, folder) => ({ files: folder === BACKGROUNDS ? backgrounds.map(f => `${BACKGROUNDS}/${f}`) : [] }) };
  globalThis.Folder = { create: async data => ({ id: "folder", ...data }) };
  globalThis.Scene = { create: async data => { const scene = new FakeScene(data); scenes.push(scene); return scene; } };
  globalThis.foundry = { utils: { expandObject, setProperty, getProperty, hasProperty: (o, k) => getProperty(o, k) !== undefined } };
  const a = makeArchitecture("Arasaka Subnet");
  Object.assign(a.nodes[0], { x: 60, y: 60 });
  const door = Object.assign(makeNode("password", 330, 60), { name: "Front Door" });
  a.nodes.push(door);
  a.edges = [{ id: "e1", from: a.nodes[0].id, to: door.id }];
  return { service: new NetSceneService(), a, scenes };
}

test("a rebuild with no background chosen keeps a background the GM set by hand on the scene", async () => {
  const w = world();
  const { scene } = await w.service.build(w.a);
  scene.background.src = "worlds/night-city/maps/my-net.webp";
  await w.service.build(w.a);
  assert.equal(scene.background.src, "worlds/night-city/maps/my-net.webp", "no backgrounds folder");
  await w.service.build(w.a, { background: `${BACKGROUNDS}/gone.webp` });
  assert.equal(scene.background.src, "worlds/night-city/maps/my-net.webp", "a stored choice that left the folder");
});

test("a rebuild sets a background chosen from the folder, and clears it when None is chosen", async () => {
  const w = world({ backgrounds: ["grid.webp"] });
  const { scene } = await w.service.build(w.a);
  scene.background.src = "worlds/night-city/maps/my-net.webp";
  await w.service.build(w.a, { background: `${BACKGROUNDS}/grid.webp` });
  assert.equal(scene.background.src, `${BACKGROUNDS}/grid.webp`);
  await w.service.build(w.a, { background: null });
  assert.equal(scene.background.src, null);
});

/** A live run on the architecture, as the GM's view has it: one runner jacked in at the entry, the door not found. */
function liveRun(w) {
  const [entry] = w.a.nodes;
  const actor = { uuid: "Actor.ghost", getTokenDocument: async () => ({ toObject: () => ({ _id: "proto", name: "Ghost", width: 1, height: 1 }) }) };
  globalThis.fromUuid = async uuid => uuid === actor.uuid ? actor : null;
  const view = { id: "run1", role: "gm", architectureId: w.a.id, architecture: structuredClone(w.a),
    runners: { p0: { runner: { userId: "p0", actorUuid: actor.uuid }, status: "active", discoveredNodeIds: [entry.id], currentNodeId: entry.id } } };
  const runtime = { scenes: w.service, sessions: { isAuthority: () => true }, view };
  return { view, run: new NetSceneRun(runtime) };
}
const hiddenNodes = scene => [...scene.tiles, ...scene.drawings].filter(d => d.flags[ID]?.nodeId && d.hidden).map(d => d.flags[ID].nodeId);
const hiddenLines = scene => scene.drawings.filter(d => d.flags[ID]?.edgeId && d.hidden).map(d => d.flags[ID].edgeId);

test("a rebuild during the architecture's live run hides again what the run hasn't found", async () => {
  const w = world();
  const { scene } = await w.service.build(w.a);
  const { view, run } = liveRun(w);
  await run.follow(view);
  const door = w.a.nodes[1].id;
  assert.deepEqual([hiddenNodes(scene), hiddenLines(scene)], [[door], ["e1"]], "the run hides the door and its line");
  await w.service.build(w.a);
  await run.rebuilt(scene);
  assert.deepEqual([hiddenNodes(scene), hiddenLines(scene)], [[door], ["e1"]], "still hidden after the rebuild");
});

test("a rebuild with no run, or another architecture's run, leaves everything shown", async () => {
  const w = world();
  const { scene } = await w.service.build(w.a);
  const { run } = liveRun(w);
  run.runtime.view = null;
  await w.service.build(w.a);
  await run.rebuilt(scene);
  assert.deepEqual(hiddenNodes(scene), []);
  const other = world();
  const elsewhere = liveRun(other);
  const { scene: otherScene } = await other.service.build(other.a);
  elsewhere.run.runtime.view = { ...elsewhere.view, id: "run2", architectureId: "someone-else", architecture: structuredClone(other.a) };
  await elsewhere.run.rebuilt(otherScene);
  assert.deepEqual(hiddenNodes(otherScene), []);
});
