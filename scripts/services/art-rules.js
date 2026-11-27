// The GM's art on the NET map, as pure rules. No Foundry globals here, except CONST's image extensions
// when it exists. The art service (art-service.js) lists the folders and stores new picks.
//
// A node shows an image from the tile art folder: the GM's choice in the editor (`artChoice`) while it's
// in the folder, else its stored random pick (`artPick`) while that's still in the folder and still fits
// its type, else a new random pick among the images whose file name starts with its type. New picks are
// handed back for the caller to store on the nodes, so every client and every later draw shows the same one.

import { clone } from "../constants.js";

/** A file's name, for lists and matching: the last part of a path as Foundry's file browser lists it, decoded. */
export const fileName = path => {
  const name = String(path).split("/").pop();
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
};
// Foundry's own image extensions; node tests have no CONST, so they get the same list as v12 has it.
const IMAGE_EXTENSIONS = Object.keys(globalThis.CONST?.IMAGE_FILE_EXTENSIONS ?? {
  apng: 1, avif: 1, bmp: 1, gif: 1, jpeg: 1, jpg: 1, png: 1, svg: 1, tif: 1, tiff: 1, webp: 1
});
// Animated tiles too, such as the Cyberpunk RED system's own NET art (systems/cyberpunk-red-core/tiles/netarch/WebM).
const VIDEO_EXTENSIONS = Object.keys(globalThis.CONST?.VIDEO_FILE_EXTENSIONS ?? { m4v: 1, mp4: 1, ogv: 1, ogg: 1, webm: 1 });
const extensionTest = list => new RegExp(`\\.(?:${list.join("|")})$`, "i");
const TILE = extensionTest([...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS]);
const VIDEO = extensionTest(VIDEO_EXTENSIONS);
/** Whether a tile is a video, to be played muted and looping rather than shown as an image. */
export const isVideo = path => VIDEO.test(fileName(path));
// Other names a node type's art may go by: the Cyberpunk RED system calls the entry point "Root".
const ALIASES = { access: ["root"] };
const startsWith = (f, name) => fileName(f).toLowerCase().startsWith(String(name).toLowerCase());
// The art for a node type: tiles whose file name starts with the type, else with one of its other names.
function matching(files, type) {
  const tiles = files.filter(f => TILE.test(fileName(f)));
  for (const name of [type, ...(ALIASES[type] ?? [])]) {
    const found = tiles.filter(f => startsWith(f, name));
    if (found.length) return found;
  }
  return [];
}

// A node's image, and the pick to store on it when a new one was made.
function nodeArt(node, tiles, random) {
  if (node.artChoice && tiles.includes(node.artChoice)) return { image: node.artChoice };
  const matches = matching(tiles, node.type);
  if (!matches.length) return { image: "" };
  if (matches.includes(node.artPick)) return { image: node.artPick };
  const pick = matches[matches.length > 1 ? Math.floor(random() * matches.length) : 0];
  return { image: pick, pick };
}

/**
 * @typedef {object} ArtFiles The art folders' files, as Foundry's file browser lists them.
 * @property {string[]} [tiles] The tile art folder's files.
 * @property {string[]} [backgrounds] The scene backgrounds folder's files.
 */

/**
 * The architecture dressed with the GM's art, for drawing: a copy whose nodes carry `art` (an image path, or ""
 * for today's look) and which carries `backgroundArt` (the chosen background while it's in the folder, or "").
 * @param {object} architecture
 * @param {ArtFiles & {random?: () => number}} [files] With no folders, nothing has art.
 * @returns {{architecture: object, picks: Record<string, string>}} `picks`: new random picks by node id, to store as `artPick`.
 */
export function dress(architecture, { tiles = [], backgrounds = [], random = Math.random } = {}) {
  const copy = clone(architecture), picks = {};
  for (const node of copy.nodes) {
    const { image, pick } = nodeArt(node, tiles, random);
    node.art = image;
    if (pick) picks[node.id] = node.artPick = pick;
  }
  copy.backgroundArt = backgrounds.includes(copy.background) ? copy.background : "";
  return { architecture: copy, picks };
}

/**
 * An editor list of images, as [value, label] pairs: the first entry (the empty value), then a current choice
 * that has left the folder, marked so, then the folder's images by file name.
 * @param {string[]} files
 * @param {string} current The stored choice, or "".
 * @param {string} first The empty entry's label, such as "None (plain dark)".
 */
export function artChoices(files, current, first) {
  const gone = current && !files.includes(current) ? [[current, `${fileName(current)} (not in the folder)`]] : [];
  return [["", first], ...gone, ...files.map(path => [path, fileName(path)])];
}
