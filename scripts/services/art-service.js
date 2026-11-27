import { setting, log } from "../constants.js";
import { dress } from "./art-rules.js";

// The GM's art, on the Foundry side: it lists the two art folders and stores new random picks on the saved
// architecture, so the editor and every client show the same image for a node (art-rules.js has the rules).
// The module ships no art.

/** The settings holding the GM's art folders. */
export const ART_FOLDERS = { tiles: "tileArtFolder", backgrounds: "backgroundFolder" };

// v13 moves FilePicker under foundry.applications.apps; v12 has only the global.
const filePicker = () => globalThis.foundry?.applications?.apps?.FilePicker?.implementation ?? FilePicker;

/**
 * The image files in one of the art folders (and videos, with `videos`), or none when the setting is empty or the
 * folder can't be read.
 */
async function listImages(key, { videos = false } = {}) {
  const folder = String(setting(key) ?? "").trim();
  if (!folder) return [];
  try {
    const types = { ...CONST.IMAGE_FILE_EXTENSIONS, ...(videos ? CONST.VIDEO_FILE_EXTENSIONS : {}) };
    const extensions = Object.keys(types).map(x => `.${x}`);
    const { files } = await filePicker().browse("data", folder, { extensions });
    // Filtered here as well: the extensions option is only a hint to some file sources.
    return (files ?? []).filter(f => extensions.some(x => String(f).toLowerCase().endsWith(x)));
  } catch (error) {
    ui.notifications.warn(`NET Architect: can't read the art folder "${folder}" (${error.message ?? error}). Check the module settings.`);
    return [];
  }
}

export class ArtService {
  /** @param {{list: () => object[], save: (a: object) => Promise<object>}} store The architecture store. */
  constructor(store) {
    this.store = store;
  }
  /**
   * The GM's art: the tile art folder's and scene backgrounds folder's images.
   * @returns {Promise<{tiles: string[], backgrounds: string[]}>}
   */
  async files() {
    // Tiles may be animated (the Cyberpunk RED system's own NET art is WebM); backgrounds are images.
    const [tiles, backgrounds] = await Promise.all([listImages(ART_FOLDERS.tiles, { videos: true }), listImages(ART_FOLDERS.backgrounds)]);
    return { tiles, backgrounds };
  }
  /**
   * The architecture dressed for drawing (see art-rules.js's dress). Any new pick is stored straight away on the
   * saved architecture's node, if it has been saved; the caller keeps the picks on its own copy too.
   * @param {object} architecture
   * @param {{tiles: string[], backgrounds: string[]}} [files] Listed now when left out.
   */
  async dress(architecture, files) {
    const result = dress(architecture, files ?? await this.files());
    if (Object.keys(result.picks).length) await this.keep(architecture.id, result.picks);
    return result;
  }
  async keep(id, picks) {
    try {
      const saved = this.store.list().find(a => a.id === id);
      const nodes = saved?.nodes.filter(n => picks[n.id] && n.artPick !== picks[n.id]) ?? [];
      if (!nodes.length) return;
      for (const node of nodes) node.artPick = picks[node.id];
      await this.store.save(saved);
    } catch (error) {
      // Not fatal: the picks still show now, and are made again (and stored) next time.
      log.warn("Could not store the art picks", error);
    }
  }
}
