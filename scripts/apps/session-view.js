import { ID, setting, log } from "../constants.js";
/**
 * Whether a player's run windows close at this change of view: when the run ends (the view becomes null), or when
 * their own runner jacks out of it (runner to observer in the same run). The GM's windows never close by themselves.
 */
export function closesRunWindows(before, after, isGM) {
  if (isGM) return false;
  if (!after) return true;
  return before?.id === after.id && before.role === "runner" && after.role !== "runner";
}
/**
 * Shows a session view sent by the GM's client (main.js's socket handler): opens, refreshes or closes this user's
 * Live NETRUN window and NET Combat window. A window closed here can be reopened from the scene control (rejoin).
 */
export async function showSessionView(runtime, state, open) {
  if (state && runtime.view?.id === state.id && state.revision < runtime.view.revision) return;
  const before = runtime.view;
  const newSession = state && before?.id !== state.id;
  runtime.view = state;
  if (closesRunWindows(before, state, game.user.isGM)) {
    runtime.manualOpen = false;
    if (runtime.combatApp?.rendered) await runtime.combatApp.close();
    if (runtime.runApp.rendered) await runtime.runApp.close();
    // Closed by the run, not by the player: the next run opens as usual.
    runtime.locallyClosed = !!state;
    return;
  }
  if (runtime.combatApp?.rendered) runtime.combatApp.render(false, { focus: false });
  if (newSession) {
    runtime.locallyClosed = false;
    runtime.runApp.selected = null;
    runtime.runApp.graphView = null;
  }
  if (!state) {
    runtime.manualOpen = false;
    if (runtime.runApp.rendered) runtime.runApp.render(false, { focus: false });
    return;
  }
  const auto = state.role === "gm" ? setting("openGM") : state.role === "runner" ? setting("openRunner") : setting("openObserver") && setting("promptObservers");
  if (open && auto) runtime.locallyClosed = false;
  if (!runtime.locallyClosed && (runtime.runApp.rendered || auto || runtime.manualOpen)) {
    const renderOptions = { focus: !!runtime.manualOpen || !!newSession };
    const position = setting("rememberPosition") ? localStorage.getItem(`${ID}.position.${game.world.id}.${game.user.id}`) : null;
    if (position && !runtime.runApp.rendered) {
      try {
        const p = JSON.parse(position);
        for (const key of ["left", "top", "width", "height"]) if (Number.isFinite(p[key])) renderOptions[key] = Math.max(0, p[key]);
      } catch (error) {
        log.debug("Saved window position invalid", error.message);
      }
    }
    runtime.runApp.render(true, renderOptions);
  }
  runtime.manualOpen = false;
}
