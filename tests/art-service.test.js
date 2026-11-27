import test from "node:test";
import assert from "node:assert/strict";
import { ArtService } from "../scripts/services/art-service.js";
import { SessionService } from "../scripts/services/session-service.js";
import { makeArchitecture, makeNode, validateArchitecture } from "../scripts/services/import-export-service.js";

// Just enough of Foundry for the art service: the two folder settings, the file browser, and a store of architectures.
const TILES = "worlds/night-city/net-art", BACKGROUNDS = "worlds/night-city/backgrounds";
function world({ tileArtFolder = TILES, backgroundFolder = BACKGROUNDS, files = {}, unreadable = [] } = {}) {
  const settings = { tileArtFolder, backgroundFolder, allowObservers: true, chatLevel: "none" };
  const warnings = [], browsed = [];
  globalThis.game = { settings: { get: (_, key) => settings[key] } };
  globalThis.ui = { notifications: { warn: message => warnings.push(message), info() {} } };
  globalThis.CONST = { IMAGE_FILE_EXTENSIONS: { png: "image/png", webp: "image/webp", jpg: "image/jpeg" } };
  globalThis.FilePicker = {
    browse: async (source, folder) => {
      browsed.push(folder);
      if (unreadable.includes(folder)) throw new Error("not allowed");
      return { files: (files[folder] ?? []).map(f => `${folder}/${f}`) };
    }
  };
  const a = makeArchitecture("Arasaka Subnet");
  for (let i = 0; i < 2; i++) {
    const n = makeNode("password", 330, 60 + 180 * i);
    a.nodes.push(n);
    a.edges.push({ id: `e${i}`, from: a.entryNodeId, to: n.id });
  }
  const saves = [];
  let saved = validateArchitecture(a);
  const store = {
    list: () => [structuredClone(saved)],
    get: () => structuredClone(saved),
    save: async data => { saves.push(data); saved = validateArchitecture(data); return structuredClone(saved); }
  };
  return { art: new ArtService(store), store, a: structuredClone(saved), saves, warnings, browsed, saved: () => saved };
}
const PASSWORDS = ["password-1.png", "password-2.png", "password-3.png"];

test("dressing stores each new pick on the saved architecture, so every later draw shows the same image", async () => {
  const w = world({ files: { [TILES]: PASSWORDS } });
  const first = await w.art.dress(w.a);
  const picked = first.architecture.nodes.slice(1).map(n => n.art);
  assert.ok(picked.every(p => p.startsWith(`${TILES}/password-`)));
  assert.deepEqual(w.saved().nodes.slice(1).map(n => n.artPick), picked, "stored on the saved nodes");
  for (let i = 0; i < 5; i++) {
    const again = await w.art.dress(w.store.get());
    assert.deepEqual(again.architecture.nodes.slice(1).map(n => n.art), picked, "never reshuffled");
  }
  assert.equal(w.saves.length, 1, "saved once, when the picks were made");
});

test("a node the editor hasn't saved yet keeps its pick in the editor only", async () => {
  const w = world({ files: { [TILES]: PASSWORDS } });
  w.a.nodes.push(makeNode("password", 600, 60));
  const { picks } = await w.art.dress(w.a);
  assert.equal(Object.keys(picks).length, 3, "three new picks");
  assert.equal(w.saved().nodes.length, 3, "the saved architecture gains no node");
  assert.deepEqual(w.saved().nodes.slice(1).map(n => n.artPick), w.a.nodes.slice(1, 3).map(n => picks[n.id]));
});

test("empty folder settings mean no art and no file browsing, and an unreadable folder warns and counts as empty", async () => {
  const empty = world({ tileArtFolder: "", backgroundFolder: "" });
  const plain = await empty.art.dress(empty.a);
  assert.deepEqual(plain.architecture.nodes.map(n => n.art), ["", "", ""]);
  assert.deepEqual([empty.browsed, empty.saves], [[], []]);
  const locked = world({ files: { [TILES]: PASSWORDS }, unreadable: [TILES] });
  const files = await locked.art.files();
  assert.deepEqual(files, { tiles: [], backgrounds: [] });
  assert.match(locked.warnings[0], /net-art/);
});

test("the background is listed from its folder, images only", async () => {
  const w = world({ files: { [BACKGROUNDS]: ["rain.jpg", "notes.txt"] } });
  assert.deepEqual((await w.art.files()).backgrounds, [`${BACKGROUNDS}/rain.jpg`]);
});

test("a run starts on the dressed architecture: any node still without a pick gets one first, and keeps it", async () => {
  const w = world({ files: { [TILES]: PASSWORDS } });
  const gm = { id: "gm", isGM: true, active: true }, pat = { id: "pat", isGM: false, active: true };
  const users = [gm, pat];
  users.get = id => users.find(u => u.id === id);
  users.has = id => !!users.get(id);
  Object.assign(globalThis.game, { user: gm, users, combat: null, messages: new Map() });
  globalThis.canvas = { tokens: { controlled: [] } };
  globalThis.Hooks = { callAll() {} };
  const actor = { uuid: "Actor.ghost", name: "Ghost", testUserPermission: user => user.id === pat.id };
  Object.assign(w.store, { saveSession: async () => {}, saveLog: async () => {} });
  const adapter = { resolve: async () => actor, qualifies: () => true, isIce: () => false,
    profile: () => ({ name: "Ghost", uuid: actor.uuid, rank: 4, decks: [], programs: [], img: "" }) };
  const service = new SessionService(w.store, adapter, { state: async () => {}, hooks: async () => {} }, {});
  service.art = w.art;
  service.isAuthority = () => true;
  await service.start(w.a.id, actor.uuid, { userId: pat.id });
  const shown = service.session.architecture.nodes.slice(1).map(n => n.art);
  assert.ok(shown.every(p => p.startsWith(`${TILES}/password-`)), "the session copy carries the art");
  assert.deepEqual(w.saved().nodes.slice(1).map(n => n.artPick), shown, "and the picks are stored on the architecture");
});

test("the tile art folder lists videos as well as images; the backgrounds folder images only", async () => {
  const w = world({ files: { [TILES]: ["Password.webm", "File.webp", "clip.mp4", "notes.txt"], [BACKGROUNDS]: ["rain.jpg", "loop.webm"] } });
  globalThis.CONST.VIDEO_FILE_EXTENSIONS = { webm: "video/webm", mp4: "video/mp4" };
  const files = await w.art.files();
  assert.deepEqual(files.tiles, [`${TILES}/Password.webm`, `${TILES}/File.webp`, `${TILES}/clip.mp4`]);
  assert.deepEqual(files.backgrounds, [`${BACKGROUNDS}/rain.jpg`]);
});
