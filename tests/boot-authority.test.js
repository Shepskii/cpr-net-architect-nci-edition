import test from "node:test";
import assert from "node:assert/strict";
// Boots main.js as an Assistant GM whose id sorts before the full GM's. Its own file: main.js registers its hooks once per process.
const hooks = new Map();
globalThis.Hooks = {
  once: (name, fn) => hooks.set(name, [fn]),
  on: (name, fn) => hooks.set(name, [...(hooks.get(name) ?? []), fn]),
  callAll() {}
};
globalThis.Application = class {
  static get defaultOptions() { return {}; }
  constructor(options) { this.options = options; }
  render() { this.rendered = true; }
};
class BaseToken {}
globalThis.CONFIG = { Token: { objectClass: BaseToken } };
globalThis.foundry = {
  utils: { mergeObject: (a, b) => ({ ...a, ...b }), getProperty: () => undefined },
  applications: { api: { ApplicationV2: class {} } }
};
const until = async (check, what) => {
  for (let i = 0; !check() && i < 600; i++) await new Promise(r => setTimeout(r, 5));
  assert.ok(check(), what);
};
test("an Assistant GM with the lower id defers to the full GM at boot, and takes over when the GM leaves", async () => {
  const user = id => ({ id, isGM: true, active: true, flags: {},
    async setFlag(_scope, key, value) { this.flags[key] = value; },
    getFlag(_scope, key) { return this.flags[key]; } });
  const agm = user("agm"), gm = user("gm");
  const users = [agm, gm];
  users.get = id => users.find(u => u.id === id);
  users.activeGM = gm;
  const settings = new Map(), packets = [], listeners = [];
  let storageReads = 0;
  const pack = { docs: [], configure: async () => {}, getDocuments: async () => (storageReads++, []), testUserPermission: () => false };
  const module = {};
  globalThis.game = {
    system: { id: "cyberpunk-red-core", version: "v0.92.4" },
    release: { generation: 12, build: 343 },
    user: gm,
    users,
    settings: {
      register: (_id, key, config) => settings.set(key, config.default),
      registerMenu() {},
      get: (_id, key) => settings.get(key),
      set: async (_id, key, value) => settings.set(key, value)
    },
    packs: new Map(),
    modules: new Map([["cpr-net-architect-nci-edition", module]]),
    socket: { on: (_channel, fn) => listeners.push(fn), emit: (_channel, p) => packets.push(p) },
    world: { id: "test" }
  };
  globalThis.CompendiumCollection = { createCompendium: async () => pack };
  const errors = [];
  globalThis.ui = { notifications: { error: e => errors.push(e), warn() {}, info() {} }, controls: { render() {} } };
  // The full GM's client, already connected: it answers the Assistant GM's sync.
  const { SocketService } = await import("../scripts/services/socket-service.js");
  const gmRequests = [];
  const gmSocket = new SocketService();
  await gmSocket.initialize(async (from, request) => { gmRequests.push({ from: from.id, request }); }, async () => {});
  listeners.length = 0;
  game.user = agm;
  await import("../scripts/main.js");
  await hooks.get("init")[0]();
  const ready = hooks.get("ready")[0]();
  await until(() => packets.some(p => p.to === "gm"), "the Assistant GM asks the full GM to sync");
  game.user = gm;
  await gmSocket.receive(packets.find(p => p.to === "gm"));
  game.user = agm;
  await listeners[0](packets.find(p => p.to === "agm"));
  await ready;
  assert.deepEqual(errors, []);
  assert.deepEqual(gmRequests, [{ from: "agm", request: { action: "sync" } }]);
  assert.notEqual(settings.get("takenOver"), true, "the first-load takeover is the authority's job, not the Assistant GM's");
  await assert.rejects(module.api.addRunItem("node", "Item.x", { visible: true }), /authoritative GM's client/);
  // The full GM disconnects: Foundry now names the Assistant GM, which restores the saved run and answers from here on.
  gm.active = false;
  users.activeGM = agm;
  const reads = storageReads;
  for (const fn of hooks.get("userConnected")) fn(gm, false);
  await until(() => storageReads > reads, "the new authority reads the saved run back");
  await assert.rejects(module.api.addRunItem("node", "Item.x", { visible: true }), /No active NETRUN/);
  assert.deepEqual(errors, []);
});
