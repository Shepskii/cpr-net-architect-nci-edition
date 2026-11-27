import { ID, escapeHTML as e } from "../constants.js";
/*
 * The fork's chat lines in the windows' look, as NET Architecture does it (cpr-net-architecture/scripts/look.js).
 * The cards use their own neta-… class names, coloured from the same tokens as the windows (styles/base.css).
 * Pneuma's Visual Tools dresses chat cards through pneuma-… class names, so in this module's messages every neta-…
 * class also gets its pneuma-… twin, also on parts filled in later: a private roll card's content arrives after
 * render (chat-service.js).
 */
function twin(el) {
  if (!el?.classList) return;
  // Only the missing ones: classList.add() always rewrites the attribute, which would wake the observer again.
  const add = [];
  for (const c of el.classList) if (c.startsWith("neta-") && !el.classList.contains(`pneuma-${c.slice(5)}`)) add.push(`pneuma-${c.slice(5)}`);
  if (add.length) el.classList.add(...add);
}
function twinTree(root) {
  twin(root);
  root?.querySelectorAll?.('[class*="neta-"]').forEach(twin);
}
const watched = new WeakSet();
export function registerChatLook() {
  Hooks.on("renderChatMessage", (message, html) => {
    const root = html?.[0] ?? html;
    if (!root || !message?.flags?.[ID]) return;
    twinTree(root);
    if (watched.has(root)) return;
    watched.add(root);
    new MutationObserver(records => {
      for (const r of records) {
        if (r.type === "attributes") twin(r.target);
        else r.addedNodes?.forEach(twinTree);
      }
    }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  });
}
/** A NETRUN event for the chat log: a small card that says whether it worked. */
export const eventCard = (text, success) =>
  `<div class="neta-chat-line ${success ? "neta-chat-ok" : "neta-chat-fail"}"><span class="neta-chat-kicker">NET ARCHITECT</span><p class="neta-chat-text">${e(text)}</p></div>`;
/** The public stand-in for a private CPR roll, until its card arrives. */
export const privateRollCard = () =>
  '<div class="neta-chat-line neta-private-roll"><span class="neta-chat-kicker">NET ARCHITECT</span><p class="neta-chat-text">Private CPR roll</p></div>';
