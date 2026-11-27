import { ID } from "./constants.js";
export function registerSettings({ copyFromUpstream } = {}) {
  game.settings.register(ID, "httpCompatibility", {
    name: "NETA.settings.httpCompatibility",
    hint: "NETA.settings.httpCompatibilityHint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    restricted: true,
    requiresReload: true
  });
  game.settings.register(ID, "accessPointReach", {
    name: "NETA.settings.accessPointReach",
    hint: "NETA.settings.accessPointReachHint",
    scope: "world",
    config: true,
    type: Number,
    default: 2,
    restricted: true
  });
  game.settings.register(ID, "approveJackIn", {
    name: "NETA.settings.approveJackIn",
    hint: "NETA.settings.approveJackInHint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    restricted: true
  });
  // Set once the first-load copy of NET Architect's architectures has run.
  game.settings.register(ID, "takenOver", {
    scope: "world",
    config: false,
    type: Boolean,
    default: false
  });
  // The GM's own art for the NET map (art-service.js). Optional: without them, the map keeps its plain look.
  for (const key of ["tileArtFolder", "backgroundFolder"]) game.settings.register(ID, key, {
    name: `NETA.settings.${key}`,
    hint: `NETA.settings.${key}Hint`,
    scope: "world",
    config: true,
    type: String,
    default: "",
    filePicker: "folder",
    restricted: true
  });
  const fields = {
    defaultTheme: ["world", String, "red", {
      red: "Cyberpunk RED",
      "2077": "Neon 2077"
    }],
    allowObservers: ["world", Boolean, true],
    promptObservers: ["world", Boolean, true],
    generatorOptions: ["world", String, '{"count":8,"branches":true,"weights":{"password":2,"blackice":2,"control":2,"file":2,"data":1}}'],
    chatLevel: ["world", String, "rolls", {
      all: "All",
      rolls: "Rolls Only",
      events: "Important Events",
      none: "None"
    }],
    openGM: ["world", Boolean, true],
    openRunner: ["world", Boolean, true],
    confirmJackOut: ["world", Boolean, true],
    storeLogs: ["world", Boolean, false],
    automation: ["world", Boolean, true],
    debug: ["world", Boolean, false],
    sounds: ["client", Boolean, false],
    animations: ["client", Boolean, true],
    reducedMotion: ["client", Boolean, false],
    intensity: ["client", Number, 0.6],
    uiScale: ["client", Number, 1],
    openObserver: ["client", Boolean, true],
    rememberPosition: ["client", Boolean, true]
  };
  for (const [key, [scope, type, value, choices]] of Object.entries(fields)) game.settings.register(ID, key, {
    name: `NETA.settings.${key}`,
    scope,
    config: true,
    type,
    default: value,
    ...(choices ? {
      choices
    } : {}),
    ...(key === "intensity" ? {
      range: {
        min: 0,
        max: 1,
        step: 0.1
      }
    } : {}),
    ...(key === "uiScale" ? {
      range: {
        min: 0.8,
        max: 1.4,
        step: 0.1
      }
    } : {})
  });
  // A settings button, not a window: the menu's app runs the copy instead of rendering.
  // It stays a class because v12's registerMenu takes an application class, not a callback.
  game.settings.registerMenu(ID, "copyFromUpstream", {
    name: "NETA.settings.copyFromUpstream",
    label: "NETA.settings.copyFromUpstreamLabel",
    hint: "NETA.settings.copyFromUpstreamHint",
    icon: "fas fa-file-import",
    restricted: true,
    type: class CopyFromUpstream extends foundry.applications.api.ApplicationV2 {
      async render() {
        await copyFromUpstream?.();
        return this;
      }
    }
  });
}
