import test from "node:test";
import assert from "node:assert/strict";
import { SocketService } from "../scripts/services/socket-service.js";
import { ID } from "../scripts/constants.js";
test("AES-GCM transport authenticates sender, encrypts state, rejects tampering and replay", async () => {
  const users = ["gm", "runner", "other"].map(id => ({
    id,
    isGM: id === "gm",
    active: true,
    flags: {},
    getFlag: (_scope, key) => users.find(u => u.id === id).flags[key],
    async setFlag(_scope, key, data) {
      this.flags[key] = data;
    }
  }));
  users.get = id => users.find(u => u.id === id);
  const packets = [];
  globalThis.game = {
    users,
    user: users[0],
    socket: {
      on() {},
      emit(_channel, p) {
        packets.push(p);
      }
    },
    settings: {
      get() {
        return false;
      }
    }
  };
  const services = {};
  let state = null;
  for (const user of users) {
    game.user = user;
    const svc = new SocketService();
    await svc.initialize(async () => {}, async value => {
      state = value;
    });
    services[user.id] = svc;
  }
  game.user = users[0];
  await services.gm.send("runner", {
    kind: "state",
    state: {
      id: "session1",
      secret: "SENSITIVE NODE LABEL"
    }
  });
  const packet = packets.pop();
  assert.ok(!JSON.stringify(packet).includes("SENSITIVE NODE LABEL"));
  game.user = users[1];
  await services.runner.receive(packet);
  assert.equal(state.secret, "SENSITIVE NODE LABEL");
  await assert.rejects(services.runner.receive(packet), /Replay/);
  game.user = users[0];
  await services.gm.send("runner", {
    kind: "state",
    state: {
      id: "session2"
    }
  });
  const second = packets.pop();
  game.user = users[1];
  await assert.rejects(services.runner.receive({
    ...second,
    from: "other"
  }));
  await assert.rejects(services.runner.receive({
    ...second,
    data: second.data.slice(0, -5) + "AAAAA"
  }));
  game.user = users[2];
  await assert.rejects(services.other.receive({
    ...second,
    to: "other"
  }));
  game.user = users[1];
  await services.runner.receive(second);
  assert.equal(state.id, "session2");
});
test("transport key flag contains no private key material", async () => {
  let value;
  globalThis.game = {
    user: {
      id: "gm",
      setFlag: async (scope, key, v) => {
        assert.equal(scope, ID);
        value = v;
      }
    },
    socket: {
      on() {}
    }
  };
  await new SocketService().initialize(() => {}, () => {});
  assert.equal(value.kty, "EC");
  assert.ok(value.x && value.y);
  assert.ok(!value.d);
  assert.equal(value.key_ops.length, 0);
});
/** Connected clients with transport keys, each with its own SocketService; `activeGM` is Foundry's pick, or left off. */
async function world(ids, { gms = [], activeGM } = {}) {
  const users = ids.map(id => ({ id, isGM: gms.includes(id), active: true, flags: {},
    getFlag: (_scope, key) => users.find(u => u.id === id).flags[key],
    async setFlag(_scope, key, data) { this.flags[key] = data; } }));
  users.get = id => users.find(u => u.id === id);
  if (activeGM !== undefined) users.activeGM = users.get(activeGM) ?? null;
  const packets = [], handled = [];
  globalThis.game = { users, user: users[0], socket: { on() {}, emit(_c, p) { packets.push(p); } }, settings: { get: () => false } };
  const services = {};
  for (const user of users) {
    game.user = user;
    services[user.id] = new SocketService();
    await services[user.id].initialize(async (from, request) => { handled.push({ by: user.id, from: from.id, request }); return "ok"; }, async () => {});
  }
  const as = id => { game.user = users.get(id); return services[id]; };
  return { users, packets, handled, as };
}
test("with an Assistant GM who has the lower id online, the full GM (Foundry's activeGM) is the authority", async () => {
  const { packets, handled, as } = await world(["agm", "gm", "runner"], { gms: ["agm", "gm"], activeGM: "gm" });
  const reply = as("runner").request({ action: "sync" });
  for (let i = 0; !packets.length && i < 100; i++) await new Promise(r => setTimeout(r, 1));
  const request = packets.pop();
  assert.equal(request?.to, "gm", "the player's request goes to the full GM");
  await as("gm").receive(request);
  assert.deepEqual(handled, [{ by: "gm", from: "runner", request: { action: "sync" } }]);
  await as("runner").receive(packets.pop());
  assert.equal(await reply, "ok");
  await as("runner").send("agm", { kind: "request", requestId: "r1", request: { action: "sync" } });
  await assert.rejects(as("agm").receive(packets.pop()), /not authoritative/, "the Assistant GM refuses requests");
  await as("agm").send("runner", { kind: "state", state: {} });
  await assert.rejects(as("runner").receive(packets.pop()), /active authority/, "players ignore state from the Assistant GM");
});
test("a GM alone is the authority, as before", async () => {
  const { handled, as } = await world(["gm", "runner"], { gms: ["gm"], activeGM: "gm" });
  assert.equal(await as("gm").request({ action: "sync" }), "ok", "the GM answers its own requests");
  assert.deepEqual(handled, [{ by: "gm", from: "gm", request: { action: "sync" } }]);
});
test("without Foundry's activeGM, the connected GM with the lowest id is the authority", async () => {
  const { packets, handled, as } = await world(["agm", "gm", "runner"], { gms: ["agm", "gm"] });
  const reply = as("runner").request({ action: "sync" });
  for (let i = 0; !packets.length && i < 100; i++) await new Promise(r => setTimeout(r, 1));
  const request = packets.pop();
  assert.equal(request?.to, "agm");
  await as("agm").receive(request);
  await as("runner").receive(packets.pop());
  assert.equal(await reply, "ok");
  assert.deepEqual(handled.map(h => h.by), ["agm"]);
});
test("when Foundry says no GM is active, there is no authority", async () => {
  const { as } = await world(["gm", "runner"], { gms: ["gm"], activeGM: null });
  await assert.rejects(as("runner").request({ action: "sync" }), /No active GM/);
});
test("run hook events travel encrypted from the authority only, and fire on the receiving client", async () => {
  const users = ["gm", "runner"].map(id => ({ id, isGM: id === "gm", active: true, flags: {},
    getFlag: (_scope, key) => users.find(u => u.id === id).flags[key],
    async setFlag(_scope, key, data) { this.flags[key] = data; } }));
  users.get = id => users.find(u => u.id === id);
  const packets = [], fired = [];
  globalThis.game = { users, user: users[0], socket: { on() {}, emit(_c, p) { packets.push(p); } }, settings: { get: () => false } };
  globalThis.Hooks = { callAll: (name, payload) => fired.push({ name, payload }) };
  const services = {};
  for (const user of users) {
    game.user = user;
    services[user.id] = new SocketService();
    await services[user.id].initialize(async () => {}, async () => {});
  }
  const events = [{ hook: "cprNetArchitectNci.runEnded", payload: { sessionId: "SECRET-RUN" } }];
  game.user = users[0];
  await services.gm.hooks(users[1], events);
  const packet = packets.pop();
  assert.ok(!JSON.stringify(packet).includes("SECRET-RUN"));
  game.user = users[1];
  await services.runner.receive(packet);
  assert.deepEqual(fired, [{ name: "cprNetArchitectNci.runEnded", payload: { sessionId: "SECRET-RUN" } }]);
  await services.runner.send("gm", { kind: "hooks", events });
  game.user = users[0];
  await assert.rejects(services.gm.receive(packets.pop()), /authority/);
  assert.equal(fired.length, 1);
});
