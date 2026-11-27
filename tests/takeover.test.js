import test from "node:test";
import assert from "node:assert/strict";
import { ArchitectureService } from "../scripts/services/architecture-service.js";
import { makeArchitecture, makeNode } from "../scripts/services/import-export-service.js";
import { ID, UPSTREAM_ID, PACK } from "../scripts/constants.js";

/** An architecture as NET Architect 0.6.1 stores it, under its own module id. */
function upstreamArchitecture(name) {
  const a = makeArchitecture(name), file = makeNode("file");
  a.module = UPSTREAM_ID;
  a.metadata = { sourceUuid: "", sourceFloors: [] };
  a.nodes.push(file);
  a.edges.push({ id: `edge-${file.id}`, from: a.entryNodeId, to: file.id });
  a.createdAt = "2026-01-02T03:04:05.000Z";
  a.modifiedAt = "2026-02-03T04:05:06.000Z";
  return a;
}

/**
 * The original's pack as Foundry hands it to a client where NET Architect may be disabled:
 * its flag scope is inactive, so getFlag throws, and any write fails the test.
 */
function upstreamPack(architectures, extraDocs = []) {
  const writes = [];
  const doc = (id, flags) => ({
    id, flags,
    getFlag() { throw Error(`Flag scope "${UPSTREAM_ID}" is not valid or not currently active`); },
    setFlag() { writes.push(["setFlag", id]); },
    update() { writes.push(["update", id]); },
    delete() { writes.push(["delete", id]); }
  });
  const docs = [...architectures.map((a, i) => doc(`up${i}`, { [UPSTREAM_ID]: { architecture: structuredClone(a) } })),
    ...extraDocs.map((flags, i) => doc(`upx${i}`, { [UPSTREAM_ID]: flags }))];
  return { docs, writes, locked: true, getDocuments: async () => docs,
    configure() { writes.push(["configure"]); }, getDocument: async id => docs.find(d => d.id === id) };
}

/** The fork's own private pack, persisted in a Map, and the world around it. */
function world({ upstream, forkArchitectures = [] } = {}) {
  const persisted = new Map(forkArchitectures.map((a, i) => [`fork${i}`, { [ID]: { architecture: structuredClone(a) } }]));
  const settings = new Map(), notices = [];
  let creates = 0;
  const document = id => ({ id, getFlag: (scope, key) => { assert.equal(scope, ID); return structuredClone(persisted.get(id)?.[ID]?.[key]); },
    async setFlag(scope, key, value) { persisted.get(id)[ID][key] = structuredClone(value); return document(id); },
    async delete() { persisted.delete(id); } });
  const pack = { locked: false, testUserPermission: () => false,
    getDocuments: async query => [...persisted.keys()].filter(id => !query || query._id__in.includes(id)).map(document),
    getDocument: async id => persisted.has(id) ? document(id) : null };
  globalThis.game = {
    user: { isGM: true }, users: [{ isGM: true }],
    packs: new Map([[PACK, pack], ...(upstream ? [[`world.${UPSTREAM_ID}`, upstream]] : [])]),
    settings: { get: (scope, key) => settings.get(`${scope}.${key}`), set: async (scope, key, value) => settings.set(`${scope}.${key}`, value) }
  };
  globalThis.ui = { notifications: { info: n => notices.push(n), warn: n => notices.push(n), error: n => notices.push(n) } };
  globalThis.JournalEntry = { create: async (data, options) => {
    assert.equal(options.pack, PACK, "architectures are only ever created in the fork's own pack");
    const id = `new${++creates}`;
    persisted.set(id, structuredClone(data.flags));
    return document(id);
  } };
  const store = new ArchitectureService();
  store.pack = pack;
  store.docs = [...persisted.keys()].map(document);
  return { store, notices, settings, get creates() { return creates; } };
}

/** What the copy must keep: everything but the module id, which becomes the fork's. */
const asFork = a => ({ ...structuredClone(a), module: ID });

test("first load with an empty fork store copies every original architecture with its id and contents", async () => {
  const originals = [upstreamArchitecture("Kiroshi Warehouse"), upstreamArchitecture("Arasaka Tower")];
  const upstream = upstreamPack(originals, [{ kind: "runtime", session: { id: "old-run" } }, { kind: "log", session: { id: "done" } }]);
  const w = world({ upstream });
  const result = await w.store.takeOver();
  assert.equal(result.copied, 2);
  const byId = Object.fromEntries(w.store.list().map(a => [a.id, a]));
  assert.deepEqual(Object.keys(byId).sort(), originals.map(a => a.id).sort());
  for (const a of originals) assert.deepEqual(byId[a.id], asFork(a));
  assert.equal(w.creates, 2, "the original's runtime and log entries are not architectures and stay behind");
  assert.deepEqual(upstream.writes, [], "the original's pack is never written to");
});

test("first load with architectures already in the fork copies nothing", async () => {
  const mine = makeArchitecture("Already mine");
  const upstream = upstreamPack([upstreamArchitecture("Kiroshi Warehouse"), { ...upstreamArchitecture("Same id, older"), id: mine.id }]);
  const w = world({ upstream, forkArchitectures: [mine] });
  assert.equal((await w.store.takeOver()).copied, 0);
  assert.equal(w.creates, 0);
  assert.deepEqual(w.store.list(), [mine]);
});

test("copying again adds only architectures whose ids the fork doesn't have, and never overwrites the fork's edits", async () => {
  const kept = upstreamArchitecture("Kiroshi Warehouse"), added = upstreamArchitecture("Made in the original after switching");
  const edited = { ...asFork(kept), name: "Edited in the fork" };
  const upstream = upstreamPack([kept, added]);
  const w = world({ upstream, forkArchitectures: [edited] });
  assert.deepEqual(await w.store.copyFromUpstream(), { copied: 1, failed: 0 });
  assert.deepEqual(w.store.get(kept.id), edited);
  assert.deepEqual(w.store.get(added.id), asFork(added));
  assert.deepEqual(await w.store.copyFromUpstream(), { copied: 0, failed: 0 }, "a second press finds nothing new");
  assert.deepEqual(upstream.writes, []);
});

test("an architecture the fork can't validate is skipped and counted, and the rest still copy", async () => {
  const good = upstreamArchitecture("Good"), broken = { ...upstreamArchitecture("Broken"), nodes: [] };
  const w = world({ upstream: upstreamPack([broken, good]) });
  const warn = console.warn; console.warn = () => {};
  try { assert.deepEqual(await w.store.takeOver(), { copied: 1, failed: 1 }); } finally { console.warn = warn; }
  assert.deepEqual(w.store.list().map(a => a.id), [good.id]);
});

test("without NET Architect's pack the copy does nothing and says nothing", async () => {
  const w = world();
  assert.equal((await w.store.takeOver()).copied, 0);
  assert.equal((await w.store.copyFromUpstream()).copied, 0);
  assert.equal(w.creates, 0); assert.deepEqual(w.notices, []);
});

/** A CPR netarch item. getFlag throws for NET Architect's scope, as Foundry does when the original is disabled. */
const netarchItem = flags => ({ type: "netarch", flags,
  getFlag(scope, key) { if (scope !== ID) throw Error(`Flag scope "${scope}" is not valid or not currently active`); return flags[ID]?.[key]; } });

test("a CPR item linked by NET Architect's flag resolves its architecture when the fork's flag is absent", async () => {
  const theirs = upstreamArchitecture("Linked in the original"), mine = makeArchitecture("Linked in the fork");
  const w = world({ upstream: upstreamPack([theirs]), forkArchitectures: [mine] });
  await w.store.copyFromUpstream();
  assert.equal(w.store.linkedArchitecture(netarchItem({ [UPSTREAM_ID]: { architectureId: theirs.id } }))?.id, theirs.id);
  assert.equal(w.store.linkedArchitecture(netarchItem({ [ID]: { architectureId: mine.id }, [UPSTREAM_ID]: { architectureId: theirs.id } }))?.id, mine.id, "the fork's own flag wins");
  assert.equal(w.store.linkedArchitecture(netarchItem({})), null, "an item linked to nothing is imported afresh");
});

test("a CPR item whose linked architecture is gone refuses, as NET Architect does, rather than importing a copy", async () => {
  const mine = makeArchitecture("Linked in the fork");
  const w = world({ forkArchitectures: [mine] });
  assert.throws(() => w.store.linkedArchitecture(netarchItem({ [UPSTREAM_ID]: { architectureId: "never-copied" } })), /Architecture was deleted/);
  assert.throws(() => w.store.linkedArchitecture(netarchItem({ [ID]: { architectureId: "deleted" } })), /Architecture was deleted/);
});

test("the takeover runs on the first load only: a store the GM emptied later is not refilled on reload", async () => {
  const original = upstreamArchitecture("Kiroshi Warehouse");
  const w = world({ upstream: upstreamPack([original]) });
  assert.equal((await w.store.takeOver()).copied, 1);
  await w.store.delete(original.id);
  assert.equal((await w.store.takeOver()).copied, 0);
  assert.deepEqual(w.store.list(), []);
  assert.equal((await w.store.copyFromUpstream()).copied, 1, "the settings button still brings it back on request");
});
