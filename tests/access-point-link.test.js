import test from "node:test";
import assert from "node:assert/strict";
import { linkArchitecture } from "../scripts/apps/access-points.js";
import { ID } from "../scripts/constants.js";

/**
 * The GM's link dialog on a token. DialogV2.wait is faked as Foundry resolves it: a pressed button gives
 * its callback's result, or its action when that is null or undefined; closing the window gives null.
 */
function fixture({ linked = null, press, pick } = {}) {
  const flags = linked ? { [ID]: { architectureId: linked } } : {};
  const writes = [], notices = [];
  const token = { name: "Terminal", document: {
    getFlag: (scope, key) => flags[scope]?.[key],
    setFlag: async (scope, key, value) => { writes.push(["set", key, value]); },
    unsetFlag: async (scope, key) => { writes.push(["unset", key]); }
  } };
  const architectures = [{ id: "arasaka", name: "Arasaka Subnet" }, { id: "kiroshi", name: "Kiroshi Warehouse" }];
  globalThis.ui = { notifications: { info: m => notices.push(m), warn: m => notices.push(m) } };
  globalThis.canvas = { tokens: { hud: { object: null } } };
  globalThis.foundry = { applications: { api: { DialogV2: { wait: async config => {
    if (!press) return null;
    const button = config.buttons.find(b => b.action === press);
    assert.ok(button, `the dialog offers ${press}`);
    const target = { action: press, form: { elements: { architectureId: { value: pick ?? linked } } } };
    return (await button.callback?.(new Event("click"), target, {})) ?? button.action;
  } } } } };
  const runtime = { store: { list: () => structuredClone(architectures) } };
  return { run: () => linkArchitecture(runtime, token), writes, notices };
}

test("Cancel in the GM's link dialog changes nothing", async () => {
  for (const linked of [null, "arasaka"]) {
    const f = fixture({ linked, press: "cancel" });
    await f.run();
    assert.deepEqual(f.writes, [], linked ? "an access point keeps its link" : "a plain token stays plain");
    assert.deepEqual(f.notices, []);
  }
});

test("closing the GM's link dialog changes nothing", async () => {
  const f = fixture({ linked: "arasaka" });
  await f.run();
  assert.deepEqual(f.writes, []);
});

test("Link, Change and Remove in the GM's link dialog set or clear the token's architecture", async () => {
  const link = fixture({ press: "link", pick: "kiroshi" });
  await link.run();
  assert.deepEqual(link.writes, [["set", "architectureId", "kiroshi"]]);
  assert.match(link.notices[0], /access point to Kiroshi Warehouse/);

  const change = fixture({ linked: "arasaka", press: "link", pick: "kiroshi" });
  await change.run();
  assert.deepEqual(change.writes, [["set", "architectureId", "kiroshi"]]);

  const same = fixture({ linked: "arasaka", press: "link" });
  await same.run();
  assert.deepEqual(same.writes, [], "choosing the same architecture changes nothing");

  const remove = fixture({ linked: "arasaka", press: "remove" });
  await remove.run();
  assert.deepEqual(remove.writes, [["unset", "architectureId"]]);
  assert.match(remove.notices[0], /no longer an access point/);
});
