import { ID, FLAGS, assert, escapeHTML, log, moduleActive, setting } from "../constants.js";
import { jackInCheck, linkedArchitectureId, canSeeAccessPoint, revealedAccessPointAt, SCENE_TOOLS } from "../services/access-point-rules.js";

/** Access points: a token linked to an architecture, where a player jacks in with their selected Netrunner. */

const documentOf = token => token?.document ?? token ?? null;

/** The user's selected Netrunner token (a placeable), other than the access point itself. */
export function selectedNetrunner(adapter, accessPoint) {
  const doc = documentOf(accessPoint);
  return (canvas.tokens?.controlled ?? []).find(t => documentOf(t) !== doc && t.actor?.isOwner && adapter.qualifies(t.actor)) ?? null;
}

/** Why this user can't jack in at the token right now, or null. The authority checks again. */
export function jackInBlocked(runtime, token) {
  const doc = documentOf(token);
  if (!linkedArchitectureId(doc)) return "This token is not an access point.";
  if (!canSeeAccessPoint(doc, game.user, moduleActive(SCENE_TOOLS))) return "You cannot see that access point.";
  const runner = selectedNetrunner(runtime.adapter, doc);
  return jackInCheck({ runner: documentOf(runner), accessPoint: doc, reach: setting("accessPointReach"), runActive: !!runtime.view });
}

/** Jack in at an access point token (a placeable, a token document or its uuid): the checks, the GM's approval if on, then the start. */
export async function jackIn(runtime, token) {
  const doc = typeof token === "string" ? await fromUuid(token) : documentOf(token);
  assert(doc?.documentName === "Token", "Choose an access point token.");
  const refusal = jackInBlocked(runtime, doc);
  assert(!refusal, refusal);
  if (!game.user.isGM && setting("approveJackIn")) ui.notifications.info("Asking the GM to approve your jack in.");
  await runtime.socket.request({
    action: "accessPoint",
    tokenUuid: doc.uuid,
    runnerTokenUuid: documentOf(selectedNetrunner(runtime.adapter, doc)).uuid
  });
}

// ---------- Foundry wiring: right-click, token HUD and the GM's link dialog ----------

/** A ruler mid-measure owns right-clicks. Written so a canvas without the v12 ruler just says no. */
const measuring = () => {
  const ruler = canvas.controls?.ruler, state = globalThis.Ruler?.STATES?.MEASURING;
  return !!ruler && state !== undefined && ruler.state === state;
};

/**
 * Right-click on an access point opens its HUD without selecting it, so the player's Netrunner stays selected,
 * and works on tokens the player doesn't own. As NET Architecture does it: for players who don't own the token,
 * for a GM while it isn't selected, and for anyone holding Shift. Other tokens behave as normal.
 */
function registerTokenClass() {
  const Base = CONFIG.Token.objectClass;
  CONFIG.Token.objectClass = class NetaAccessPointToken extends Base {
    netaClick = false;
    netaCanOpenMenu() {
      return !!linkedArchitectureId(this.document) && canvas.activeLayer === canvas.tokens && this.isVisible && !this.isPreview && !measuring();
    }
    netaUseMenu(event) {
      return this.netaCanOpenMenu() && ((game.user.isGM && !this.controlled) || !this.isOwner || !!event?.shiftKey);
    }
    _canHUD(user, event) {
      return super._canHUD(user, event) || this.netaUseMenu(event);
    }
    _onClickRight(event) {
      this.netaClick = this.netaUseMenu(event);
      if (!this.netaClick) return super._onClickRight(event);
      event.stopPropagation();
    }
    _onUnclickRight(event) {
      if (!this.netaClick) return super._onUnclickRight(event);
      this.netaClick = false;
      event.stopPropagation();
      if (!this.netaCanOpenMenu()) return;
      const hud = canvas.tokens.hud;
      if (hud.object === this) hud.clear();
      else hud.bind(this);
    }
    _onClickRight2(event) {
      if (!this.netaUseMenu(event)) return super._onClickRight2(event);
      event.stopPropagation();
    }
  };
}

/** Pointer travel, in screen pixels, beyond which a right press is a pan rather than a click. */
const CLICK_SLOP = 5;

/**
 * Scene Tools keeps a revealed access point's token hidden and draws its own marker, so the player can't
 * right-click the token. Catch the player's right-click on the canvas instead: over a linked hidden token that
 * Scene Tools revealed to them, open its HUD with Jack in. Plain DOM listeners on the board, reading the event
 * and changing nothing, so ordinary right-clicks, pans and other tokens behave as before.
 */
function registerHiddenRightClick(getRuntime) {
  let press = null;
  const pointAt = event => canvas.canvasCoordinatesFromClient?.({ x: event.clientX, y: event.clientY }) ?? canvas.mousePosition;
  const wanted = () => {
    const runtime = getRuntime();
    if (!runtime?.ready || game.user.isGM || !moduleActive(SCENE_TOOLS) || !canvas.ready) return false;
    if (canvas.activeLayer !== canvas.tokens || measuring()) return false;
    // A visible token under the pointer takes its own right-click.
    const hover = canvas.tokens.hover;
    return !(hover && hover.isVisible);
  };
  const onDown = event => {
    press = event.button === 2 && wanted() ? { x: event.clientX, y: event.clientY, hud: canvas.tokens.hud.object } : null;
  };
  const onUp = event => {
    const start = press;
    press = null;
    if (!start || event.button !== 2 || Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP) return;
    const point = pointAt(event);
    // After the core's own right-click handling has finished with the HUD.
    setTimeout(() => {
      try {
        if (!point || !wanted()) return;
        const token = revealedAccessPointAt(canvas.tokens.placeables.map(t => t.document), point, game.user)?.object;
        if (!token) return;
        const hud = canvas.tokens.hud;
        if (start.hud === token) hud.clear();
        else hud.bind(token);
      } catch (error) {
        log.error(error);
      }
    }, 0);
  };
  Hooks.once("canvasReady", () => {
    const board = canvas.app?.view;
    if (!board?.addEventListener) return;
    board.addEventListener("pointerdown", onDown, true);
    globalThis.addEventListener("pointerup", onUp, true);
  });
}

function hudIcon(icon, title, run) {
  const el = document.createElement("div");
  el.className = "control-icon neta-ap-icon";
  el.setAttribute("role", "button");
  el.tabIndex = 0;
  el.dataset.tooltip = title;
  el.setAttribute("aria-label", title);
  el.innerHTML = `<i class="fas ${icon}" aria-hidden="true"></i>`;
  const go = event => {
    event.preventDefault();
    event.stopPropagation();
    Promise.resolve(run()).catch(error => ui.notifications.warn(error.message ?? String(error)));
  };
  el.addEventListener("click", go);
  el.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") go(event);
  });
  return el;
}

function decorateHUD(runtime, hud, html) {
  const token = hud.object, root = html?.[0] ?? html;
  if (!runtime?.ready || !token || !root?.querySelector) return;
  const linked = linkedArchitectureId(token.document);
  // A player's HUD on an access point they don't own shows only the jack-in icon: the native ones would fail.
  root.classList.toggle("neta-foreign-ap", !game.user.isGM && !!linked && !token.isOwner);
  const column = root.querySelector(".col.right");
  if (!column || root.querySelector(".neta-ap-icon")) return;
  if (linked) {
    const reason = jackInBlocked(runtime, token);
    const icon = hudIcon("fa-network-wired", reason ? `Jack in: ${reason}` : "Jack in", () => {
      if (reason) return ui.notifications.warn(reason);
      hud.clear();
      return jackIn(runtime, token);
    });
    icon.classList.toggle("neta-disabled", !!reason);
    icon.setAttribute("aria-disabled", String(!!reason));
    column.append(icon);
  }
  if (game.user.isGM) column.append(hudIcon("fa-plug", linked ? "Access point: change or remove its architecture" : "Make access point", () => linkArchitecture(runtime, token)));
  // Pneuma's Scene Tools hides every HUD icon but its own on its access points (on the GM's HUD), in a renderTokenHUD
  // hook that runs after this one. Show this module's icons again once all the hooks have run.
  setTimeout(() => {
    for (const icon of root.querySelectorAll(".neta-ap-icon")) icon.hidden = false;
  }, 0);
}

/** The GM links the token to an architecture, changes it, or removes the link. */
export async function linkArchitecture(runtime, token) {
  const architectures = runtime.store.list().sort((a, b) => a.name.localeCompare(b.name));
  const current = linkedArchitectureId(token.document);
  if (!architectures.length && !current) return ui.notifications.warn("Create an architecture in NET Architect first.");
  const known = architectures.some(a => a.id === current);
  const options = (current && !known ? `<option value="${escapeHTML(current)}" selected>(deleted architecture)</option>` : "")
    + architectures.map(a => `<option value="${escapeHTML(a.id)}"${a.id === current ? " selected" : ""}>${escapeHTML(a.name)}</option>`).join("");
  const result = await foundry.applications.api.DialogV2.wait({
    classes: ["neta-dialog"],
    window: { title: `Access point: ${token.name}` },
    content: `<div class="form-group"><label>Architecture</label><div class="form-fields"><select name="architectureId">${options}</select></div></div>`
      + `<p class="hint">A player with their Netrunner selected right-clicks this token and chooses Jack in.</p>`,
    rejectClose: false,
    // DialogV2 resolves a button's callback result, or its action when that's null: so only Link and Remove
    // return a choice, as an object. Cancel resolves "cancel" and closing the window null, and both change nothing.
    buttons: [
      { action: "link", label: current ? "Change" : "Link", icon: "fas fa-plug", default: true, callback: (event, button) => ({ architectureId: button.form.elements.architectureId.value }) },
      ...(current ? [{ action: "remove", label: "Remove", icon: "fas fa-unlink", callback: () => ({ architectureId: "" }) }] : []),
      { action: "cancel", label: "Cancel", icon: "fas fa-times" }
    ]
  });
  if (typeof result?.architectureId !== "string") return;
  const choice = result.architectureId;
  if (choice === current) return;
  if (choice) await token.document.setFlag(ID, FLAGS.architectureId, choice);
  else await token.document.unsetFlag(ID, FLAGS.architectureId);
  const name = architectures.find(a => a.id === choice)?.name;
  ui.notifications.info(choice ? `${token.name} is now an access point to ${name}.` : `${token.name} is no longer an access point.`);
  if (canvas.tokens.hud.object === token) canvas.tokens.hud.render();
}

/** At init: the right-click and the token HUD. `getRuntime` returns the module's runtime once it's ready. */
export function registerAccessPoints(getRuntime) {
  registerTokenClass();
  registerHiddenRightClick(getRuntime);
  Hooks.on("renderTokenHUD", (hud, html) => {
    try {
      decorateHUD(getRuntime(), hud, html);
    } catch (error) {
      log.error(error);
    }
  });
}
