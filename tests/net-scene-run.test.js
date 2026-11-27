import test from "node:test";
import assert from "node:assert/strict";
import { SessionService } from "../scripts/services/session-service.js";
import { makeArchitecture, makeNode } from "../scripts/services/import-export-service.js";
import { planScene, runView } from "../scripts/scene/net-scene.js";

// A small NET: the entry A, a password door B and an open relay D off A, and a file C behind B.
//   A ── B ── C
//   │
//   D
async function fixture({ tweak = () => {} } = {}) {
  const gm = { id: "gm", isGM: true, active: true };
  const players = Array.from({ length: 3 }, (_, i) => ({ id: `p${i}`, isGM: false, active: true }));
  const users = [gm, ...players];
  users.get = id => users.find(u => u.id === id);
  users.has = id => !!users.get(id);
  const actors = players.map((u, i) => ({ uuid: `Actor.a${i}`, name: `Runner ${i}`, testUserPermission: user => user.id === u.id, items: [] }));
  globalThis.game = { user: gm, users, combat: null, messages: new Map(),
    settings: { get: (_, k) => ({ allowObservers: true, chatLevel: "none" })[k] } };
  globalThis.canvas = { tokens: { controlled: [] } };
  globalThis.Hooks = { callAll() {} };
  globalThis.ChatMessage = { create: async () => {} };
  globalThis.fromUuid = async uuid => actors.find(a => a.uuid === uuid) ?? null;
  const a = makeArchitecture("Arasaka Subnet");
  const [entry] = a.nodes;
  Object.assign(entry, { x: 60, y: 60 });
  const door = Object.assign(makeNode("password", 330, 60), { name: "Front Door" });
  const file = Object.assign(makeNode("file", 600, 60), { name: "Payroll" });
  const relay = Object.assign(makeNode("custom", 60, 240), { name: "Relay" });
  a.nodes.push(door, file, relay);
  a.edges = [{ id: "ab", from: entry.id, to: door.id }, { id: "bc", from: door.id, to: file.id }, { id: "ad", from: entry.id, to: relay.id }];
  tweak({ entry, door, file, relay });
  let saved = null;
  const store = { get: () => structuredClone(a), saveSession: async s => { saved = structuredClone(s); },
    refresh: async () => {}, loadSession: () => structuredClone(saved), saveLog: async () => {} };
  const adapter = { resolve: fromUuid, qualifies: () => true, isIce: () => false,
    profile: actor => ({ name: actor.name, uuid: actor.uuid, rank: 4, deckId: null, decks: [], programs: [], img: "" }),
    rollInterface: async () => ({ success: true, total: 20 }), shareRevealedRoll: async () => {} };
  const service = new SessionService(store, adapter, { state: async () => {} }, {});
  await service.start(a.id, actors[0].uuid, { userId: "p0", observers: ["p2"] });
  const send = (user, action, extra = {}) => service.request(user, { sessionId: service.session.id, revision: service.session.revision, action, ...extra });
  const plan = planScene(a);
  const entryOf = id => plan.nodes.find(n => n.nodeId === id);
  const centre = id => ({ x: entryOf(id).x + entryOf(id).width / 2, y: entryOf(id).y + entryOf(id).height / 2 });
  const view = async user => runView(await service.projection(user), plan.nodes);
  const add = i => send(gm, "addRunner", { actorUuid: actors[i].uuid, userId: players[i].id });
  return { service, add, gm, players, actors, a, ids: { entry: entry.id, door: door.id, file: file.id, relay: relay.id }, plan, centre, entryOf, send, view };
}

test("before anyone jacks in, every node and line is hidden", async () => {
  const f = await fixture();
  const run = await f.view(f.gm);
  assert.deepEqual(new Set(run.hidden), new Set(Object.values(f.ids)));
  assert.deepEqual(new Set(run.hiddenEdges), new Set(["ab", "bc", "ad"]));
});

test("nodes the runner discovers are revealed, with the lines between revealed nodes", async () => {
  const f = await fixture();
  await f.send(f.players[0], "jackIn");
  let run = await f.view(f.gm);
  assert.deepEqual(new Set(run.hidden), new Set([f.ids.door, f.ids.file, f.ids.relay]), "only the entry is found at jack in");
  await f.send(f.players[0], "move", { nodeId: f.ids.relay });
  run = await f.view(f.gm);
  assert.deepEqual(new Set(run.hidden), new Set([f.ids.door, f.ids.file]));
  assert.deepEqual(new Set(run.hiddenEdges), new Set(["ab", "bc"]), "the line to the relay shows once both ends are found");
});

test("in a shared run the scene shows every node any runner has found", async () => {
  const f = await fixture();
  await f.add(1);
  for (const p of f.players.slice(0, 2)) await f.send(p, "jackIn");
  await f.send(f.players[1], "move", { nodeId: f.ids.relay });
  const run = await f.view(f.gm);
  assert.ok(!run.hidden.includes(f.ids.relay), "the second runner's find shows");
  assert.deepEqual(new Set(run.hidden), new Set([f.ids.door, f.ids.file]));
});

test("an always-visible node shows once a runner is jacked in, as it does in the window", async () => {
  const f = await fixture({ tweak: ({ file }) => { file.alwaysVisible = true; } });
  assert.ok((await f.view(f.gm)).hidden.includes(f.ids.file), "hidden before jack in");
  await f.send(f.players[0], "jackIn");
  const run = await f.view(f.gm);
  assert.ok(!run.hidden.includes(f.ids.file));
  assert.ok(run.hiddenEdges.includes("bc"), "its line waits for the door");
});

test("each jacked-in runner gets a token standing on their node, moving as they move", async () => {
  const f = await fixture();
  assert.deepEqual((await f.view(f.gm)).tokens, [], "no token before jack in");
  await f.send(f.players[0], "jackIn");
  assert.deepEqual((await f.view(f.gm)).tokens, [{ runnerId: "p0", nodeId: f.ids.entry, ...f.centre(f.ids.entry) }]);
  await f.send(f.players[0], "move", { nodeId: f.ids.relay });
  assert.deepEqual((await f.view(f.gm)).tokens, [{ runnerId: "p0", nodeId: f.ids.relay, ...f.centre(f.ids.relay) }]);
});

test("runners sharing a node stand apart on its tile; one who hasn't jacked in or has left has no token", async () => {
  const f = await fixture();
  await f.add(1);
  await f.add(2);
  for (const p of f.players.slice(0, 2)) await f.send(p, "jackIn");
  const tokens = (await f.view(f.gm)).tokens;
  assert.deepEqual(tokens.map(t => t.runnerId), ["p0", "p1"], "p2 is still at the login screen");
  assert.notDeepEqual({ x: tokens[0].x, y: tokens[0].y }, { x: tokens[1].x, y: tokens[1].y });
  const tile = f.entryOf(f.ids.entry);
  for (const t of tokens) assert.ok(t.x > tile.x && t.x < tile.x + tile.width && t.y > tile.y && t.y < tile.y + tile.height, `${t.runnerId} stays on the tile`);
  await f.send(f.players[1], "end");
  assert.deepEqual((await f.view(f.gm)).tokens.map(t => [t.runnerId, t.x, t.y]), [["p0", f.centre(f.ids.entry).x, f.centre(f.ids.entry).y]], "alone again, back in the middle");
});

test("dropping your token on a connected, open tile is an allowed move to that node", async () => {
  const f = await fixture();
  await f.send(f.players[0], "jackIn");
  await f.send(f.gm, "reveal", { nodeId: f.ids.relay });
  assert.deepEqual((await f.view(f.players[0])).drop("p0", f.centre(f.ids.relay)), { allowed: true, nodeId: f.ids.relay });
  const corner = { x: f.entryOf(f.ids.relay).x + 5, y: f.entryOf(f.ids.relay).y + 5 };
  assert.equal((await f.view(f.players[0])).drop("p0", corner).nodeId, f.ids.relay, "anywhere on the tile counts");
  assert.deepEqual((await f.view(f.gm)).drop("p0", f.centre(f.ids.relay)), { allowed: true, nodeId: f.ids.relay }, "the GM may drag a runner too");
});

test("drops off a tile, on a hidden node, on a node that isn't connected, or on the runner's own node are refused", async () => {
  const f = await fixture();
  await f.send(f.players[0], "jackIn");
  const run = await f.view(f.players[0]);
  assert.equal(run.drop("p0", { x: 1, y: 1 }).reason, "tile", "empty space");
  assert.equal(run.drop("p0", f.centre(f.ids.relay)).reason, "tile", "the relay isn't found yet");
  assert.equal(run.drop("p0", f.centre(f.ids.entry)).reason, "here");
  await f.send(f.gm, "reveal", { nodeId: f.ids.file });
  const refused = (await f.view(f.players[0])).drop("p0", f.centre(f.ids.file));
  assert.equal(refused.allowed, false);
  assert.equal(refused.reason, "connected", "the file sits behind the door");
  assert.match(refused.message, /connected/);
});

test("a drop on a locked node is refused, and allowed once it's cleared or bypassed", async () => {
  const f = await fixture();
  await f.send(f.players[0], "jackIn");
  await f.send(f.gm, "reveal", { nodeId: f.ids.door });
  const locked = (await f.view(f.gm)).drop("p0", f.centre(f.ids.door));
  assert.equal(locked.reason, "locked");
  assert.match(locked.message, /Resolve the challenge/);
  await f.send(f.gm, "bypass", { nodeId: f.ids.door });
  assert.equal((await f.view(f.gm)).drop("p0", f.centre(f.ids.door)).allowed, true, "bypassed");
  await f.send(f.gm, "bypass", { nodeId: f.ids.door });
  await f.send(f.gm, "clear", { nodeId: f.ids.door });
  assert.equal((await f.view(f.gm)).drop("p0", f.centre(f.ids.door)).allowed, true, "cleared");
});

test("a player's view doesn't hold a node's lock settings, so their drop goes to MOVE HERE's checks, which refuse it and change nothing", async () => {
  const f = await fixture();
  await f.send(f.players[0], "jackIn");
  await f.send(f.gm, "reveal", { nodeId: f.ids.door });
  const drop = (await f.view(f.players[0])).drop("p0", f.centre(f.ids.door));
  assert.deepEqual(drop, { allowed: true, nodeId: f.ids.door });
  const before = structuredClone(f.service.session);
  await assert.rejects(f.send(f.players[0], "move", { nodeId: drop.nodeId, runnerId: "p0" }), /Resolve the challenge/);
  assert.deepEqual(f.service.session, before);
});

test("only a runner's own token can be dropped: other runners' tokens and observers are refused", async () => {
  const f = await fixture();
  await f.add(1);
  for (const p of f.players.slice(0, 2)) await f.send(p, "jackIn");
  for (const runnerId of ["p0", "p1"]) await f.send(f.gm, "reveal", { nodeId: f.ids.relay, runnerId });
  assert.equal((await f.view(f.players[1])).drop("p0", f.centre(f.ids.relay)).reason, "runner");
  assert.equal((await f.view(f.players[2])).drop("p0", f.centre(f.ids.relay)).reason, "runner", "an observer");
  assert.equal((await f.view(f.players[1])).drop("p1", f.centre(f.ids.relay)).allowed, true);
});

test("the runner belongs on the scene once jacked in, observers while anyone is, and the GM's view is never moved", async () => {
  const f = await fixture();
  const onScene = async user => (await f.view(user)).onScene;
  assert.deepEqual([await onScene(f.players[0]), await onScene(f.players[2]), await onScene(f.gm)], [false, false, false], "at the login screen");
  await f.send(f.players[0], "jackIn");
  assert.deepEqual([await onScene(f.players[0]), await onScene(f.players[2]), await onScene(f.gm)], [true, true, false]);
  await f.send(f.gm, "reset");
  assert.equal(await onScene(f.players[0]), false, "a reset sends the runner back to the login screen");
});

test("a click on a shown tile names its node; a click on a hidden one or on empty space names none", async () => {
  const f = await fixture();
  await f.send(f.players[0], "jackIn");
  const run = await f.view(f.players[0]);
  assert.equal(run.nodeAt(f.centre(f.ids.entry)), f.ids.entry);
  assert.equal(run.nodeAt(f.centre(f.ids.relay)), null, "not found yet");
  assert.equal(run.nodeAt({ x: 1, y: 1 }), null);
});
