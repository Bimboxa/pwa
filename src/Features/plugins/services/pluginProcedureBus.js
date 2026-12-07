// Link between the "Dessin auto" band of a plugin listing (anywhere in the
// app) and that plugin's BACKGROUND frame, which is the surface that runs
// its procedures: the band asks, the frame forwards the request to the
// plugin as a "procedure.run" event.
//
// Module-level on purpose: a run request is a one-shot signal, not state.

const listenersByPluginKey = new Map();

// Called by the plugin's background frame. `listener(payload)` returns
// whether the request reached the plugin. Returns the unsubscribe function.
export function subscribePluginProcedures(pluginKey, listener) {
  if (!listenersByPluginKey.has(pluginKey))
    listenersByPluginKey.set(pluginKey, new Set());
  const listeners = listenersByPluginKey.get(pluginKey);
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Asks the plugin to run one of its procedures. False when the plugin is not
// running (no background surface, or not allowed to receive the event).
export function runPluginProcedure(pluginKey, payload) {
  let delivered = false;
  for (const listener of listenersByPluginKey.get(pluginKey) ?? []) {
    if (listener(payload)) delivered = true;
  }
  return delivered;
}
