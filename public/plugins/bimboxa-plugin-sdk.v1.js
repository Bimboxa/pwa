/*
 * Bimboxa plugin SDK — v1. No dependency, one global: window.Bimboxa.
 * Contract: BIMBOXA_PLUGIN_API.md, kept outside this repo
 *
 *   const init = await Bimboxa.ready({
 *     id: "my-plugin", name: "Mon plugin", version: "1.4.0",
 *     permissions: ["scope:read", "annotations:read", "storage"],
 *   });
 *   if (!init) { ...standalone mode: the page is not embedded in Bimboxa... }
 *   const zones = await Bimboxa.annotations.query({ types: ["POLYGON"] });
 *   await Bimboxa.storage.set("project", myProjectJson);
 *
 * Outside Bimboxa (page opened on its own) Bimboxa.embedded is false and
 * Bimboxa.ready() resolves to null: keep your standalone behaviour.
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

  function BimboxaError(code, message) {
    var err = new Error(message || code);
    err.name = "BimboxaError";
    err.code = code;
    return err;
  }

  root.addEventListener("message", function (event) {
    if (!embedded || event.source !== root.parent) return;
    var msg = event.data;
    if (!msg || msg.bimboxa !== PROTOCOL) return;
    if (hostOrigin && event.origin !== hostOrigin) return;
    if (allowedOrigins && allowedOrigins.indexOf(event.origin) === -1) return;

    if (msg.kind === "response") {
      var p = pending[msg.id];
      if (!p) return;
      delete pending[msg.id];
      clearTimeout(p.timer);
      if (!hostOrigin) hostOrigin = event.origin;
      if (msg.error) p.reject(BimboxaError(msg.error.code, msg.error.message));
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
    if (!embedded) return Promise.reject(BimboxaError("NOT_EMBEDDED", "Not embedded in Bimboxa"));
    return new Promise(function (resolve, reject) {
      var id = "r" + ++seq;
      var timer = setTimeout(function () {
        delete pending[id];
        reject(BimboxaError("TIMEOUT", '"' + method + '" timed out'));
      }, timeoutMs || REQUEST_TIMEOUT_MS);
      pending[id] = { resolve: resolve, reject: reject, timer: timer };
      // The handshake carries no secret, so it may go to any parent ("*");
      // every later message is addressed to the origin that answered it.
      root.parent.postMessage(
        { bimboxa: PROTOCOL, kind: "request", id: id, method: method, params: params || {} },
        hostOrigin || "*"
      );
    });
  }

  // Resolves to the host's init payload ({ apiVersion, permissions, methods,
  // plugin, project, scope }) or to null when there is no Bimboxa host.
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
    // Optional: only talk to these Bimboxa origins.
    configure: function (options) {
      if (options && Array.isArray(options.allowedOrigins)) allowedOrigins = options.allowedOrigins.slice();
    },
    ready: ready,
    request: request,
    // Events: "selection.changed" ({ annotationIds }), "annotations.changed"
    // (no payload: query again), "procedure.run" ({ key }: the user launched
    // one of the manifest's procedures; received by the background surface).
    // Returns the function that unsubscribes.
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
      // What the plugin computed for annotations of ITS templates. Bimboxa shows
      // it in the properties panel and colours the annotation by status.
      // results: [{ id, status: "ok"|"warn"|"ko"|"pending"|"none", label?,
      //   values?: [{ label, value, unit?, status? }] }]
      setResults: function (results) {
        return request("annotations.setResults", { results: results });
      },
      // Annotations the plugin DRAWS in the scope with its own templates
      // (the output of a computation). `group` names the set: each call
      // carries the whole set and replaces what was drawn before for it.
      // annotations: [{ key, templateKey, baseMapId, label?,
      //   points: [{ x, y }] (meters, base map frame),
      //   layoutLines?: [{ points: [{x,y},{x,y}], spacing (m), label?, color? }] }]
      // -> { created, removed, kept, skipped }
      setOutputs: function (group, annotations) {
        return request("annotations.setOutputs", { group: group, annotations: annotations });
      },
      // Which template of an EXCLUSIVE GROUP (template option
      // `exclusiveGroup`) is painted on one of the plugin's POLYGON
      // annotations — the link the user makes with Bimboxa's brush: the
      // annotation shares the geometry of its host and is deleted with it.
      // templateKey: null removes the group's annotation. Idempotent.
      // -> { action: "NONE"|"ADDED"|"REPLACED"|"REMOVED", annotationId }
      setHosted: function (hostId, exclusiveGroup, templateKey) {
        return request("annotations.setHosted", {
          hostId: hostId,
          exclusiveGroup: exclusiveGroup,
          templateKey: templateKey || null,
        });
      },
      // Values of the plugin's fields on an annotation of one of its
      // templates (the ones the user types in the properties panel).
      // props: { [fieldKey]: value | null }; fields left out are untouched.
      // -> { updated }
      setProps: function (annotationId, props) {
        return request("annotations.setProps", { annotationId: annotationId, props: props });
      },
    },
    valueMaps: {
      // Maps of one of the plugin's VALUE-MAP listings (declared with
      // type "VALUE_MAP": fields, variants): a triangle mesh per base map,
      // one value per node for each field. Bimboxa colours it on the plan.
      // Each call carries the whole set of the listing and replaces the
      // previous one (an empty list clears it).
      // maps: [{ baseMapId,
      //   nodes: [x0, y0, x1, y1…] (meters, base map frame),
      //   triangles: [a0, b0, c0, a1…] (node indices),
      //   values: { [fieldKey]: number[] | { [variantKey]: number[] } } }]
      // Plain or typed arrays. -> { listingId, stored, removed, skipped }
      set: function (listing, maps) {
        return request("valueMaps.set", { listing: listing, maps: maps });
      },
    },
    phasing: {
      // The phasing of what the plugin drew: a PHASING listing of Bimboxa, its
      // ordered phases, and the phases each output is present in. Each call
      // carries the whole phasing: the phases are created, renamed,
      // reordered or deleted to follow it. Call it after setOutputs.
      // spec: { key, label, phases: [{ key, label }],
      //   annotations: [{ group, key (an output of setOutputs),
      //     phases: [phaseKey] | from: phaseKey, to?: phaseKey }] }
      // -> { listingId, created, phases, assigned, skipped, changed }
      set: function (spec) {
        return request("phasing.set", spec);
      },
    },
    selection: {
      // { annotationIds: string[] } — also the payload of "selection.changed"
      get: function () {
        return request("selection.get");
      },
    },
    ui: {
      // "panel": the plugin docked beside the plan; "main": full screen
      showSurface: function (surface) {
        return request("ui.showSurface", { surface: surface });
      },
      // A short message shown as a Bimboxa toast, e.g. why a procedure the user
      // launched could not run. severity: "info" | "success" | "warning" |
      // "error".
      notify: function (message, severity) {
        return request("ui.notify", { message: message, severity: severity });
      },
    },
    templates: {
      // Declares the plugin's annotation templates and the fields Bimboxa shows
      // in its properties panel for their annotations. Idempotent: call it at
      // every start, Bimboxa creates what is missing and updates the rest.
      // spec: { listing?: { label }, templates: [{ key, label, type, color?,
      //   objectLabel?, calepinage?,
      //   fields: [{ key, label, type, unit?, options?, defaultValue?, help? }] }],
      //   listings?: [{ key, label, templates }] }
      // type: "POLYGON" | "POLYLINE" | "POINT"
      ensure: function (spec) {
        return request("templates.ensure", spec);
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

  root.Bimboxa = api;
})(window);
