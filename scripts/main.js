import { ID, UPSTREAM_ID, requireGM, log } from "./constants.js";
import { registerSettings } from "./settings.js";
import { ArchitectureService } from "./services/architecture-service.js";
import { CPRSystemAdapter } from "./services/cpr-system-adapter.js";
import { SocketService, authority } from "./services/socket-service.js";
import { SessionService } from "./services/session-service.js";
import { ControlNodeService } from "./services/control-node-service.js";
import { ChatService } from "./services/chat-service.js";
import { ArtService } from "./services/art-service.js";
import { ArchitectureManager } from "./apps/architecture-manager.js";
import { ArchitectureEditor } from "./apps/architecture-editor.js";
import { NetrunApp } from "./apps/netrun-app.js";
import { buildAPI } from "./api.js";
import { registerAccessPoints } from "./apps/access-points.js";
import { showSessionView } from "./apps/session-view.js";
import { registerChatLook } from "./services/chat-look.js";
let runtime;
Hooks.once("init", () => {
  registerSettings({ copyFromUpstream: () => runtime?.copyFromUpstream ? runtime.copyFromUpstream() : ui.notifications.warn("NET Architect is still connecting.") });
  registerAccessPoints(() => runtime);
  // Saved chat is rendered before ready, so the chat look is registered here.
  registerChatLook();
});
/** Tells the GM what a copy from NET Architect brought over. */
function reportCopy({ copied, failed }) {
  const plural = n => `${n} architecture${n === 1 ? "" : "s"}`;
  ui.notifications.info(`NET Architect (NCI Edition): copied ${plural(copied)} from NET Architect.${failed ? ` ${plural(failed)} could not be copied; see the console.` : ""}`);
}
Hooks.once("ready", async () => {
  try {
    const adapter = new CPRSystemAdapter();
    adapter.verify();
    runtime = {
      adapter,
      store: new ArchitectureService(),
      socket: new SocketService(),
      view: null,
      locallyClosed: false,
      ready: false
    };
    runtime.sessions = new SessionService(runtime.store, adapter, runtime.socket, new ControlNodeService());
    // The GM's art on the NET map, for the editor and each run's copy of the architecture.
    runtime.art = new ArtService(runtime.store);
    runtime.sessions.art = runtime.art;
    runtime.chat = new ChatService(runtime.store, runtime.socket, adapter);
    adapter.chat = runtime.chat;
    runtime.sessions.chat = runtime.chat;
    runtime.socket.onChat = card => runtime.chat.receive(card);
    runtime.runApp = new NetrunApp(runtime);
    runtime.openEditor = a => new ArchitectureEditor(runtime, a).render(true);
    runtime.openManager = () => {
      requireGM();
      if (!runtime.ready) return ui.notifications.warn("NET Architect is still connecting.");
      runtime.manager ??= new ArchitectureManager(runtime);
      return runtime.manager.render(true);
    };
    runtime.rejoin = async () => {
      runtime.locallyClosed = false;
      runtime.manualOpen = true;
      await runtime.socket.request({
        action: "sync",
        open: true
      });
      if (!runtime.view) ui.notifications.info("No NETRUN is currently shared with you.");
    };
    if (game.user.isGM) await runtime.store.initialize();
    runtime.copyFromUpstream = async () => {
      try {
        requireGM();
        const result = await runtime.store.copyFromUpstream();
        if (result.missing) return ui.notifications.info("NET Architect (NCI Edition): this world has no NET Architect storage to copy from.");
        reportCopy(result);
        if (runtime.manager?.rendered) runtime.manager.render(false);
      } catch (error) {
        log.error(error);
      }
    };
    if (runtime.sessions.isAuthority()) {
      try {
        const result = await runtime.store.takeOver();
        if (result.copied || result.failed) reportCopy(result);
      } catch (error) {
        log.error(error);
      }
    }
    await runtime.socket.initialize((user, req) => runtime.sessions.request(user, req), (state, open) => showSessionView(runtime, state, open));
    runtime.ready = true;
    runtime.chat.initialize();
    game.modules.get(ID).api = buildAPI(runtime);
    if (game.user.isGM && game.modules.get(UPSTREAM_ID)?.active) ui.notifications.warn("NET Architect (NCI Edition): the original NET Architect is active too. Each keeps its own windows, settings and data; disable one of them to avoid two NET buttons.");
    ui.chat?.render(false);
    runtime.authorityId = authority()?.id;
    if (runtime.sessions.isAuthority()) await runtime.sessions.restore();
    else if (authority()) await runtime.socket.request({
      action: "sync"
    });
    ui.controls?.render();
  } catch (error) {
    log.error(error);
  }
});
/** Adds a button to the token controls: v12 passes a list of groups with tools in an array (onClick), v13 an object of groups with tools keyed by name (onChange). */
function addTokenTool(controls, tool, action) {
  if (Array.isArray(controls)) {
    controls.find(c => c.name === "token")?.tools.push({ ...tool, onClick: action });
  } else if (controls?.tokens?.tools) {
    const tools = controls.tokens.tools;
    tools[tool.name] = { ...tool, order: Object.keys(tools).length, onChange: action };
  }
}
Hooks.on("getSceneControlButtons", controls => {
  if (game.system.id !== "cyberpunk-red-core") return;
  addTokenTool(controls, {
    name: ID,
    title: game.user.isGM ? "NET Architect" : "REJOIN NET VIEW",
    icon: "fas fa-network-wired",
    button: true
  }, () => {
    if (!runtime?.ready) return ui.notifications.warn("NET Architect is not ready. Check the startup error, supported system version, and HTTPS connection or GM HTTP compatibility setting. Reload all clients after changing transport mode.");
    Promise.resolve(game.user.isGM ? runtime.openManager() : runtime.rejoin()).catch(log.error);
  });
});
Hooks.on("renderSettings", (app, html) => {
  if (!runtime?.ready || html.find(".neta-launch").length) return;
  const button = $('<button class="neta-launch"><i class="fas fa-network-wired"></i> NET Architect</button>');
  button.on("click", () => Promise.resolve(game.user.isGM ? runtime.openManager() : runtime.rejoin()).catch(log.error));
  html.find(".settings-sidebar").first().append(button);
});
let refreshTimer;
function refreshRelevant(document) {
  if (!runtime?.ready || !runtime.sessions.isAuthority() || !runtime.sessions.session) return;
  const s = runtime.sessions.session;
  const runners = s.runners ? Object.values(s.runners) : [s];
  if (document && !runners.some(r => document.uuid === r.runner.actorUuid || document.parent?.uuid === r.runner.actorUuid)) return;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    const service = runtime.sessions;
    const task = service.queue.then(async () => {
      if (!service.session) return;
      await service.commit();
    });
    service.queue = task.catch(log.error);
  }, 120);
}
for (const hook of ["updateActor", "createItem", "updateItem", "deleteItem"]) Hooks.on(hook, document => refreshRelevant(document));
Hooks.on("updateCombat", (combat, changes) => {
  if (!runtime?.ready || !runtime.sessions.isAuthority() || !runtime.sessions.session) return;
  const service = runtime.sessions;
  const task = service.queue.then(async () => {
    if (!service.session) return;
    if ("turn" in changes || "round" in changes) {
      const s = service.session;
      if (combat.combatant?.actor?.uuid === s.runner.actorUuid) s.actions.used = 0;
      for (const r of Object.values(s.runners ?? {})) if (combat.combatant?.actor?.uuid === r.runner.actorUuid) r.actions.used = 0;
    }
    await service.commit();
  });
  service.queue = task.catch(log.error);
});
Hooks.on("deleteCombat", () => refreshRelevant());
Hooks.on("userConnected", () => {
  if (!runtime?.ready) return;
  setTimeout(async () => {
    try {
      const id = authority()?.id,
        changed = id !== runtime.authorityId;
      runtime.authorityId = id;
      if (runtime.sessions.isAuthority()) {
        const service = runtime.sessions;
        const task = service.queue.then(() => changed ? service.restore() : service.publish(false));
        service.queue = task.catch(log.error);
        await task;
      } else if (id) await runtime.socket.request({
        action: "sync"
      });
    } catch (error) {
      log.debug("Reconnect pending", error.message);
    }
  }, 1200);
});
Hooks.on("updateUser", (user, changes) => {
  if (!runtime?.ready || !runtime.sessions.isAuthority()) return;
  if (foundry.utils.getProperty(changes, `flags.${ID}.transportKey`)) setTimeout(() => runtime.sessions.publish(false).catch(log.error), 100);
});
