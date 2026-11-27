import test from "node:test";
import assert from "node:assert/strict";
import { makeArchitecture, makeNode, validateArchitecture } from "../scripts/services/import-export-service.js";
import { planScene, backgroundWindow, KEEP_BACKGROUND } from "../scripts/scene/net-scene.js";
import { TYPES } from "../scripts/constants.js";

// Three nodes laid out as an L in the graph: B is 270 right of A, C is 180 below A.
function architecture() {
  const a = makeArchitecture("Arasaka Subnet");
  const [entry] = a.nodes;
  Object.assign(entry, { x: 60, y: 60 });
  const b = Object.assign(makeNode("password", 330, 60), { name: "Front Door", color: "#22aa88" });
  const c = Object.assign(makeNode("file", 60, 240), { name: "Payroll" });
  a.nodes.push(b, c);
  a.edges = [{ id: "e1", from: entry.id, to: b.id }, { id: "e2", from: entry.id, to: c.id }];
  return a;
}
const centre = entry => ({ x: entry.x + entry.width / 2, y: entry.y + entry.height / 2 });
const byNode = (plan, id) => plan.nodes.find(n => n.nodeId === id);

test("scene plan places each node where it sits in the graph", () => {
  const a = architecture();
  const [entry, b, c] = a.nodes.map(n => centre(byNode(planScene(a), n.id)));
  assert.equal(b.y, entry.y, "B stays level with the entry");
  assert.ok(b.x > entry.x, "B stays to the right of the entry");
  assert.equal(c.x, entry.x, "C stays in line with the entry");
  assert.ok(c.y > entry.y, "C stays below the entry");
  assert.equal((b.x - entry.x) / (c.y - entry.y), 270 / 180, "graph distances keep their proportions");
});

test("scene size fits every node with room around it, wherever the graph puts them", () => {
  const a = architecture();
  Object.assign(a.nodes[1], { x: -900, y: -400 });
  Object.assign(a.nodes[2], { x: 2400, y: 1700 });
  const plan = planScene(a);
  for (const n of plan.nodes) {
    assert.ok(n.x > 0 && n.y > 0, `${n.nodeId} starts inside the scene`);
    assert.ok(n.x + n.width < plan.width && n.y + n.height < plan.height, `${n.nodeId} ends inside the scene`);
  }
  const small = planScene(architecture());
  assert.ok(small.width < plan.width && small.height < plan.height, "a tighter graph gets a smaller scene");
});

test("scene plan draws one line per edge, from node to node", () => {
  const a = architecture();
  const plan = planScene(a);
  assert.deepEqual(plan.lines.map(l => l.edgeId), ["e1", "e2"]);
  for (const line of plan.lines) {
    const edge = a.edges.find(e => e.id === line.edgeId);
    assert.deepEqual(line.from, centre(byNode(plan, edge.from)));
    assert.deepEqual(line.to, centre(byNode(plan, edge.to)));
  }
  a.edges.pop();
  assert.equal(planScene(a).lines.length, 1, "a removed edge loses its line");
});

test("without art, each node is one labelled drawing showing its type, name and colour", () => {
  const a = architecture();
  const plan = planScene(a);
  assert.deepEqual(plan.nodes.map(n => n.nodeId), a.nodes.map(n => n.id), "one entry per node");
  const door = byNode(plan, a.nodes[1].id);
  assert.equal(door.image, null, "no art: drawn, not a tile");
  assert.deepEqual(door.label, { type: "password", name: "Front Door", icon: "◈" });
  assert.equal(door.color, "#22aa88");
  assert.equal(byNode(plan, a.nodes[2].id).color, "#ff3653", "a node with no colour gets the NET accent");
});

test("planning again after editing the graph matches the new graph", () => {
  const a = architecture();
  const before = planScene(a);
  const [entry, door, payroll] = a.nodes;
  // Move the door further right, drop payroll (and its edge), add a vault behind the door.
  door.x += 270;
  a.nodes = a.nodes.filter(n => n !== payroll);
  a.edges = a.edges.filter(e => e.to !== payroll.id);
  const vault = Object.assign(makeNode("data", door.x, 240), { name: "Vault" });
  a.nodes.push(vault);
  a.edges.push({ id: "e3", from: door.id, to: vault.id });
  const after = planScene(a);
  assert.deepEqual(after.nodes.map(n => n.label.name), ["Access Point", "Front Door", "Vault"]);
  assert.deepEqual(after.lines.map(l => l.edgeId), ["e1", "e3"]);
  const moved = centre(byNode(after, door.id)).x - centre(byNode(after, entry.id)).x;
  const was = centre(byNode(before, door.id)).x - centre(byNode(before, entry.id)).x;
  assert.equal(moved, was * 2, "the door is twice as far from the entry");
  assert.equal(centre(byNode(after, vault.id)).x, centre(byNode(after, door.id)).x, "the vault sits under the door");
});

test("the scene colour is plain and dark, and with no background chosen the plan leaves the scene's image alone", () => {
  assert.deepEqual(planScene(architecture()).background, { image: undefined, color: "#05070b" });
});

// Art: file lists as Foundry's file browser gives them (paths, URL-encoded).
const ART = "worlds/night-city/net%20art";
const art = (...names) => names.map(name => `${ART}/${name}`);
const noRandom = () => assert.fail("nothing to pick at random");

test("a node becomes a tile when an image's file name starts with its type", () => {
  const a = architecture();
  for (const type of TYPES) a.nodes.push(Object.assign(makeNode(type, 60, 600), { name: type }));
  const tiles = art(...TYPES.map(type => `${type}${type === "blackice" ? "-2.png" : ".webp"}`), "README.txt");
  const plan = planScene(a, { tiles, random: noRandom });
  for (const type of TYPES) {
    const node = a.nodes.findLast(n => n.type === type);
    assert.equal(byNode(plan, node.id).image, `${ART}/${type}${type === "blackice" ? "-2.png" : ".webp"}`, type);
  }
});

test("with several images for a type, each node gets one at random, and the plan says what to store", () => {
  const a = architecture();
  const ice = [makeNode("blackice", 60, 600), makeNode("blackice", 330, 600)];
  a.nodes.push(...ice);
  const tiles = art("blackice-1.png", "blackice-2.png", "blackice-3.png", "password.webp");
  const rolls = [0.5, 0.9];
  const plan = planScene(a, { tiles, random: () => rolls.shift() });
  assert.deepEqual(ice.map(n => byNode(plan, n.id).image), [`${ART}/blackice-2.png`, `${ART}/blackice-3.png`]);
  assert.deepEqual(plan.picks, {
    [a.nodes[1].id]: `${ART}/password.webp`,
    [ice[0].id]: `${ART}/blackice-2.png`,
    [ice[1].id]: `${ART}/blackice-3.png`
  }, "new picks, to store on the nodes");
});

test("a stored pick is kept on rebuild while it's still in the folder and still fits the type", () => {
  const a = architecture();
  const [, door, payroll] = a.nodes;
  const tiles = art("password-1.png", "password-2.png", "file-1.png", "file-2.png", "control.png");
  door.artPick = `${ART}/password-2.png`;
  payroll.artPick = `${ART}/file-9.png`;
  const kept = planScene(a, { tiles, random: () => 0 });
  assert.equal(byNode(kept, door.id).image, `${ART}/password-2.png`, "kept, not re-rolled");
  assert.equal(byNode(kept, payroll.id).image, `${ART}/file-1.png`, "a pick that left the folder is picked again");
  assert.deepEqual(kept.picks, { [payroll.id]: `${ART}/file-1.png` }, "only new picks need storing");
  payroll.artPick = kept.picks[payroll.id];
  door.type = "control";
  const retyped = planScene(a, { tiles, random: noRandom });
  assert.equal(byNode(retyped, door.id).image, `${ART}/control.png`, "a node whose type changed gets art for its new type");
});

test("an image chosen in the editor overrides the pick, whatever its name, while it's in the folder", () => {
  const a = architecture();
  const [entry, door] = a.nodes;
  const tiles = art("password-1.png", "password-2.png", "vault%20door.jpg");
  door.artChoice = `${ART}/vault%20door.jpg`;
  entry.artChoice = `${ART}/vault%20door.jpg`;
  const plan = planScene(a, { tiles, random: noRandom });
  assert.equal(byNode(plan, door.id).image, `${ART}/vault%20door.jpg`);
  assert.equal(byNode(plan, entry.id).image, `${ART}/vault%20door.jpg`, "even for a type with no art of its own");
  assert.deepEqual(plan.picks, {}, "a chosen image needs no pick");
  door.artChoice = `${ART}/deleted.png`;
  assert.equal(byNode(planScene(a, { tiles, random: () => 0 }), door.id).image, `${ART}/password-1.png`, "a choice that left the folder falls back to a pick");
});

test("a node stays a drawing when no image fits its type, or there's no art folder", () => {
  const a = architecture();
  const [, door, payroll] = a.nodes;
  const plan = planScene(a, { tiles: art("password-notes.txt", "password_png", "data.png", "my-password.png"), random: noRandom });
  assert.deepEqual(plan.nodes.map(n => n.image), [null, null, null], "only images whose name starts with the type count");
  door.artChoice = `${ART}/password.png`;
  payroll.artPick = `${ART}/file.png`;
  const none = planScene(a, { tiles: [], random: noRandom });
  assert.deepEqual(none.nodes.map(n => n.image), [null, null, null], "no folder: every node is drawn");
  assert.deepEqual(none.picks, {});
});

test("the chosen background covers the scene while it's in the backgrounds folder", () => {
  const backgrounds = art("grid.webp", "red%20rain.jpg");
  const plan = planScene(architecture(), { backgrounds, background: `${ART}/red%20rain.jpg` });
  assert.deepEqual(plan.background, { image: `${ART}/red%20rain.jpg`, color: "#05070b" });
  assert.equal(planScene(architecture(), { backgrounds, background: null }).background.image, null, "None keeps it plain and dark");
  assert.equal(planScene(architecture(), { backgrounds, background: `${ART}/gone.webp` }).background.image, undefined, "a background that left the folder leaves the scene's image alone");
});

test("the build window offers None and the folder's backgrounds, with the stored choice selected while it's in the folder", () => {
  const backgrounds = art("grid.webp", "red%20rain.jpg");
  const first = backgroundWindow({ backgrounds, stored: `${ART}/red%20rain.jpg`, rebuild: false });
  assert.deepEqual(first.choices, [["", "None (plain dark)"], [`${ART}/grid.webp`, "grid.webp"], [`${ART}/red%20rain.jpg`, "red rain.jpg"]]);
  assert.equal(first.selected, `${ART}/red%20rain.jpg`);
  assert.equal(backgroundWindow({ backgrounds, stored: "", rebuild: false }).selected, "", "a first build with nothing stored starts on None");
});

test("a rebuild's window also offers to keep the scene's background, selected unless the stored choice is in the folder", () => {
  const backgrounds = art("grid.webp");
  const kept = backgroundWindow({ backgrounds, stored: `${ART}/gone.webp`, rebuild: true });
  assert.deepEqual(kept.choices[0], [KEEP_BACKGROUND, "Keep the scene's current background"]);
  assert.equal(kept.selected, KEEP_BACKGROUND, "a stored choice that left the folder keeps what the scene has");
  assert.equal(backgroundWindow({ backgrounds, stored: "", rebuild: true }).selected, KEEP_BACKGROUND, "nothing stored: a background set by hand stays");
  assert.equal(backgroundWindow({ backgrounds, stored: `${ART}/grid.webp`, rebuild: true }).selected, `${ART}/grid.webp`);
});

test("art picks, choices and the background choice are kept when the architecture is saved", () => {
  const a = architecture();
  const [entry, door, payroll] = a.nodes;
  door.artPick = `${ART}/password-2.png`;
  payroll.artChoice = `${ART}/vault%20door.jpg`;
  a.sceneBackground = `${ART}/red%20rain.jpg`;
  entry.artChoice = "javascript:alert(1)";
  const saved = validateArchitecture(a);
  assert.equal(saved.nodes[1].artPick, `${ART}/password-2.png`);
  assert.equal(saved.nodes[2].artChoice, `${ART}/vault%20door.jpg`);
  assert.equal(saved.sceneBackground, `${ART}/red%20rain.jpg`);
  assert.equal(saved.nodes[0].artChoice, "", "a script URL is no image");
  const fresh = validateArchitecture(architecture());
  assert.deepEqual([fresh.nodes[0].artPick, fresh.nodes[0].artChoice, fresh.sceneBackground], ["", "", ""], "nothing picked or chosen yet");
});

test("a line stops at the edge of a tile, so it never crosses the art", () => {
  // Foundry draws drawings over tiles, so a line to a tile's centre would cut across its image.
  const a = architecture();
  const [entry, door, payroll] = a.nodes;
  const plan = planScene(a, { tiles: art("password.png"), random: noRandom });
  const tile = byNode(plan, door.id), drawn = byNode(plan, entry.id);
  const [toDoor, toPayroll] = plan.lines;
  assert.deepEqual(toDoor.from, centre(drawn), "a drawn node keeps its line to the centre");
  assert.deepEqual(toDoor.to, { x: tile.x, y: centre(tile).y }, "level with the tile, the line ends on its left edge");
  assert.deepEqual(toPayroll, { edgeId: "e2", from: centre(drawn), to: centre(byNode(plan, payroll.id)) }, "lines between drawings are unchanged");
});
