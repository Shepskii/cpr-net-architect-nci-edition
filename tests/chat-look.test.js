import test from "node:test";
import assert from "node:assert/strict";
import { ID } from "../scripts/constants.js";
import { registerChatLook, eventCard } from "../scripts/services/chat-look.js";

/** Just enough of an element: classes, attributes and descendants. */
function el(classes = "", children = [], attributes = {}) {
  const set = new Set(classes.split(" ").filter(Boolean));
  const node = {
    children,
    attributes: { ...attributes },
    classList: {
      contains: c => set.has(c),
      add: (...c) => c.forEach(x => set.add(x)),
      [Symbol.iterator]: () => set.values()
    },
    getAttribute: name => node.attributes[name] ?? null,
    setAttribute: (name, value) => { node.attributes[name] = String(value); },
    querySelectorAll: () => children.flatMap(c => [c, ...c.querySelectorAll()])
  };
  return node;
}
const hooks = {};
globalThis.Hooks = { on: (name, fn) => (hooks[name] ??= []).push(fn) };
const observers = [];
globalThis.MutationObserver = class {
  constructor(callback) { this.callback = callback; observers.push(this); }
  observe(root, options) { this.root = root; this.options = options; }
};
registerChatLook();
const render = (message, root) => hooks.renderChatMessage.forEach(fn => fn(message, [root]));

test("the fork's chat cards get Visual Tools' pneuma twins of their neta classes", () => {
  const text = el("neta-chat-text");
  const root = el("chat-message", [el("message-content", [el("neta-chat-line neta-chat-ok", [text])])]);
  render({ flags: { [ID]: { event: true } } }, root);
  const line = root.children[0].children[0];
  assert.ok(line.classList.contains("pneuma-chat-line"));
  assert.ok(line.classList.contains("pneuma-chat-ok"));
  assert.ok(line.classList.contains("neta-chat-line"), "the fork's own classes stay");
  assert.ok(text.classList.contains("pneuma-chat-text"));
  assert.ok(!root.classList.contains("pneuma-message"), "no twins for classes that aren't the fork's");
});

test("other modules' chat messages are left alone", () => {
  const line = el("neta-chat-line");
  render({ flags: {} }, el("chat-message", [line]));
  assert.ok(!line.classList.contains("pneuma-chat-line"));
});

test("a private roll card filled in after render gets its twins too", () => {
  const content = el("message-content neta-chat-roll");
  const root = el("chat-message", [content]);
  render({ flags: { [ID]: { cardId: "card" } } }, root);
  const observer = observers.find(o => o.root === root);
  assert.ok(observer, "the message is watched");
  assert.ok(observer.options.subtree && observer.options.childList);
  const injected = el("rollcard neta-chat-extra", [el("neta-chat-result")]);
  content.children.push(injected);
  observer.callback([{ type: "childList", addedNodes: [injected] }]);
  assert.ok(injected.classList.contains("pneuma-chat-extra"));
  assert.ok(injected.children[0].classList.contains("pneuma-chat-result"));
  assert.ok(content.classList.contains("pneuma-chat-roll"));
});

test("a message is watched once, however often it renders", () => {
  const root = el("chat-message");
  const before = observers.length;
  render({ flags: { [ID]: { cardId: "again" } } }, root);
  render({ flags: { [ID]: { cardId: "again" } } }, root);
  assert.equal(observers.length, before + 1);
});

test("an event line is a small card that says whether it worked, with its text escaped", () => {
  const ok = eventCard("ACCESS GRANTED", true);
  assert.match(ok, /class="neta-chat-line neta-chat-ok"/);
  assert.match(ok, /ACCESS GRANTED/);
  assert.match(eventCard("ACCESS DENIED", false), /neta-chat-fail/);
  assert.ok(eventCard("<b>x</b>", true).includes("&lt;b&gt;x&lt;/b&gt;"));
});
