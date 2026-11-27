import test from "node:test";
import assert from "node:assert/strict";
import { SessionService } from "../scripts/services/session-service.js";
import { makeArchitecture, makeNode } from "../scripts/services/import-export-service.js";

const P = "cprNetArchitectNci.";

async function fixture({ start = true } = {}) {
  const gm = { id: "gm", isGM: true, active: true };
  const gm2 = { id: "gm2", isGM: true, active: true };
  const players = Array.from({ length: 3 }, (_, i) => ({ id: `p${i}`, isGM: false, active: true }));
  const users = [gm, gm2, ...players];
  users.get = id => users.find(u => u.id === id);
  users.has = id => !!users.get(id);
  const docs = new Map();
  const actors = players.map((u, i) => {
    const actor = {
      uuid: `Actor.a${i}`, name: `Runner ${i}`, documentName: "Actor",
      testUserPermission: user => user.id === u.id,
      items: [],
      async createEmbeddedDocuments(_type, data) {
        const created = data.map((d, n) => ({ ...d, uuid: `${this.uuid}.Item.new${this.items.length + n}`,
          getFlag: (_scope, key) => d.flags?.["cpr-net-architect-nci-edition"]?.[key] }));
        this.items.push(...created);
        for (const item of created) docs.set(item.uuid, item);
        return created;
      }
    };
    docs.set(actor.uuid, actor);
    return actor;
  });
  const loot = (uuid, name) => {
    const item = { uuid, name, documentName: "Item", testUserPermission: () => true,
      toObject: () => ({ name, type: "gear", system: {}, flags: {} }) };
    docs.set(uuid, item);
    return item;
  };
  loot("Item.shard", "Data shard");
  loot("Item.late", "Late shard");
  const calls = [];
  globalThis.game = { user: gm, users, combat: null, messages: new Map(),
    settings: { get: (_, k) => ({ allowObservers: true, chatLevel: "none" })[k] } };
  globalThis.canvas = { tokens: { controlled: [] } };
  globalThis.Hooks = { callAll: (name, ...args) => calls.push({ name, args }) };
  globalThis.ChatMessage = { create: async () => {} };
  globalThis.Dialog = { confirm: async () => true };
  globalThis.fromUuid = async uuid => docs.get(uuid) ?? null;
  const a = makeArchitecture("Arasaka Sub-net");
  for (let i = 0; i < 2; i++) {
    const n = makeNode("password");
    n.challenge.requireApproval = false;
    a.nodes.push(n);
    a.edges.push({ id: `e${i}`, from: a.entryNodeId, to: n.id });
  }
  a.nodes[0].attachments = [{ id: "att1", uuid: "Item.shard", visible: true }];
  let saved = null;
  const store = { get: () => structuredClone(a), saveSession: async s => { saved = structuredClone(s); },
    refresh: async () => {}, loadSession: () => structuredClone(saved), saveLog: async () => {} };
  let success = true;
  const adapter = { resolve: fromUuid, qualifies: () => true, isIce: () => false,
    profile: a => ({ name: a.name, uuid: a.uuid, rank: 4, deckId: null, decks: [], programs: [], img: "" }),
    rollInterface: async () => ({ success, total: success ? 20 : 2 }), shareRevealedRoll: async () => {} };
  const broadcasts = [];
  const socket = { state: async () => {}, hooks: async (user, events) => broadcasts.push({ id: user.id, events }) };
  const service = new SessionService(store, adapter, socket, {});
  const fired = name => calls.filter(c => c.name === P + name).map(c => c.args[0]);
  const send = (user, action, extra = {}) => service.request(user, { sessionId: service.session.id, revision: service.session.revision, action, ...extra });
  const add = i => send(gm, "addRunner", { actorUuid: actors[i].uuid, userId: players[i].id });
  const f = { service, gm, gm2, players, actors, a, store, socket, send, add, fired, calls, broadcasts,
    fail: () => { success = false; }, succeed: () => { success = true; } };
  if (start) await service.start(a.id, actors[0].uuid, { userId: players[0].id });
  return f;
}

test("run started fires once at start with the session, architecture, runner actor and user, and reaches every other client", async () => {
  const f = await fixture();
  const s = f.service.session;
  assert.deepEqual(f.fired("runStarted"), [{ sessionId: s.id, architectureId: f.a.id, actorUuid: f.actors[0].uuid, userId: "p0" }]);
  const others = f.broadcasts.filter(b => b.events.some(e => e.hook === P + "runStarted")).map(b => b.id).sort();
  assert.deepEqual(others, ["gm2", "p0", "p1", "p2"]);
});

test("one runner: item taken fires at the take, nothing fires on move, fail or compromise, and the end fires runner left then run ended", async () => {
  const f = await fixture();
  const s = () => f.service.session, id = f.service.session.id;
  const [entry, first, second] = f.a.nodes;
  await f.send(f.players[0], "jackIn");
  await f.send(f.players[0], "takeItem", { nodeId: entry.id, attachmentId: "att1" });
  const item = f.actors[0].items[0];
  assert.deepEqual(f.fired("itemTaken"), [{ sessionId: id, nodeId: entry.id, attachmentId: "att1", sourceUuid: "Item.shard",
    itemUuid: item.uuid, actorUuid: f.actors[0].uuid, userId: "p0", item }]);
  const before = f.calls.length;
  f.fail();
  await f.send(f.gm, "attempt", { nodeId: first.id });
  await f.send(f.gm, "compromise", { nodeId: second.id });
  await f.send(f.gm, "bypass", { nodeId: second.id });
  await f.send(f.players[0], "move", { nodeId: second.id });
  assert.equal(s().currentNodeId, second.id);
  assert.equal(f.calls.slice(before).filter(c => c.name.startsWith(P)).length, 0);
  await f.send(f.gm, "end");
  const ours = f.calls.slice(before).filter(c => c.name.startsWith(P)).map(c => c.name);
  assert.deepEqual(ours, [P + "runnerLeft", P + "runEnded"]);
  assert.deepEqual(f.fired("runnerLeft"), [{ sessionId: id, actorUuid: f.actors[0].uuid, userId: "p0",
    failedNodeIds: [first.id], compromisedNodeIds: [second.id],
    itemsTaken: [{ nodeId: entry.id, attachmentId: "att1", sourceUuid: "Item.shard", itemUuid: item.uuid }] }]);
  assert.deepEqual(f.fired("runEnded"), [{ sessionId: id }]);
  assert.equal(f.fired("runStarted").length, 1);
});

test("several runners: each added runner starts, each leaver fires runner left with only their own failures and items, and run ended fires once", async () => {
  const f = await fixture({ start: false });
  f.a.nodes[0].attachments.push({ id: "att2", uuid: "Item.late", visible: true });
  await f.service.start(f.a.id, f.actors[0].uuid, { userId: "p0" });
  const id = f.service.session.id, [entry, first, second] = f.a.nodes;
  await f.add(1);
  await f.add(2);
  assert.deepEqual(f.fired("runStarted").map(p => [p.sessionId, p.userId, p.actorUuid]),
    [[id, "p0", "Actor.a0"], [id, "p1", "Actor.a1"], [id, "p2", "Actor.a2"]]);
  for (const p of f.players) await f.send(p, "jackIn");
  await f.send(f.players[0], "takeItem", { nodeId: entry.id, attachmentId: "att1" });
  await f.send(f.players[1], "takeItem", { nodeId: entry.id, attachmentId: "att2" });
  f.fail();
  await f.send(f.gm, "attempt", { nodeId: first.id, runnerId: "p1" });
  await f.send(f.gm, "compromise", { nodeId: second.id });
  await f.send(f.players[1], "end");
  assert.deepEqual(f.fired("runnerLeft"), [{ sessionId: id, actorUuid: "Actor.a1", userId: "p1",
    failedNodeIds: [first.id], compromisedNodeIds: [second.id],
    itemsTaken: [{ nodeId: entry.id, attachmentId: "att2", sourceUuid: "Item.late", itemUuid: f.actors[1].items[0].uuid }] }]);
  assert.equal(f.fired("runEnded").length, 0);
  await f.send(f.players[2], "end");
  assert.equal(f.fired("runnerLeft").length, 2);
  await f.send(f.gm, "end");
  const left = f.fired("runnerLeft");
  assert.deepEqual(left.map(p => p.userId), ["p1", "p2", "p0"]);
  assert.deepEqual(left[1].itemsTaken, []);
  assert.deepEqual(left[1].failedNodeIds, []);
  assert.deepEqual(left[2].failedNodeIds, []);
  assert.deepEqual(left[2].itemsTaken.map(i => i.attachmentId), ["att1"]);
  assert.deepEqual(f.fired("runEnded"), [{ sessionId: id }]);
});

test("the last runner leaving fires runner left; the GM ending the empty run fires only run ended; a reload fires nothing again", async () => {
  const f = await fixture();
  const id = f.service.session.id;
  await f.send(f.players[0], "jackIn");
  await f.send(f.players[0], "end");
  assert.deepEqual(f.fired("runnerLeft").map(p => p.userId), ["p0"]);
  const count = f.calls.length;
  await f.service.restore();
  await f.service.commit();
  assert.equal(f.calls.slice(count).filter(c => c.name.startsWith(P)).length, 0);
  await f.send(f.gm, "end");
  assert.deepEqual(f.fired("runnerLeft").map(p => p.userId), ["p0"]);
  assert.deepEqual(f.fired("runEnded"), [{ sessionId: id }]);
});

test("an item added to the live run is listed on its node, can be taken like an attached one, and fires item taken", async () => {
  const f = await fixture();
  const [entry, first] = f.a.nodes;
  const hiddenId = await f.service.addRunItem(first.id, "Item.late");
  const shownId = await f.service.addRunItem(entry.id, "Item.late", { visible: true });
  assert.equal(f.store.get().nodes[0].attachments.length, 1, "the saved architecture is not changed");
  await f.send(f.players[0], "jackIn");
  const view = await f.service.projection(f.players[0]);
  assert.deepEqual(view.architecture.nodes.find(n => n.id === entry.id).attachments.map(a => [a.uuid, a.name]),
    [["Item.shard", "Data shard"], ["Item.late", "Late shard"]]);
  assert.ok(f.service.session.architecture.nodes.find(n => n.id === first.id).attachments.some(a => a.id === hiddenId && !a.visible));
  await f.send(f.players[0], "takeItem", { nodeId: entry.id, attachmentId: shownId });
  const item = f.actors[0].items[0];
  assert.equal(item.name, "Late shard");
  assert.deepEqual(f.fired("itemTaken").map(p => [p.nodeId, p.attachmentId, p.sourceUuid, p.item]), [[entry.id, shownId, "Item.late", item]]);
  assert.equal((await f.service.projection(f.players[0])).architecture.nodes.find(n => n.id === entry.id).attachments.find(a => a.id === shownId).taken, true);
});

test("adding a run item is refused off the authority, for players, with no live run, or for a missing node or item", async () => {
  const f = await fixture({ start: false });
  await assert.rejects(f.service.addRunItem(f.a.entryNodeId, "Item.late"), /No active NETRUN/);
  await f.service.start(f.a.id, f.actors[0].uuid, { userId: "p0" });
  await assert.rejects(f.service.addRunItem("nowhere", "Item.late"), /Node does not exist/);
  await assert.rejects(f.service.addRunItem(f.a.entryNodeId, "Item.missing"), /Item/);
  await assert.rejects(f.service.addRunItem(f.a.entryNodeId, "Actor.a1"), /Item/);
  game.user = f.gm2;
  await assert.rejects(f.service.addRunItem(f.a.entryNodeId, "Item.late"), /authoritative GM/);
  game.user = f.players[0];
  await assert.rejects(f.service.addRunItem(f.a.entryNodeId, "Item.late"), /Only a GM/);
  game.user = f.gm;
  assert.equal(f.service.session.architecture.nodes[0].attachments.length, 1);
});
