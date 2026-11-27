import test from "node:test";
import assert from "node:assert/strict";
import { makeArchitecture, makeNode } from "../scripts/services/import-export-service.js";
import { planScene } from "../scripts/scene/net-scene.js";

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

test("the scene background is plain and dark", () => {
  assert.deepEqual(planScene(architecture()).background, { image: null, color: "#05070b" });
});
