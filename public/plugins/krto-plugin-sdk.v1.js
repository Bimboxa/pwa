/*
 * Krto plugin SDK — v1. No dependency, one global: window.Krto.
 * Contract: docs/plugins/KRTO_PLUGIN_API.md
 *
 *   const init = await Krto.ready({
 *     id: "notes-de-calcul", name: "Notes de calcul", version: "1.4.0",
 *     permissions: ["scope:read", "annotations:read", "storage"],
 *   });
 *   if (!init) { ...standalone mode: the page is not embedded in Krto... }
 *   const zones = await Krto.annotations.query({ types: ["POLYGON"] });
 *   await Krto.storage.set("project", myProjectJson);
 *
 * Outside Krto (page opened on its own) Krto.embedded is false and
 * Krto.ready() resolves to null: keep your standalone behaviour.
 */
(function (root) {
  "use strict";

  var PROTOCOL = 1;
  var API_VERSION = "1";
  var HANDSHAKE_TIMEOUT_MS = 2500;
  var REQUEST_TIMEOUT_MS = 30000;

  var embedded = false;
  try {
    embedded = root.parent && root.parent !== root;
  } catch (e) {
    embedded = true;
  }

  var hostOrigin = null; // locked on the origin that answers the handshake
  var allowedOrigins = null; // optional allow-list, see configure()
  var seq = 0;
  var pending = {}; // id -> { resolve, reject, timer }
  var listeners = {}; // event name -> [callbacks]
  var readyPromise = null;

  function KrtoError(code, message) {
    var err = new Error(message || code);
    err.name = "KrtoError";
    err.code = code;
    return err;
  }

  root.addEventListener("message", function (event) {
    if (!embedded || event.source !== root.parent) return;
    var msg = event.data;
    if (!msg || msg.krto !== PROTOCOL) return;
    if (hostOrigin && event.origin !== hostOrigin) return;
    if (allowedOrigins && allowedOrigins.indexOf(event.origin) === -1) return;

    if (msg.kind === "response") {
      var p = pending[msg.id];
      if (!p) return;
      delete pending[msg.id];
      clearTimeout(p.timer);
      if (!hostOrigin) hostOrigin = event.origin;
      if (msg.error) p.reject(KrtoError(msg.error.code, msg.error.message));
      else p.resolve(msg.result);
    } else if (msg.kind === "event" && hostOrigin) {
      (listeners[msg.event] || []).slice().forEach(function (cb) {
        try {
          cb(msg.payload);
        } catch (e) {
          /* a listener must not break the others */
        }
      });
    }
  });

  function request(method, params, timeoutMs) {
    if (!embedded) return Promise.reject(KrtoError("NOT_EMBEDDED", "Not embedded in Krto"));
    return new Promise(function (resolve, reject) {
      var id = "r" + ++seq;
      var timer = setTimeout(function () {
        delete pending[id];
        reject(KrtoError("TIMEOUT", '"' + method + '" timed out'));
      }, timeoutMs || REQUEST_TIMEOUT_MS);
      pending[id] = { resolve: resolve, reject: reject, timer: timer };
      // The handshake carries no secret, so it may go to any parent ("*");
      // every later message is addressed to the origin that answered it.
      root.parent.postMessage(
        { krto: PROTOCOL, kind: "request", id: id, method: method, params: params || {} },
        hostOrigin || "*"
      );
    });
  }

  // Resolves to the host's init payload ({ apiVersion, permissions, methods,
  // plugin, project, scope }) or to null when there is no Krto host.
  function ready(manifest) {
    if (readyPromise) return readyPromise;
    if (!embedded) return (readyPromise = Promise.resolve(null));
    var declared = Object.assign({ apiVersion: API_VERSION }, manifest || {});
    readyPromise = request("handshake", declared, HANDSHAKE_TIMEOUT_MS).then(
      function (init) {
        api.init = init;
        return init;
      },
      function () {
        return null;
      }
    );
    return readyPromise;
  }

  var api = {
    apiVersion: API_VERSION,
    embedded: embedded,
    init: null,
    // Optional: only talk to these Krto origins.
    configure: function (options) {
      if (options && Array.isArray(options.allowedOrigins)) allowedOrigins = options.allowedOrigins.slice();
    },
    ready: ready,
    request: request,
    on: function (eventName, cb) {
      (listeners[eventName] = listeners[eventName] || []).push(cb);
      return function () {
        listeners[eventName] = (listeners[eventName] || []).filter(function (x) {
          return x !== cb;
        });
      };
    },
    context: {
      get: function () {
        return request("context.get");
      },
    },
    baseMaps: {
      list: function () {
        return request("baseMaps.list");
      },
    },
    annotations: {
      // filter: { types?: string[], templateIds?: string[], baseMapId?: string }
      query: function (filter) {
        return request("annotations.query", filter);
      },
    },
    storage: {
      get: function (key) {
        return request("storage.get", { key: key });
      },
      // value: any JSON value; null removes the document
      set: function (key, value) {
        return request("storage.set", { key: key, value: value });
      },
    },
  };

  root.Krto = api;
})(window);
