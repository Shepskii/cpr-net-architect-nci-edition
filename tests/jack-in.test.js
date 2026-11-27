import test from "node:test";
import assert from "node:assert/strict";
import { SessionService } from "../scripts/services/session-service.js";
import { makeArchitecture } from "../scripts/services/import-export-service.js";
import { ID } from "../scripts/constants.js";

/** A GM, a player owning a Netrunner token, and a token linked as an access point, on one scene. */
function fixture({ approve = false, reach = 2, answer = true, sceneTools = true } = {}) {
  const gm = { id: "gm", name: "GM", isGM: true, active: true };
  const pat = { id: "pat", name: "Pat", isGM: false, active: true };
  const users = [gm, pat];
  users.get = id => users.find(u => u.id === id);
  users.has = id => !!users.get(id);
  const architecture = makeArchitecture("Arasaka Subnet");
  const scene = { id: "scene", grid: { size: 100, distance: 2 } };
  const actor = (uuid, owner, netrunner = true) => ({ uuid, name: uuid.slice(6), netrunner,
    testUserPermission: (user, level) => user.isGM || (level === "OWNER" && user.id === owner) });
  const token = (id, x, y, extra = {}) => ({ documentName: "Token", id, uuid: `Scene.scene.Token.${id}`, parent: scene,
    x, y, width: 1, height: 1, hidden: false, flags: {}, actor: null,
    getFlag(scope, key) { return this.flags[scope]?.[key]; }, ...extra });
  const accessPoint = token("terminal", 0, 0, { flags: { [ID]: { architectureId: architecture.id } } });
  const ghost = actor("Actor.Ghost", pat.id);
  const runnerToken = token("ghost", 100, 0, { actor: ghost });
  const docs = [accessPoint, runnerToken, ghost];
  const prompts = [];
  const settings = { allowObservers: true, chatLevel: "none", accessPointReach: reach, approveJackIn: approve };
  const modules = new Map([["pneuma-scenetools", { active: sceneTools }]]);
  globalThis.game = { user: gm, users, modules, combat: null, settings: { get: (_, key) => settings[key] } };
  globalThis.canvas = { tokens: { controlled: [] } };
  globalThis.Hooks = { callAll() {} };
  globalThis.fromUuid = async uuid => docs.find(d => d.uuid === uuid) ?? null;
  globalThis.foundry = { applications: { api: { DialogV2: { confirm: async config => { prompts.push(config); return answer; } } } } };
  const store = { get: id => { assert.equal(id, architecture.id); return structuredClone(architecture); },
    saveSession: async () => {}, refresh: async () => {}, loadSession: () => null, saveLog: async () => {} };
  const adapter = { resolve: fromUuid, qualifies: a => !!a?.netrunner, isIce: () => false,
    profile: a => ({ name: a.name, uuid: a.uuid, rank: 4, deckId: "", decks: [], programs: [], img: "" }) };
  const service = new SessionService(store, adapter, { state: async () => {} }, {});
  const jackIn = (user = pat, extra = {}) => service.request(user, { action: "accessPoint", tokenUuid: accessPoint.uuid, runnerTokenUuid: runnerToken.uuid, ...extra });
  return { gm, pat, architecture, accessPoint, runnerToken, ghost, docs, prompts, settings, service, jackIn };
}

test("a player jacks in at a linked access point and the run starts for their Netrunner and their user", async () => {
  const f = fixture();
  await f.jackIn();
  const s = f.service.session;
  assert.equal(s.architectureId, f.architecture.id);
  assert.equal(s.runner.actorUuid, f.ghost.uuid);
  assert.equal(s.runner.userId, f.pat.id);
  assert.equal(s.runner.physicalTokenUuid, f.runnerToken.uuid);
  assert.equal(s.status, "login");
});

test("each failed check refuses with its own reason and starts nothing", async () => {
  const notMine = fixture();
  notMine.runnerToken.actor = { ...notMine.ghost, testUserPermission: user => user.isGM };
  await assert.rejects(notMine.jackIn(), /Select your Netrunner/, "someone else's Netrunner");
  assert.equal(notMine.service.session, null);

  const noRole = fixture();
  noRole.ghost.netrunner = false;
  await assert.rejects(noRole.jackIn(), /Select your Netrunner/, "a character without a NET role");

  const noToken = fixture();
  await assert.rejects(noToken.jackIn(noToken.pat, { runnerTokenUuid: null }), /Select your Netrunner/, "nothing selected");

  const far = fixture();
  far.runnerToken.x = 300;
  await assert.rejects(far.jackIn(), /within 2 units/);
  assert.equal(far.service.session, null);

  const anywhere = fixture({ reach: 0 });
  anywhere.runnerToken.x = 3000;
  await anywhere.jackIn();
  assert.equal(anywhere.service.session.runner.actorUuid, anywhere.ghost.uuid, "reach 0 is anywhere on the scene");
  await assert.rejects(anywhere.jackIn(), /already active/, "a second jack in while the run is going");
});

test("only a visible token linked to an architecture is an access point", async () => {
  const unlinked = fixture();
  unlinked.accessPoint.flags = {};
  await assert.rejects(unlinked.jackIn(), /not an access point/);

  const hidden = fixture();
  hidden.accessPoint.hidden = true;
  await assert.rejects(hidden.jackIn(), /cannot see/);
  assert.equal(hidden.service.session, null);
});

/** Hide the access point and give it Scene Tools' discovery flag. */
const hideWithSceneTools = (f, discovery) => {
  f.accessPoint.hidden = true;
  f.accessPoint.flags["pneuma-scenetools"] = { accessPoint: true, discovery: { revealed: true, public: false, users: [], runners: [], ...discovery } };
};

test("a hidden access point Scene Tools revealed to the player works as a visible one", async () => {
  const f = fixture();
  hideWithSceneTools(f, { users: [f.pat.id] });
  await f.jackIn();
  assert.equal(f.service.session.runner.userId, f.pat.id);

  const far = fixture();
  hideWithSceneTools(far, { users: [far.pat.id] });
  far.runnerToken.x = 300;
  await assert.rejects(far.jackIn(), /within 2 units/, "the same checks follow");
});

test("a hidden access point stays unseen when revealed to someone else, not revealed, or Scene Tools is off", async () => {
  const someoneElse = fixture();
  hideWithSceneTools(someoneElse, { users: ["sam"] });
  await assert.rejects(someoneElse.jackIn(), /cannot see/);

  const notYet = fixture();
  hideWithSceneTools(notYet, { revealed: false, users: [notYet.pat.id] });
  await assert.rejects(notYet.jackIn(), /cannot see/);

  const off = fixture({ sceneTools: false });
  hideWithSceneTools(off, { users: [off.pat.id] });
  await assert.rejects(off.jackIn(), /cannot see/, "Scene Tools' old flag does nothing once it is off");
  assert.equal(off.service.session, null);
});

test("with approval on, the authority GM is asked; approving starts the run and declining tells the player", async () => {
  const approved = fixture({ approve: true, answer: true });
  await approved.jackIn();
  assert.equal(approved.prompts.length, 1);
  assert.match(approved.prompts[0].content, /Pat.*Ghost.*Arasaka Subnet/);
  assert.equal(approved.service.session.runner.userId, approved.pat.id);

  const declined = fixture({ approve: true, answer: false });
  await assert.rejects(declined.jackIn(), /GM declined/);
  assert.equal(declined.service.session, null);

  const off = fixture({ approve: false });
  await off.jackIn();
  assert.equal(off.prompts.length, 0, "with approval off the run starts at once");
  assert.ok(off.service.session);
});

test("a run started while the GM was deciding refuses the approved jack in", async () => {
  const f = fixture({ approve: true });
  let decide;
  globalThis.foundry.applications.api.DialogV2.confirm = () => new Promise(resolve => { decide = resolve; });
  const asking = f.jackIn();
  await new Promise(resolve => setImmediate(resolve));
  await f.service.start(f.architecture.id, f.ghost.uuid, { userId: f.pat.id });
  decide(true);
  await assert.rejects(asking, /already active/);
});

test("an approval the GM leaves unanswered closes as declined before the player's request times out, and a late Approve starts nothing", async () => {
  const { REQUEST_TIMEOUT } = await import("../scripts/services/socket-service.js");
  const { APPROVAL_TIMEOUT } = await import("../scripts/services/session-service.js");
  assert.ok(APPROVAL_TIMEOUT < REQUEST_TIMEOUT, "the prompt gives up first");
  const f = fixture({ approve: true });
  f.service.approvalTimeout = 20;
  const open = new Map();
  let decide;
  globalThis.foundry.applications.instances = open;
  // As Foundry's DialogV2 does: the prompt lives under its id until closed, and closing it answers null.
  globalThis.foundry.applications.api.DialogV2.confirm = config => new Promise(resolve => {
    decide = resolve;
    open.set(config.id, { close: async () => { open.delete(config.id); resolve(null); } });
  });
  await assert.rejects(f.jackIn(), /GM did not answer/);
  assert.equal(open.size, 0, "the prompt was closed");
  decide(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.service.session, null);
});

test("a GM jacking in a player's Netrunner needs no approval and the run goes to the owning player", async () => {
  const f = fixture({ approve: true });
  await f.jackIn(f.gm);
  assert.equal(f.prompts.length, 0);
  assert.equal(f.service.session.runner.userId, f.pat.id);
});

/** The API on Pat's client: their Netrunner selected on the canvas, requests going to the authority. */
async function playerClient(f, { view = null } = {}) {
  const { buildAPI } = await import("../scripts/api.js");
  globalThis.game.user = f.pat;
  f.ghost.isOwner = true;
  const placeable = doc => ({ document: doc, actor: doc.actor, name: doc.actor?.name ?? doc.id });
  const ghost = placeable(f.runnerToken), terminal = placeable(f.accessPoint);
  globalThis.canvas = { tokens: { controlled: [ghost] } };
  const requests = [], notices = [];
  globalThis.ui = { notifications: { info: m => notices.push(m), warn: m => notices.push(m) } };
  const runtime = { adapter: { qualifies: a => !!a?.netrunner }, view,
    // The authority is the GM's client: its checks run there, as the GM.
    socket: { request: async req => {
      requests.push(req);
      globalThis.game.user = f.gm;
      try { return await f.service.request(f.pat, req); } finally { globalThis.game.user = f.pat; }
    } } };
  return { api: buildAPI(runtime), terminal, requests, notices, canvas: globalThis.canvas };
}

test("jackIn(token) from another module runs the same checks, then asks the authority to start", async () => {
  const f = fixture();
  const c = await playerClient(f);
  await c.api.jackIn(c.terminal);
  assert.deepEqual(c.requests, [{ action: "accessPoint", tokenUuid: f.accessPoint.uuid, runnerTokenUuid: f.runnerToken.uuid }]);
  assert.equal(f.service.session.runner.userId, f.pat.id);
});

test("jackIn(token) refuses on the player's client without troubling the GM", async () => {
  const f = fixture();
  const c = await playerClient(f);
  c.canvas.tokens.controlled = [];
  await assert.rejects(c.api.jackIn(c.terminal), /Select your Netrunner/);
  const solo = { uuid: "Actor.Solo", name: "Solo", isOwner: true, netrunner: false };
  c.canvas.tokens.controlled = [{ document: { ...f.runnerToken, uuid: "Scene.scene.Token.solo", actor: solo }, actor: solo }];
  await assert.rejects(c.api.jackIn(c.terminal), /Select your Netrunner/, "a selected token that isn't a Netrunner");
  c.canvas.tokens.controlled = [{ document: f.runnerToken, actor: f.ghost }];
  f.runnerToken.x = 500;
  await assert.rejects(c.api.jackIn(f.accessPoint), /within 2 units/, "a token document works as well as the placeable");
  f.runnerToken.x = 100;
  const watching = await playerClient(f, { view: { id: "run" } });
  await assert.rejects(watching.api.jackIn(c.terminal), /already active/);
  assert.deepEqual([...c.requests, ...watching.requests], []);
});

test("jackIn(token) at a hidden access point: revealed to this player it goes ahead, otherwise refused on their client", async () => {
  const f = fixture();
  hideWithSceneTools(f, { users: [f.pat.id] });
  const c = await playerClient(f);
  await c.api.jackIn(c.terminal);
  assert.equal(f.service.session.runner.userId, f.pat.id);

  const other = fixture();
  hideWithSceneTools(other, { users: ["sam"] });
  const o = await playerClient(other);
  await assert.rejects(o.api.jackIn(o.terminal), /cannot see/);
  assert.deepEqual(o.requests, []);
});
