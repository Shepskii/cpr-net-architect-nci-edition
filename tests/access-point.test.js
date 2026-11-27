import test from "node:test";
import assert from "node:assert/strict";
import { jackInRefusal, revealedBySceneTools, revealedAccessPointAt } from "../scripts/services/access-point-rules.js";
import { ID } from "../scripts/constants.js";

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

test("A negative reach is not anywhere: it is clamped to 0 squares, so only standing on the access point counts", () => {
  const check = runner => jackInRefusal({ runner, accessPoint: at(0, 0), grid, reach: -2, runActive: false });
  assert.match(check(at(5000, 3000)), /within 0 units/);
  assert.match(check(at(100, 0)), /within 0 units/, "not even the next square");
  assert.equal(check(at(0, 0)), null, "standing on the access point");
});

test("Jack in is refused while a NETRUN is already active, and each check gives its own reason in order", () => {
  const input = { runner: at(100, 0), accessPoint: at(0, 0), grid, reach: 2, runActive: true };
  assert.match(jackInRefusal(input), /already active/);
  assert.match(jackInRefusal({ ...input, runner: at(400, 0) }), /within 2 units/, "reach is reported before the active run");
  assert.match(jackInRefusal({ ...input, runner: null }), /Select your Netrunner/, "the Netrunner is reported first");
});

// Scene Tools' access point flag, as its 0.8.10 model.js keeps it (the world runs 1.0.1: see revealedBySceneTools).
const sceneTools = (discovery, extra = {}) => ({ hidden: true, flags: { "pneuma-scenetools": { accessPoint: true, discovery, ...extra } } });
const pat = { id: "pat", isGM: false }, sam = { id: "sam", isGM: false };

test("Scene Tools reveals a hidden access point to the users in its audience, or to everyone when public", () => {
  assert.equal(revealedBySceneTools(sceneTools({ revealed: true, public: false, users: ["pat"] }), pat), true);
  assert.equal(revealedBySceneTools(sceneTools({ revealed: true, public: false, users: ["pat"] }), sam), false, "revealed to someone else");
  assert.equal(revealedBySceneTools(sceneTools({ revealed: true, public: true, users: [] }), sam), true, "revealed to everyone");
  assert.equal(revealedBySceneTools(sceneTools({ revealed: false, public: true, users: ["pat"] }), pat), false, "not revealed yet");
});

test("Anything but a clear reveal counts as not revealed", () => {
  assert.equal(revealedBySceneTools({ hidden: true, flags: {} }, pat), false, "no Scene Tools flag");
  assert.equal(revealedBySceneTools(sceneTools({ revealed: true, users: ["pat"] }, { accessPoint: false }), pat), false, "not a Scene Tools access point");
  assert.equal(revealedBySceneTools(sceneTools(undefined), pat), false, "no discovery");
  assert.equal(revealedBySceneTools(sceneTools({ revealed: "yes", users: ["pat"] }), pat), false, "revealed must be true");
  assert.equal(revealedBySceneTools(sceneTools({ revealed: true, users: "pat" }), pat), false, "users must be a list");
  assert.equal(revealedBySceneTools(sceneTools({ revealed: true, users: ["pat"] }), null), false, "no user");
  assert.equal(revealedBySceneTools(null, pat), false, "no token");
});

test("A right-click finds the revealed hidden access point under the pointer, and nothing else", () => {
  const scene = { id: "scene", grid: { size: 100, distance: 2 } };
  const token = (id, x, y, extra = {}) => {
    const revealed = sceneTools({ revealed: true, public: false, users: ["pat"] });
    return { id, parent: scene, x, y, width: 1, height: 1, ...revealed, ...extra,
      flags: { ...revealed.flags, [ID]: { architectureId: "arch" }, ...extra.flags } };
  };
  const terminal = token("terminal", 200, 100, { width: 2 });
  const at = (x, y, tokens = [terminal], user = pat) => revealedAccessPointAt(tokens, { x, y }, user)?.id ?? null;
  assert.equal(at(250, 150), "terminal");
  assert.equal(at(399, 199), "terminal", "anywhere on a 2x1 token");
  assert.equal(at(400, 150), null, "just past its edge");
  assert.equal(at(150, 150), null, "beside it");
  assert.equal(at(250, 150, [terminal], sam), null, "revealed to someone else");
  assert.equal(at(250, 150, [token("plain", 200, 100, { flags: { [ID]: {} } })]), null, "not linked to an architecture");
  assert.equal(at(250, 150, [token("seen", 200, 100, { hidden: false })]), null, "a visible token right-clicks itself");
  assert.equal(at(250, 150, [token("secret", 200, 100, sceneTools({ revealed: false, users: ["pat"] }))]), null, "not revealed");
  const above = token("above", 300, 100);
  assert.equal(at(350, 150, [terminal, above]), "above", "the topmost of overlapping access points");
});
