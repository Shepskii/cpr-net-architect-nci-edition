import { ID, FLAGS, UPSTREAM_ID, PACK, clone, requireGM, assert, sameData, log } from "../constants.js";
import { validateArchitecture } from "./import-export-service.js";
const plainObject = v => !!v && typeof v === "object" && !Array.isArray(v);
/**
 * The value to store over `stored` so the result is exactly `next`: `next`, plus a Foundry "-=key" deletion for every
 * key `stored` has that `next` lacks, in plain objects at any depth (arrays replace whole, so they need none).
 */
export function withDeletions(stored, next) {
  if (!plainObject(next)) return next;
  const out = {};
  for (const [k, v] of Object.entries(next)) out[k] = plainObject(stored?.[k]) ? withDeletions(stored[k], v) : v;
  if (plainObject(stored)) for (const k of Object.keys(stored)) if (!(k in next) && !k.startsWith("-=")) out[`-=${k}`] = null;
  return out;
}
export class ArchitectureService {
  async initialize() {
    requireGM();
    this.pack = game.packs.get(PACK) ?? (await CompendiumCollection.createCompendium({
      name: ID,
      label: "NET Architect — private storage",
      type: "JournalEntry",
      package: "world",
      ownership: {
        PLAYER: "NONE",
        TRUSTED: "NONE",
        ASSISTANT: "OWNER",
        GAMEMASTER: "OWNER"
      }
    }));
    await this.pack.configure({
      locked: false,
      ownership: {
        PLAYER: "NONE",
        TRUSTED: "NONE",
        ASSISTANT: "OWNER",
        GAMEMASTER: "OWNER"
      }
    });
    await this.refresh();
  }
  async refresh() {
    requireGM();
    this.docs = await this.pack.getDocuments();
  }
  assertPrivate() {
    requireGM();
    assert(!game.users.some(u => !u.isGM && this.pack.testUserPermission(u, "OBSERVER")), "Private storage permissions changed. Restore GM-only ownership before using NET Architect.");
  }
  list() {
    this.assertPrivate();
    return this.docs.map(d => d.getFlag(ID, "architecture")).filter(Boolean).map(clone);
  }
  get(id) {
    const a = this.list().find(a => a.id === id);
    assert(a, "Architecture was deleted or does not exist.");
    return a;
  }
  /**
   * The architecture a CPR NET Architecture item links to: the fork's flag, else NET Architect's, else null
   * for an item linked to nothing. A link to an architecture that's gone throws, as NET Architect does.
   */
  linkedArchitecture(item) {
    // NET Architect's flag is read raw, because getFlag throws while that module is disabled.
    const id = item.getFlag(ID, FLAGS.architectureId) ?? item.flags?.[UPSTREAM_ID]?.[FLAGS.architectureId];
    return id ? this.get(id) : null;
  }
  save(data) {
    const snapshot = clone(data);
    const task = (this.saveQueue ?? Promise.resolve()).then(() => this.saveSnapshot(snapshot));
    this.saveQueue = task.catch(() => {});
    return task;
  }
  async saveSnapshot(data, { keepModified = false } = {}) {
    this.assertPrivate();
    assert(!this.pack.locked, "NET Architect private storage is locked. Unlock its compendium and try Save again.");
    const a = validateArchitecture(data);
    if (keepModified && typeof data.modifiedAt === "string" && data.modifiedAt.length <= 40) a.modifiedAt = data.modifiedAt;
    // The array can outlive Foundry's compendium Document cache. Never update its stale instances.
    await this.refresh();
    let doc = this.docs.find(d => d.getFlag(ID, "architecture")?.id === a.id);
    this.assertPrivate();
    if (doc) {
      doc = await this.pack.getDocument(doc.id);
      assert(doc, "Architecture storage entry is unavailable. Your editor changes are still open; try Save again.");
      // setFlag merges into the stored copy, so a field this version no longer has (an earlier version's, say) would
      // stay behind and the check below would never match: delete those explicitly.
      await doc.setFlag(ID, "architecture", withDeletions(doc.getFlag(ID, "architecture"), a));
    } else doc = await JournalEntry.create({
      name: `Architecture ${a.id}`,
      ownership: {
        default: 0
      },
      flags: {
        [ID]: {
          architecture: a
        }
      }
    }, {
      pack: PACK
    });
    assert(doc, "Foundry did not create the architecture storage entry.");
    // Query persisted data, rather than trusting a local object or a no-op update result.
    const [saved] = await this.pack.getDocuments({ _id__in: [doc.id] });
    assert(saved && sameData(saved.getFlag(ID, "architecture"), a), "Foundry did not confirm the saved architecture. Keep the editor open and try Save again.");
    this.docs = this.docs.filter(d => d.id !== saved.id);
    this.docs.push(saved);
    return clone(saved.getFlag(ID, "architecture"));
  }
  /** First load only: copy every architecture from the original NET Architect's pack, unless this store already has some. */
  async takeOver() {
    if (game.settings.get(ID, "takenOver")) return { copied: 0, failed: 0 };
    const result = this.list().length ? { copied: 0, failed: 0 } : await this.copyFromUpstream();
    await game.settings.set(ID, "takenOver", true);
    return result;
  }
  /** Copy the original's architectures whose ids this store doesn't have yet, keeping their ids. Reads the original's pack only. */
  async copyFromUpstream() {
    this.assertPrivate();
    const upstream = game.packs.get(`world.${UPSTREAM_ID}`);
    if (!upstream) return { copied: 0, failed: 0, missing: true };
    // Read raw flags: getFlag throws for a module that is installed but disabled.
    const originals = (await upstream.getDocuments()).map(d => d.flags?.[UPSTREAM_ID]?.architecture).filter(a => a && typeof a === "object");
    const have = new Set(this.list().map(a => a.id));
    let copied = 0, failed = 0;
    for (const a of originals) {
      if (have.has(a.id)) continue;
      try {
        await this.saveSnapshot(clone(a), { keepModified: true });
        have.add(a.id);
        copied++;
      } catch (error) {
        failed++;
        log.warn(`Could not copy architecture ${a.id} from NET Architect:`, error);
      }
    }
    return { copied, failed };
  }
  async delete(id) {
    this.assertPrivate();
    const d = this.docs.find(d => d.getFlag(ID, "architecture")?.id === id);
    assert(d, "Architecture not found.");
    await d.delete();
    this.docs = this.docs.filter(x => x.id !== d.id);
  }
  async saveSession(session) {
    this.assertPrivate();
    let d = this.docs.find(d => d.getFlag(ID, "kind") === "runtime");
    if (!d) {
      d = await JournalEntry.create({
        name: "NET runtime",
        ownership: {
          default: 0
        },
        flags: {
          [ID]: {
            kind: "runtime"
          }
        }
      }, {
        pack: PACK
      });
      this.docs.push(d);
    }
    await d.setFlag(ID, "session", clone(session));
  }
  loadSession() {
    this.assertPrivate();
    return clone(this.docs.find(d => d.getFlag(ID, "kind") === "runtime")?.getFlag(ID, "session") ?? null);
  }
  async saveLog(session) {
    this.assertPrivate();
    await JournalEntry.create({
      name: `Completed NET ${session.id}`,
      ownership: {
        default: 0
      },
      flags: {
        [ID]: {
          kind: "log",
          session: clone(session)
        }
      }
    }, {
      pack: PACK
    });
  }
  async saveCard(card) {
    this.assertPrivate();
    const doc = await JournalEntry.create({
      name: `Roll ${card.id}`,
      ownership: {
        default: 0
      },
      flags: {
        [ID]: {
          kind: "card",
          card
        }
      }
    }, {
      pack: PACK
    });
    this.docs.push(doc);
  }
  async loadCard(id) {
    this.assertPrivate();
    let doc = this.docs.find(d => d.getFlag(ID, "card")?.id === id);
    if (!doc) {
      await this.refresh();
      doc = this.docs.find(d => d.getFlag(ID, "card")?.id === id);
    }
    return doc?.getFlag(ID, "card") ?? null;
  }
}
