/** Jack-in rules for access points. Pure: no Foundry globals, so tickets reusing them (e.g. hidden access points) share one source. */
import { ID } from "../constants.js";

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
 * @param {number} input.reach scene units; 0 means anywhere on the scene
 * @param {boolean} input.runActive whether a NETRUN is already going
 */
export function jackInRefusal({ runner, accessPoint, grid, reach, runActive }) {
  if (!runner) return "Select your Netrunner token first, then right-click the access point.";
  if (runner.sceneId !== accessPoint.sceneId) return "Your Netrunner must be on the same scene as the access point.";
  // A hair of tolerance so a float from scaled grids never refuses a neighbour.
  if (reach > 0 && tokenDistance(runner, accessPoint, grid) > reach + 1e-6) return `Your Netrunner must be within ${reach} units of the access point.`;
  if (runActive) return "A NETRUN is already active. Wait for it to end, or ask the GM to add you to it.";
  return null;
}

/** The architecture id a token is linked to as an access point, or null. */
export const linkedArchitectureId = token => token?.getFlag?.(ID, "architectureId") || null;

/** A token document's place for the checks: its scene, and position and size in pixels. */
export function footprint(token) {
  const size = token.parent?.grid?.size ?? 100;
  return { sceneId: token.parent?.id ?? null, x: token.x, y: token.y, width: token.width * size, height: token.height * size };
}

/** A token document's scene grid, as the checks need it. */
export function gridOf(token) {
  return { size: token.parent?.grid?.size ?? 100, distance: token.parent?.grid?.distance ?? 1 };
}
