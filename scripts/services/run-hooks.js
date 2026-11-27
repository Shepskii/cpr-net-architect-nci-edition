import { optionalDocument } from "../constants.js";

/** Public hooks other modules listen to. Fired on every client from the authority's saved session changes. */
export const RUN_HOOKS = Object.freeze({
  runStarted: "cprNetArchitectNci.runStarted",
  runnerLeft: "cprNetArchitectNci.runnerLeft",
  runEnded: "cprNetArchitectNci.runEnded",
  itemTaken: "cprNetArchitectNci.itemTaken"
});

const runnersOf = s => s?.runners ?? {};

/** The hook events between two saved sessions, in the order they happened. Plain data, safe to send over the socket. */
export function runEvents(before, after) {
  const events = [];
  const emit = (hook, payload) => events.push({ hook: RUN_HOOKS[hook], payload });
  if (before && before.id !== after?.id) {
    // The saved run is gone (or replaced): everyone still in it leaves, then it ends.
    for (const record of Object.values(runnersOf(before))) emit("runnerLeft", left(before, record));
    emit("runEnded", { sessionId: before.id });
    before = null;
  }
  if (!after) return events;
  const was = runnersOf(before), now = runnersOf(after);
  for (const [userId, record] of Object.entries(was)) if (!now[userId]) emit("runnerLeft", left(before, record));
  for (const [userId, record] of Object.entries(now)) if (was[userId]?.runner.actorUuid !== record.runner.actorUuid) emit("runStarted", {
    sessionId: after.id, architectureId: after.architectureId, actorUuid: record.runner.actorUuid, userId
  });
  for (const [key, claim] of Object.entries(after.claimedAttachments ?? {})) {
    if (before?.claimedAttachments?.[key] || typeof claim !== "object") continue;
    emit("itemTaken", { sessionId: after.id, ...claim });
  }
  return events;
}

function left(session, record) {
  const { actorUuid, userId } = record.runner;
  return {
    sessionId: session.id, actorUuid, userId,
    failedNodeIds: [...(record.failedNodeIds ?? [])],
    compromisedNodeIds: [...(session.compromisedNodeIds ?? [])],
    itemsTaken: Object.values(session.claimedAttachments ?? {}).filter(c => typeof c === "object" && c.userId === userId)
      .map(({ nodeId, attachmentId, sourceUuid, itemUuid }) => ({ nodeId, attachmentId, sourceUuid, itemUuid }))
  };
}

/** Fire events on this client. An item taken also carries the created Item, resolved here. */
export async function fireRunHooks(events) {
  for (const { hook, payload } of events ?? []) {
    if (!Object.values(RUN_HOOKS).includes(hook)) continue;
    const data = structuredClone(payload);
    if (hook === RUN_HOOKS.itemTaken) data.item = await optionalDocument(data.itemUuid);
    Hooks.callAll(hook, data);
  }
}
