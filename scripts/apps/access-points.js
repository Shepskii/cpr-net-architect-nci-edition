import { ID, assert, escapeHTML, log, setting } from "../constants.js";
import { jackInRefusal, linkedArchitectureId, footprint, gridOf } from "../services/access-point-rules.js";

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
  if (doc.hidden && !game.user.isGM) return "You cannot see that access point.";
  const runner = selectedNetrunner(runtime.adapter, doc);
  return jackInRefusal({
    runner: runner ? footprint(documentOf(runner)) : null,
    accessPoint: footprint(doc),
    grid: gridOf(doc),
    reach: Number(setting("accessPointReach")) || 0,
    runActive: !!runtime.view
  });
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
