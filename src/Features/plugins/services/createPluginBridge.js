// Host side of the Krto plugin protocol (BIMBOXA_PLUGIN_API.md, kept outside this repo).
// Pure: no DOM, no React — the frame component feeds it the window
// "message" events and gives it a `post` function.
//
// Envelope (both directions): { bimboxa: 1, kind, ... }
//   plugin -> host   { kind: "request",  id, method, params }
//   host   -> plugin { kind: "response", id, result } | { ..., error }
//   host   -> plugin { kind: "event", event, payload }
//
// The plugin opens with a "handshake" request declaring itself
// ({ id, name, version, apiVersion, permissions }). The permissions it holds
// from then on are the ones it asked for, limited to the ones the org
// appConfig grants. A request is served only when it comes from the
// plugin's own origin AND its method is covered by those permissions.

export const PLUGIN_PROTOCOL_VERSION = 1;
export const PLUGIN_API_VERSION = "1";

// method -> required permission (null: always allowed)
export const METHOD_PERMISSIONS = {
  handshake: null,
  "context.get": "scope:read",
  "baseMaps.list": "baseMaps:read",
  "annotations.query": "annotations:read",
  "templates.ensure": "templates:write",
  "storage.get": "storage",
  "storage.set": "storage",
  "selection.get": "selection:read",
  "annotations.setResults": "results:write",
  "annotations.setOutputs": "annotations:write",
  "annotations.setHosted": "annotations:write",
  "annotations.setProps": "annotations:write",
  "valueMaps.set": "valueMaps:write",
  "phasing.set": "phasing:write",
  "ui.showSurface": "ui",
  "ui.notify": "ui",
};

// event -> permission the plugin must hold to receive it (a list: any of)
export const EVENT_PERMISSIONS = {
  "selection.changed": "selection:read",
  "annotations.changed": "annotations:read",
  // the user launched one of the plugin's procedures ({ key })
  "procedure.run": ["annotations:write", "valueMaps:write"],
};

export function getEffectivePermissions(
  requestedPermissions,
  grantedPermissions
) {
  const granted = new Set(grantedPermissions ?? []);
  return (Array.isArray(requestedPermissions) ? requestedPermissions : []).filter(
    (p) => granted.has(p)
  );
}

const error = (code, message) => ({ code, message });

export default function createPluginBridge({
  origin,
  grantedPermissions,
  handlers,
  getInit,
  post,
}) {
  // Empty until the handshake: nothing but the handshake is served before.
  let allowed = new Set();

  function respond(id, body) {
    post({ bimboxa: PLUGIN_PROTOCOL_VERSION, kind: "response", id, ...body });
  }

  // Returns true when the event was a plugin request (served or refused).
  async function handleMessage(event) {
    if (!event || event.origin !== origin) return false;
    const msg = event.data;
    if (!msg || msg.bimboxa !== PLUGIN_PROTOCOL_VERSION) return false;
    if (msg.kind !== "request" || typeof msg.method !== "string") return false;

    const { id, method } = msg;
    const params = msg.params ?? {};

    if (!Object.hasOwn(METHOD_PERMISSIONS, method)) {
      respond(id, {
        error: error("METHOD_NOT_FOUND", `Unknown method "${method}"`),
      });
      return true;
    }

    try {
      if (method === "handshake") {
        const permissions = getEffectivePermissions(
          params.permissions,
          grantedPermissions
        );
        allowed = new Set(permissions);
        respond(id, {
          result: {
            apiVersion: PLUGIN_API_VERSION,
            methods: Object.keys(METHOD_PERMISSIONS),
            events: Object.keys(EVENT_PERMISSIONS),
            permissions,
            ...((await getInit?.(params)) ?? {}),
          },
        });
        return true;
      }

      const permission = METHOD_PERMISSIONS[method];
      if (permission && !allowed.has(permission)) {
        respond(id, {
          error: error(
            "PERMISSION_DENIED",
            `"${method}" needs the "${permission}" permission`
          ),
        });
        return true;
      }
      const handler = handlers?.[method];
      if (!handler) {
        respond(id, {
          error: error("NOT_AVAILABLE", `"${method}" is not available here`),
        });
        return true;
      }
      const result = await handler(params);
      respond(id, { result: result ?? null });
    } catch (e) {
      respond(id, { error: error("HOST_ERROR", String(e?.message ?? e)) });
    }
    return true;
  }

  // Sent only once the plugin has shaken hands and holds the permission of
  // the event. Returns whether it was sent.
  function emit(eventName, payload) {
    const permission = EVENT_PERMISSIONS[eventName];
    if (!permission || ![].concat(permission).some((p) => allowed.has(p)))
      return false;
    post({
      bimboxa: PLUGIN_PROTOCOL_VERSION,
      kind: "event",
      event: eventName,
      payload: payload ?? null,
    });
    return true;
  }

  return { handleMessage, emit };
}
