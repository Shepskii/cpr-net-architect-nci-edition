import test from "node:test";
import assert from "node:assert/strict";
const hooks = new Map();
globalThis.Hooks = {
  once: (name, fn) => hooks.set(name, [fn]),
  on: (name, fn) => hooks.set(name, [...(hooks.get(name) ?? []), fn]),
  callAll() {}
};
globalThis.Application = class {
  static get defaultOptions() {
    return {};
  }
  constructor(options) {
    this.options = options;
  }
  render(force, options = {}) {
    this.rendered = true;
    if (options.focus ?? force) ui.activeWindow = this;
  }
};
class BaseToken {}
globalThis.CONFIG = { Token: { objectClass: BaseToken } };
globalThis.foundry = {
  utils: {
    mergeObject: (a, b) => ({
      ...a,
      ...b
    }),
    getProperty: () => undefined
  },
  applications: { api: { ApplicationV2: class {} } }
};
test("module initializes under v12-shaped API and publishes controls/API without a Scene switch", async () => {
  const settings = new Map(), menus = new Map();
  const gm = {
    id: "gm",
    isGM: true,
    active: true,
    flags: {},
    async setFlag(_scope, key, value) {
      this.flags[key] = value;
    },
    getFlag(_scope, key) {
      return this.flags[key];
    }
  };
  const users = [gm];
  users.get = id => users.find(u => u.id === id);
  const module = {};
  const pack = {
    docs: [],
    configure: async () => {},
    getDocuments: async () => [],
    testUserPermission: () => false
  };
  globalThis.game = {
    system: {
      id: "cyberpunk-red-core",
      version: "v0.92.4"
    },
    release: {
      generation: 12,
      build: 343
    },
    user: gm,
    users,
    settings: {
      register: (id, key, config) => settings.set(key, config.default),
      registerMenu: (id, key, config) => menus.set(key, config),
      get: (id, key) => settings.get(key),
      set: async (id, key, value) => settings.set(key, value)
    },
    packs: new Map(),
    modules: new Map([["cpr-net-architect-nci-edition", module], ["cpr-net-architect", { active: true }]]),
    socket: {
      on() {},
      emit() {}
    },
    world: {
      id: "test"
    }
  };
  globalThis.CompendiumCollection = {
    createCompendium: async data => {
      assert.equal(data.type, "JournalEntry");
      assert.equal(data.ownership.PLAYER, "NONE");
      return pack;
    }
  };
  const errors = [], warnings = [], infos = [];
  globalThis.ui = {
    notifications: {
      error: e => errors.push(e),
      warn: w => warnings.push(w),
      info: i => infos.push(i)
    },
    controls: {
      render() {}
    }
  };
  const { SocketService } = await import("../scripts/services/socket-service.js");
  const initialize = SocketService.prototype.initialize;
  let onState;
  SocketService.prototype.initialize = async function (request, state) { onState = state; return initialize.call(this, request, state); };
  await import("../scripts/main.js");
  await hooks.get("init")[0]();
  await hooks.get("ready")[0]();
  assert.deepEqual(errors, []);
  assert.equal(warnings.filter(w => /original NET Architect is active/.test(w)).length, 1, "one notice when the original module is active too");
  assert.deepEqual(infos, [], "the first-load takeover says nothing when NET Architect's pack doesn't exist");
  assert.equal(settings.get("takenOver"), true, "the first-load takeover ran on the authority GM");
  const menu = menus.get("copyFromUpstream");
  assert.equal(menu.restricted, true);
  await new menu.type().render(true);
  assert.deepEqual(infos, ["NET Architect (NCI Edition): this world has no NET Architect storage to copy from."], "the settings button explains why it copied nothing");
  assert.equal(typeof module.api.openManager, "function");
  assert.equal(typeof module.api.jackIn, "function");
  assert.ok(CONFIG.Token.objectClass.prototype instanceof BaseToken, "access points extend the token class in place, keeping other modules' changes");
  assert.equal(module.api.getActiveSession(), null);
  await assert.rejects(module.api.addRunItem("node", "Item.x", { visible: true }), /No active NETRUN/);
  const controls = [{
    name: "token",
    tools: []
  }];
  hooks.get("getSceneControlButtons")[0](controls);
  assert.equal(controls[0].tools[0].name, "cpr-net-architect-nci-edition");
  assert.equal(typeof controls[0].tools[0].onClick, "function", "v12 buttons use onClick");
  const v13Controls = {
    tokens: {
      name: "tokens",
      tools: { select: { name: "select", order: 0 } }
    }
  };
  hooks.get("getSceneControlButtons")[0](v13Controls);
  const v13Tool = v13Controls.tokens.tools["cpr-net-architect-nci-edition"];
  assert.equal(v13Tool?.name, "cpr-net-architect-nci-edition", "v13 tools are keyed by name in the tokens group");
  assert.equal(v13Tool.button, true);
  assert.equal(v13Tool.order, 1, "the NET button goes after the tools already there");
  assert.equal(typeof v13Tool.onChange, "function", "v13 buttons use onChange");
  assert.ok(settings.has("allowObservers"));
  assert.ok(settings.has("reducedMotion"));
  assert.ok(settings.has("accessPointReach") && settings.has("approveJackIn"));
  globalThis.localStorage = { getItem: () => null };
  const state = { id: "focus-run", revision: 1, role: "gm", architecture: { name: "NET" } };
  await onState(state, true);
  const runApp = ui.activeWindow;
  assert.ok(runApp?.runtime);
  const { NetCombatApp } = await import("../scripts/apps/net-combat-app.js");
  const combat = runApp.runtime.combatApp = new NetCombatApp(runApp.runtime);
  combat.render(true);
  await onState({ ...state, revision: 2 }, false);
  assert.equal(ui.activeWindow, combat, "Combat stays in front after synchronized actions");
  runApp.render(true);
  await onState({ ...state, revision: 3 }, false);
  assert.equal(ui.activeWindow, runApp, "Main window stays in front after synchronized actions");
});
