/** Jack-in rules for access points. Pure: no Foundry globals, so the player's client, the authority and hidden access points share one source. */
import { ID, FLAGS, gridSize } from "../constants.js";

/**
 * Distance in scene units between two tokens on the same scene, counted the Cyberpunk RED way:
 * squares between their footprints, a diagonal step counting as one square. Neighbours are one square
 * apart, overlapping tokens none. For one-square tokens it equals the centre-to-centre distance.
 * @param {{x:number,y:number,width:number,height:number}} a pixels
 * @param {{x:number,y:number,width:number,height:number}} b pixels
 * @param {{size:number,distance:number}} grid pixels per square and scene units per square
 */
export function tokenDistance(a, b, { size, distance }) {
  const axis = (p, pw, q, qw) => Math.abs((p + pw / 2) - (q + qw / 2)) - (pw + qw) / 2 + size;
  const pixels = Math.max(0, axis(a.x, a.width, b.x, b.width), axis(a.y, a.height, b.y, b.height));
  return pixels / size * distance;
}

/**
 * Why a Netrunner may not jack in at an access point, or null when they may.
 * Checks run in order: a selected Netrunner, within reach, no run already active.
 * @param {object} input
 * @param {{sceneId:string,x:number,y:number,width:number,height:number}|null} input.runner the selected Netrunner's token (pixels), or null
 * @param {{sceneId:string,x:number,y:number,width:number,height:number}} input.accessPoint the access point's token (pixels)
 * @param {{size:number,distance:number}} input.grid the scene's grid: pixels per square and scene units per square
 * @param {number} input.reach scene units; 0 means anywhere on the scene, and a negative reach counts as 0 units, not anywhere
 * @param {boolean} input.runActive whether a NETRUN is already going
 */
export function jackInRefusal({ runner, accessPoint, grid, reach, runActive }) {
  if (!runner) return "Select your Netrunner token first, then right-click the access point.";
  if (runner.sceneId !== accessPoint.sceneId) return "Your Netrunner must be on the same scene as the access point.";
  const limit = Math.max(0, reach);
  // A hair of tolerance so a float from scaled grids never refuses a neighbour.
  if (reach !== 0 && tokenDistance(runner, accessPoint, grid) > limit + 1e-6) return `Your Netrunner must be within ${limit} units of the access point.`;
  if (runActive) return "A NETRUN is already active. Wait for it to end, or ask the GM to add you to it.";
  return null;
}

/** The architecture id a token (a document, or its data) is linked to as an access point, or null. */
export const linkedArchitectureId = token => (token?.getFlag ? token.getFlag(ID, FLAGS.architectureId) : token?.flags?.[ID]?.[FLAGS.architectureId]) || null;

/** A token document's place for the checks: its scene, and position and size in pixels. */
export function footprint(token) {
  const size = gridSize(token.parent);
  return { sceneId: token.parent?.id ?? null, x: token.x, y: token.y, width: token.width * size, height: token.height * size };
}

/** A token document's scene grid, as the checks need it. */
export function gridOf(token) {
  return { size: gridSize(token.parent), distance: token.parent?.grid?.distance ?? 1 };
}

/**
 * Why a Netrunner may not jack in at an access point, from the token documents themselves: the one call both
 * the player's client and the authority make.
 * @param {object} input
 * @param {object|null} input.runner the selected Netrunner's token document, or null when there's none
 * @param {object} input.accessPoint the access point's token document
 * @param {*} input.reach the Access point reach setting, in scene units
 * @param {boolean} input.runActive whether a NETRUN is already going
 */
export function jackInCheck({ runner, accessPoint, reach, runActive }) {
  return jackInRefusal({
    runner: runner ? footprint(runner) : null,
    accessPoint: footprint(accessPoint),
    grid: gridOf(accessPoint),
    reach: Number(reach) || 0,
    runActive
  });
}

/** Pneuma's Scene Tools, which reveals hidden access points to chosen players. Optional: only its flags are read. */
export const SCENE_TOOLS = "pneuma-scenetools";

/**
 * Whether Scene Tools has revealed this access point to the user: its token is a Scene Tools access point,
 * revealed, and the user is in the audience (everyone when public). The rule is Scene Tools' own `canSeeAP`,
 * written against its flag as 0.8.10 keeps it: `flags["pneuma-scenetools"] = { accessPoint: true,
 * discovery: { revealed, public, users: [userId] } }`. Worlds may run a later Scene Tools, so any other shape
 * counts as not revealed, keeping the access point hidden rather than findable.
 * @param {{flags?:object}|null} token a token document, or its data
 * @param {{id:string}|null} user
 */
export function revealedBySceneTools(token, user) {
  const data = token?.flags?.[SCENE_TOOLS];
  if (!user?.id || data?.accessPoint !== true) return false;
  const shown = data.discovery;
  if (shown?.revealed !== true) return false;
  return shown.public === true || (Array.isArray(shown.users) && shown.users.includes(user.id));
}

/**
 * Whether the user may see an access point to jack in there: a GM always, anyone while it isn't hidden,
 * and, while Scene Tools is active, the players it has revealed the hidden token to.
 */
export function canSeeAccessPoint(token, user, sceneToolsActive) {
  return !!user?.isGM || !token?.hidden || (!!sceneToolsActive && revealedBySceneTools(token, user));
}

/**
 * The hidden access point under a canvas point that Scene Tools revealed to the user, or null. Hidden tokens
 * take no clicks of their own, so a right-click on the canvas is matched against their areas; visible tokens
 * are left to their own right-click. Of overlapping ones, the last (drawn on top) wins.
 * @param {Iterable<object>} tokens token documents on the viewed scene
 * @param {{x:number,y:number}} point canvas pixels
 * @param {{id:string}} user
 */
export function revealedAccessPointAt(tokens, point, user) {
  let found = null;
  for (const token of tokens) {
    if (!token?.hidden || !linkedArchitectureId(token) || !revealedBySceneTools(token, user)) continue;
    const { x, y, width, height } = footprint(token);
    if (point.x >= x && point.x < x + width && point.y >= y && point.y < y + height) found = token;
  }
  return found;
}
