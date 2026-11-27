import test from "node:test";
import assert from "node:assert/strict";
import { makeArchitecture, makeNode, validateArchitecture } from "../scripts/services/import-export-service.js";
import { dress, artChoices } from "../scripts/services/art-rules.js";
import { renderGraph } from "../scripts/graph/graph-renderer.js";
import { getVisibleSessionStateForUser } from "../scripts/services/permission-service.js";
import { TYPES } from "../scripts/constants.js";

// Three nodes: the entry (access), a password and a file.
function architecture() {
  const a = makeArchitecture("Arasaka Subnet");
  const b = Object.assign(makeNode("password", 330, 60), { name: "Front Door" });
  const c = Object.assign(makeNode("file", 60, 240), { name: "Payroll" });
  a.nodes.push(b, c);
  a.edges = [{ id: "e1", from: a.nodes[0].id, to: b.id }, { id: "e2", from: a.nodes[0].id, to: c.id }];
  return a;
}
// File lists as Foundry's file browser gives them (paths, URL-encoded).
const ART = "worlds/night-city/net%20art";
const art = (...names) => names.map(name => `${ART}/${name}`);
const noRandom = () => assert.fail("nothing to pick at random");
const artOf = (dressed, id) => dressed.architecture.nodes.find(n => n.id === id).art;

test("a node shows an image whose file name starts with its type", () => {
  const a = architecture();
  for (const type of TYPES) a.nodes.push(Object.assign(makeNode(type, 60, 600), { name: type }));
  const file = type => `${type}${type === "blackice" ? "-2.png" : ".webp"}`;
  const dressed = dress(a, { tiles: art(...TYPES.map(file), "README.txt"), random: noRandom });
  for (const type of TYPES) assert.equal(artOf(dressed, a.nodes.findLast(n => n.type === type).id), `${ART}/${file(type)}`, type);
});

test("with several images for a type, each node gets one at random, and dress says which picks to store", () => {
  const a = architecture();
  const ice = [makeNode("blackice", 60, 600), makeNode("blackice", 330, 600)];
  a.nodes.push(...ice);
  const rolls = [0.5, 0.9];
  const dressed = dress(a, { tiles: art("blackice-1.png", "blackice-2.png", "blackice-3.png", "password.webp"), random: () => rolls.shift() });
  assert.deepEqual(ice.map(n => artOf(dressed, n.id)), [`${ART}/blackice-2.png`, `${ART}/blackice-3.png`]);
  assert.deepEqual(dressed.picks, {
    [a.nodes[1].id]: `${ART}/password.webp`,
    [ice[0].id]: `${ART}/blackice-2.png`,
    [ice[1].id]: `${ART}/blackice-3.png`
  }, "new picks, to store on the nodes");
  assert.equal(a.nodes[1].artPick, "", "the architecture given is left alone");
});

test("a stored pick is kept while it's still in the folder and still fits the type", () => {
  const a = architecture();
  const [, door, payroll] = a.nodes;
  const tiles = art("password-1.png", "password-2.png", "file-1.png", "file-2.png", "control.png");
  door.artPick = `${ART}/password-2.png`;
  payroll.artPick = `${ART}/file-9.png`;
  const kept = dress(a, { tiles, random: () => 0 });
  assert.equal(artOf(kept, door.id), `${ART}/password-2.png`, "kept, not re-rolled");
  assert.equal(artOf(kept, payroll.id), `${ART}/file-1.png`, "a pick that left the folder is picked again");
  assert.deepEqual(kept.picks, { [payroll.id]: `${ART}/file-1.png` }, "only new picks need storing");
  payroll.artPick = kept.picks[payroll.id];
  assert.deepEqual(dress(a, { tiles, random: noRandom }).picks, {}, "once stored, nothing is picked again");
  door.type = "control";
  assert.equal(artOf(dress(a, { tiles, random: noRandom }), door.id), `${ART}/control.png`, "a node whose type changed gets art for its new type");
});

test("an image chosen in the editor overrides the pick, whatever its name, while it's in the folder", () => {
  const a = architecture();
  const [entry, door] = a.nodes;
  const tiles = art("password-1.png", "password-2.png", "vault%20door.jpg");
  door.artChoice = `${ART}/vault%20door.jpg`;
  entry.artChoice = `${ART}/vault%20door.jpg`;
  const dressed = dress(a, { tiles, random: noRandom });
  assert.equal(artOf(dressed, door.id), `${ART}/vault%20door.jpg`);
  assert.equal(artOf(dressed, entry.id), `${ART}/vault%20door.jpg`, "even for a type with no art of its own");
  assert.deepEqual(dressed.picks, {}, "a chosen image needs no pick");
  door.artChoice = `${ART}/deleted.png`;
  assert.equal(artOf(dress(a, { tiles, random: () => 0 }), door.id), `${ART}/password-1.png`, "a choice that left the folder falls back to a pick");
});

test("a node has no art when no image fits its type, or there's no art folder", () => {
  const a = architecture();
  const [, door, payroll] = a.nodes;
  const some = dress(a, { tiles: art("password-notes.txt", "password_png", "data.png", "my-password.png"), random: noRandom });
  assert.deepEqual(some.architecture.nodes.map(n => n.art), ["", "", ""], "only images whose name starts with the type count");
  door.artChoice = `${ART}/password.png`;
  payroll.artPick = `${ART}/file.png`;
  const none = dress(a, { random: noRandom });
  assert.deepEqual(none.architecture.nodes.map(n => n.art), ["", "", ""], "no folder: no art, whatever is stored");
  assert.deepEqual(none.picks, {});
});

test("the chosen background shows while it's in the backgrounds folder", () => {
  const backgrounds = art("grid.webp", "red%20rain.jpg");
  const a = architecture();
  assert.equal(dress(a, { backgrounds }).architecture.backgroundArt, "", "None: today's plain look");
  a.background = `${ART}/red%20rain.jpg`;
  assert.equal(dress(a, { backgrounds }).architecture.backgroundArt, `${ART}/red%20rain.jpg`);
  a.background = `${ART}/gone.webp`;
  assert.equal(dress(a, { backgrounds }).architecture.backgroundArt, "", "a background that left the folder shows nothing");
});

test("art picks, choices and the background are kept when the architecture is saved, and never as a script URL", () => {
  const a = architecture();
  const [entry, door, payroll] = a.nodes;
  door.artPick = `${ART}/password-2.png`;
  payroll.artChoice = `${ART}/vault%20door.jpg`;
  a.background = `${ART}/red%20rain.jpg`;
  entry.artChoice = "javascript:alert(1)";
  const saved = validateArchitecture(a);
  assert.equal(saved.nodes[1].artPick, `${ART}/password-2.png`);
  assert.equal(saved.nodes[2].artChoice, `${ART}/vault%20door.jpg`);
  assert.equal(saved.background, `${ART}/red%20rain.jpg`);
  assert.equal(saved.nodes[0].artChoice, "", "a script URL is no image");
  const fresh = validateArchitecture(architecture());
  assert.deepEqual([fresh.nodes[0].artPick, fresh.nodes[0].artChoice, fresh.background], ["", "", ""], "nothing picked or chosen yet");
  assert.ok(!("sceneBackground" in saved));
  const older = Object.assign(architecture(), { sceneBackground: `${ART}/grid.webp` });
  assert.equal(validateArchitecture(older).background, `${ART}/grid.webp`, "a choice saved by the NET scene build carries over");
  const resaved = validateArchitecture(dress(saved, { tiles: [`${ART}/password-2.png`], backgrounds: [`${ART}/red%20rain.jpg`] }).architecture);
  assert.ok(!("art" in resaved.nodes[1]) && !("backgroundArt" in resaved), "what's drawn is never saved");
});

// The map, as renderGraph draws it in the editor and the Live NETRUN window.
const card = (html, id) => html.match(new RegExp(`<button[^>]*data-node="${id}"[\\s\\S]*?</button>`))[0];

test("a node with art shows its image filling its card, under its type, name and status", () => {
  const a = architecture();
  const door = a.nodes[1];
  const html = renderGraph(dress(a, { tiles: art("password.webp") }).architecture);
  const drawn = card(html, door.id);
  assert.match(drawn, /class="neta-node has-art /);
  assert.match(drawn, new RegExp(`<img class="neta-node-art" src="${ART}/password.webp" alt="">`));
  assert.ok(drawn.indexOf("neta-node-art") < drawn.indexOf("neta-node-type"), "the image sits behind the text");
  assert.match(drawn, /<span class="neta-node-band"><span class="neta-node-type">[\s\S]*<span class="neta-node-meta">[^<]*<\/span><\/span>/, "type, name and status on one dark band");
  for (const text of ["password", "Front Door", "BACKDOOR / DV 8"]) assert.ok(drawn.includes(text), text);
});

test("a node without art looks as it does today", () => {
  const a = architecture();
  const html = renderGraph(dress(a, { tiles: art("password.webp") }).architecture);
  assert.equal(card(html, a.nodes[2].id), card(renderGraph(a), a.nodes[2].id));
  assert.equal(renderGraph(dress(a).architecture), renderGraph(a), "no folders: the whole map as today");
});

test("an unknown node shows no art, even if its view carried some", () => {
  const html = renderGraph({ nodes: [{ id: "n1", x: 0, y: 0, unknown: true, art: `${ART}/password.webp` }], edges: [] });
  assert.ok(!html.includes("password.webp"));
  assert.match(card(html, "n1"), /UNKNOWN/);
});

test("the background shows behind the map", () => {
  const a = architecture();
  a.background = `${ART}/red%20rain.jpg`;
  const html = renderGraph(dress(a, { backgrounds: [a.background] }).architecture);
  const back = html.indexOf(`<img class="neta-map-background" src="${ART}/red%20rain.jpg" alt="">`);
  assert.ok(back > 0, "drawn");
  assert.ok(back < html.indexOf("neta-world"), "behind the nodes and lines");
});

test("art paths are escaped in the map", () => {
  const html = renderGraph({ backgroundArt: 'bg/"x.png', nodes: [{ id: "n1", type: "file", name: "F", x: 0, y: 0, art: 'a/"><script>.png' }], edges: [] });
  assert.ok(!html.includes("<script>") && !html.includes('"x.png'));
});

// A player's view of a run on the dressed architecture. Pat stands on the entry, which is the only node found;
// the door is next to it (a frontier), and the payroll file is always visible but not found.
function run() {
  const a = architecture();
  const [entry, , payroll] = a.nodes;
  payroll.alwaysVisible = true;
  a.edges = [a.edges[0]];
  a.background = `${ART}/red%20rain.jpg`;
  const tiles = art("access.png", "password.webp", "file.jpg");
  return {
    id: "run1", revision: 1, status: "active",
    architecture: dress(a, { tiles, backgrounds: [a.background], random: () => 0 }).architecture,
    runner: { userId: "pat", actorUuid: "Actor.pat", profile: { name: "Ghost", programs: [], decks: [] } },
    observers: ["obs"],
    currentNodeId: entry.id, previousNodeId: null,
    discoveredNodeIds: [entry.id], clearedNodeIds: [], failedNodeIds: [], compromisedNodeIds: [],
    iceStates: {}, actions: { used: 0, max: 3 }, combat: null, event: null, log: []
  };
}
const pat = { id: "pat", isGM: false }, obs = { id: "obs", isGM: false }, gmUser = { id: "gm", isGM: true };

test("a player's view carries art only for the nodes they've discovered", () => {
  const s = run();
  const [entry, door, payroll] = s.architecture.nodes;
  for (const user of [pat, obs]) {
    const view = getVisibleSessionStateForUser(s, user), byId = id => view.architecture.nodes.find(n => n.id === id);
    assert.equal(byId(entry.id).art, `${ART}/access.png`, "discovered: its art");
    assert.ok(byId(door.id).unknown && !("art" in byId(door.id)), "a frontier node: none");
    assert.ok(byId(payroll.id).remote && !("art" in byId(payroll.id)), "always visible but not found: none");
    const sent = JSON.stringify(view);
    for (const path of ["password.webp", "file.jpg"]) assert.ok(!sent.includes(path), `no path to ${path}`);
    assert.ok(!/artPick|artChoice/.test(sent), "nor the stored picks and choices");
  }
  s.discoveredNodeIds.push(door.id);
  assert.equal(getVisibleSessionStateForUser(s, pat).architecture.nodes.find(n => n.id === door.id).art, `${ART}/password.webp`, "found: its art arrives");
});

test("everyone viewing the run sees its background, and the GM sees every node's art", () => {
  const s = run();
  for (const user of [pat, obs, gmUser]) assert.equal(getVisibleSessionStateForUser(s, user).architecture.backgroundArt, `${ART}/red%20rain.jpg`);
  assert.deepEqual(getVisibleSessionStateForUser(s, gmUser).architecture.nodes.map(n => n.art), [`${ART}/access.png`, `${ART}/password.webp`, `${ART}/file.jpg`]);
});

test("the editor's image lists: the first entry, then the folder's images by name, and a choice that left the folder marked", () => {
  const files = art("grid.webp", "red%20rain.jpg");
  assert.deepEqual(artChoices(files, "", "None (plain dark)"), [["", "None (plain dark)"], [`${ART}/grid.webp`, "grid.webp"], [`${ART}/red%20rain.jpg`, "red rain.jpg"]]);
  assert.deepEqual(artChoices(files, `${ART}/gone.webp`, "By type").slice(0, 2), [["", "By type"], [`${ART}/gone.webp`, "gone.webp (not in the folder)"]]);
  assert.equal(artChoices(files, `${ART}/grid.webp`, "None").length, 3, "a choice in the folder is listed once");
});

test("animated tiles: a .webm or .mp4 whose name starts with the type is a node's art, like an image", () => {
  const a = architecture();
  const [, door, payroll] = a.nodes;
  const dressed = dress(a, { tiles: art("Password.webm", "File.mp4", "notes.txt"), random: noRandom });
  assert.equal(artOf(dressed, door.id), `${ART}/Password.webm`);
  assert.equal(artOf(dressed, payroll.id), `${ART}/File.mp4`);
});

test("an access node also takes art named for the Cyberpunk RED system's Root, when it has none of its own", () => {
  const a = architecture();
  const entry = a.nodes[0];
  assert.equal(artOf(dress(a, { tiles: art("Root.webp"), random: noRandom }), entry.id), `${ART}/Root.webp`);
  const own = architecture();
  assert.equal(artOf(dress(own, { tiles: art("Root.webp", "access.png"), random: noRandom }), own.nodes[0].id), `${ART}/access.png`, "its own art comes first");
  const other = architecture();
  assert.equal(artOf(dress(other, { tiles: art("Root.webp"), random: noRandom }), other.nodes[1].id), "", "only the access node");
});

test("a video tile plays muted and looping in its card", () => {
  const a = architecture();
  const door = a.nodes[1];
  const drawn = card(renderGraph(dress(a, { tiles: art("Password.webm") }).architecture), door.id);
  assert.match(drawn, new RegExp(`<video class="neta-node-art" src="${ART}/Password.webm" autoplay loop muted playsinline disablepictureinpicture aria-hidden="true"></video>`));
  assert.ok(!drawn.includes("<img class=\"neta-node-art\""));
});
