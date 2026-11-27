import test from "node:test";
import assert from "node:assert/strict";
import { jackInRefusal } from "../scripts/services/access-point-rules.js";

const grid = { size: 100, distance: 2 };
const at = (x, y, extra = {}) => ({ sceneId: "scene", x, y, width: 100, height: 100, ...extra });

test("Jack in needs a selected Netrunner", () => {
  assert.match(jackInRefusal({ runner: null, accessPoint: at(0, 0), grid, reach: 2, runActive: false }), /Select your Netrunner/);
});

test("Jack in needs the Netrunner within reach of the access point, measured in scene units", () => {
  const check = (runner, accessPoint = at(0, 0), reach = 2) => jackInRefusal({ runner, accessPoint, grid, reach, runActive: false });
  assert.equal(check(at(100, 0)), null, "the next square is 2 units away");
  assert.equal(check(at(100, 100)), null, "a diagonal neighbour counts as one square");
  assert.equal(check(at(0, 0)), null, "standing on the access point");
  assert.match(check(at(200, 0)), /within 2 units/, "two squares is 4 units");
  assert.equal(check(at(200, 0), at(0, 0), 4), null, "a longer reach allows it");
  assert.equal(check(at(200, 0), at(0, 0, { width: 200, height: 200 })), null, "next to a 2x2 access point");
  assert.match(check(at(300, 0), at(0, 0, { width: 200, height: 200 })), /within 2 units/, "a square away from a 2x2 access point");
});

test("Reach 0 means anywhere on the scene, but never another scene", () => {
  const check = (runner, reach) => jackInRefusal({ runner, accessPoint: at(0, 0), grid, reach, runActive: false });
  assert.equal(check(at(5000, 3000), 0), null);
  assert.match(check(at(100, 0, { sceneId: "elsewhere" }), 0), /same scene/);
  assert.match(check(at(100, 0, { sceneId: "elsewhere" }), 2), /same scene/);
});

test("Jack in is refused while a NETRUN is already active, and each check gives its own reason in order", () => {
  const input = { runner: at(100, 0), accessPoint: at(0, 0), grid, reach: 2, runActive: true };
  assert.match(jackInRefusal(input), /already active/);
  assert.match(jackInRefusal({ ...input, runner: at(400, 0) }), /within 2 units/, "reach is reported before the active run");
  assert.match(jackInRefusal({ ...input, runner: null }), /Select your Netrunner/, "the Netrunner is reported first");
});
