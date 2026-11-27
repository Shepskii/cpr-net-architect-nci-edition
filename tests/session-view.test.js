import test from "node:test";
import assert from "node:assert/strict";
import { showSessionView } from "../scripts/apps/session-view.js";

const settings = { openGM: true, openRunner: true, openObserver: true, promptObservers: true, rememberPosition: false };
globalThis.game = { settings: { get: (_id, key) => settings[key] }, user: { id: "pat", isGM: false }, world: { id: "w" } };

/** A window that records how it was shown and closed, as Foundry's would. */
function fakeWindow(rendered = true) {
  return {
    rendered,
    renders: 0,
    closes: 0,
    render() { this.rendered = true; this.renders++; },
    async close() { this.rendered = false; this.closes++; }
  };
}
function runtimeFor(isGM, view) {
  game.user.isGM = isGM;
  const runApp = fakeWindow();
  runApp.close = async function () { this.rendered = false; this.closes++; runtime.locallyClosed = true; };
  const runtime = { view, runApp, combatApp: fakeWindow(), locallyClosed: false, manualOpen: false };
  return runtime;
}
const view = (role, revision = 1) => ({ id: "run", revision, role, status: "active" });

test("a player's Live NETRUN and NET Combat windows close when the run ends", async () => {
  const runtime = runtimeFor(false, view("runner"));
  await showSessionView(runtime, null, false);
  assert.equal(runtime.runApp.closes, 1);
  assert.equal(runtime.combatApp.closes, 1);
  assert.equal(runtime.view, null);
});

test("an observer's windows close when the run ends too", async () => {
  const runtime = runtimeFor(false, view("observer"));
  await showSessionView(runtime, null, false);
  assert.equal(runtime.runApp.closes, 1);
  assert.equal(runtime.combatApp.closes, 1);
});

test("a runner's windows close when they jack out and become an observer", async () => {
  const runtime = runtimeFor(false, view("runner", 1));
  await showSessionView(runtime, view("observer", 2), false);
  assert.equal(runtime.runApp.closes, 1);
  assert.equal(runtime.combatApp.closes, 1);
  assert.equal(runtime.runApp.renders, 0, "the observer feed doesn't pop back open");
});

test("the GM's windows never close by themselves", async () => {
  const runtime = runtimeFor(true, view("gm"));
  await showSessionView(runtime, null, false);
  assert.equal(runtime.runApp.closes, 0);
  assert.equal(runtime.combatApp.closes, 0);
  assert.equal(runtime.runApp.renders, 1, "the GM sees the run has ended");
});

test("a runner's windows stay open while the run goes on", async () => {
  const runtime = runtimeFor(false, view("runner", 1));
  await showSessionView(runtime, view("runner", 2), false);
  assert.equal(runtime.runApp.closes, 0);
  assert.equal(runtime.combatApp.closes, 0);
  assert.equal(runtime.runApp.renders, 1);
});

test("a window closed at run end opens again for the next run, and from the scene control", async () => {
  const runtime = runtimeFor(false, view("runner"));
  await showSessionView(runtime, null, false);
  await showSessionView(runtime, { ...view("runner"), id: "next" }, true);
  assert.equal(runtime.runApp.renders, 1);
  runtime.runApp.rendered = false;
  runtime.locallyClosed = false;
  runtime.manualOpen = true; // the scene control's rejoin
  await showSessionView(runtime, { ...view("runner", 2), id: "next" }, true);
  assert.equal(runtime.runApp.renders, 2);
});

test("windows that aren't open aren't closed", async () => {
  const runtime = runtimeFor(false, view("runner"));
  runtime.runApp.rendered = false;
  runtime.combatApp = undefined;
  await showSessionView(runtime, null, false);
  assert.equal(runtime.runApp.closes, 0);
});
