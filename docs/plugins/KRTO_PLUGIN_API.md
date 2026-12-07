# Krto plugin API — v1

A **plugin** is a web page you host yourself. Krto embeds it in an iframe and
exchanges data with it through `window.postMessage`. You deploy your page
whenever you want: Krto loads the current version, with no Krto release.

This document is the contract between the two sides. It is written to be read
by the plugin author and by the coding agent working in the plugin's repo.

- Host implementation: `src/Features/plugins/`
- SDK: `public/plugins/krto-plugin-sdk.v1.js` (served by Krto at
  `/plugins/krto-plugin-sdk.v1.js`)

## Who decides what

| Decision | Where | Needs a Krto release |
|----------|-------|----------------------|
| Which page is a plugin, and the permissions it may hold at most | Org config, `features.plugins.items` | Yes |
| Which scopes show the plugin | Scope configuration (Modules list, opt-in) | No |
| Screens, business logic, permissions actually requested | The plugin's page | No |

```yaml
features:
  plugins:
    items:
      - key: NOTE_CALCUL                 # module key becomes PLUGIN:NOTE_CALCUL
        label: Notes de calcul
        iconKey: engineering             # viewers/data/moduleIconsMap.js
        url: "https://example.org/notes-de-calcul/index.html"
        manifestUrl: "https://example.org/notes-de-calcul/krto/krto-plugin.json"   # optional
        grantedPermissions: [scope:read, baseMaps:read, annotations:read, templates:write, storage, selection:read, results:write, annotations:write, valueMaps:write, ui]
```

A Krto configuration can enable a plugin for the scopes created from it:
`scopeConfig.enabledPluginModuleKeys: ["PLUGIN:NOTE_CALCUL"]`.

### Address set per scope

With `allowUrlOverride: true` on the plugin's declaration, the module page of
the Configuration dialog (Modules & outils > the plugin's module) shows an
"Adresse de l'application" field. The address typed there replaces `url`
**for that scope**, and the manifest is then read next to the page, at
`krto/krto-plugin.json`. Empty: the org's address applies again.

Use it to point a Krto at a local server, a test deployment or another
version of the plugin. The org accepts, by setting the flag, that a scope
chooses the origin receiving the plugin's permissions; without the flag the
field is read-only.

Exception: when the PWA itself runs on a local dev host (`localhost`,
`127.0.0.1`, `*.localhost`), the field is always editable, flag or not.

## Surfaces

Without a manifest, a plugin is one page (`url`) shown full screen as a
module. With a manifest it tells Krto where its pages go. The manifest is a
JSON file **you** host and change at will; Krto reads it at each load
(it must be served with an `Access-Control-Allow-Origin` header).

```json
{
  "version": "1.4.0",
  "surfaces": {
    "panel":      { "url": "../index.html#surface=panel", "width": 440 },
    "main":       { "url": "../index.html#surface=main" },
    "background": { "url": "../index.html#surface=background" },
    "tools": [
      { "key": "verifications", "label": "Vérifications", "iconKey": "engineering",
        "viewers": ["MAP", "THREED"], "url": "../index.html#surface=tool:verifications" }
    ]
  }
}
```

| Surface | Where | Lives | Sees |
|---------|-------|-------|------|
| `panel` | Left drawer of the plugin's module, **beside the plan** (default display of the module) | while the module is displayed | the whole scope |
| `main` | The whole editors area (button of the panel, or `ui.showSurface("main")`) | while displayed | the whole scope |
| `tools[]` | One right-panel tool each; `viewers` lists the modules offering it (the plugin's own module always does) | while the tool is open | the plugin's own annotations |
| `background` | No screen | as long as the plugin is enabled in the opened scope | the plugin's own annotations |

The manifest may also list the annotation templates the plugin brings, so
Krto can show them **before the plugin has ever run** (library card tagged
"Plugin" in the Krto creation recap, for a configuration that enables the
plugin):

```json
"contributes": {
  "listing": { "label": "Notes de calcul" },
  "templates": [
    { "key": "zone-calcul", "label": "Zone de calcul", "type": "POLYGON", "color": "#1565c0" }
  ]
}
```

It is a catalogue only: the listing, the templates and their fields are
created by the plugin's own `templates.ensure` call at its first start in
the scope. Keep the two lists in step.

- URLs are relative to the manifest and must stay on the origin of `url`;
  any other is ignored. The manifest never grants a permission.
- Each surface is **its own iframe**, with its own handshake. The init
  payload tells it which one it is: `surface: { kind, key }`. The same page
  can serve them all (the example reads `#surface=` to pick a layout).
- Surfaces do not share memory. Being on the same origin they can talk to
  each other (`BroadcastChannel`); the durable state goes to `storage`.
- A surface can be removed at any time (module changed, tool closed): save
  early, and let the `background` surface do what must not stop.

## Isolation

- The page must be served from an origin **different** from Krto's. The
  browser then keeps the two apart: the plugin has its own storage and cannot
  reach Krto's database, session or DOM.
- Krto serves a request only if it comes from the iframe it created, from the
  origin of the declared `url`, and if the method is covered by a permission
  the plugin holds.
- Krto never sends credentials. Access control is Krto's: a plugin embedded
  in Krto should turn its own sign-in off.

## Quick start

```html
<script src="krto-plugin-sdk.v1.js"></script>
<script>
  (async () => {
    const init = await Krto.ready({
      id: "notes-de-calcul",
      name: "Notes de calcul",
      version: "1.4.0",
      permissions: ["scope:read", "annotations:read", "storage"],
    });
    if (!init) return startStandalone(); // opened outside Krto

    const saved = await Krto.storage.get("project");
    const zones = await Krto.annotations.query({ types: ["POLYGON"] });
    // ...
    await Krto.storage.set("project", myProject);
  })();
</script>
```

`Krto.embedded` is `false` when the page is not in an iframe, and
`Krto.ready()` resolves to `null` when no Krto host answers within 2.5 s:
keep a standalone mode if the page must still work on its own.

## Protocol

Every message is `{ krto: 1, kind, ... }`.

| Direction | Shape |
|-----------|-------|
| plugin → Krto | `{ krto: 1, kind: "request", id, method, params }` |
| Krto → plugin | `{ krto: 1, kind: "response", id, result }` or `{ ..., error: { code, message } }` |
| Krto → plugin | `{ krto: 1, kind: "event", event, payload }` |

The first request is `handshake`. Its params declare the plugin
(`id`, `name`, `version`, `apiVersion`, `permissions`). The permissions held
afterwards are the requested ones, limited to the ones granted by the org
config. The result is the init payload:

```json
{
  "apiVersion": "1",
  "methods": ["handshake", "context.get", "..."],
  "events": ["selection.changed", "annotations.changed"],
  "permissions": ["scope:read", "storage"],
  "plugin": { "key": "NOTE_CALCUL" },
  "surface": { "kind": "panel", "key": null },
  "selection": { "annotationIds": [] },
  "project": { "id": "...", "name": "..." },
  "scope": { "id": "...", "name": "..." }
}
```

Check `methods` before using a method added after v1: an older Krto does not
have it.

Error codes: `METHOD_NOT_FOUND`, `PERMISSION_DENIED`, `NOT_AVAILABLE`,
`HOST_ERROR`; SDK side: `NOT_EMBEDDED`, `TIMEOUT`.

## Methods

| Method | Permission | Params | Result |
|--------|------------|--------|--------|
| `context.get` | `scope:read` | — | `{ project: { id, name }, scope: { id, name } }` |
| `baseMaps.list` | `baseMaps:read` | — | `[{ id, name, meterByPx, imageSize: { width, height } }]` |
| `annotations.query` | `annotations:read` | `{ types?, templateIds?, templateKeys?, baseMapId? }` | `Annotation[]` (the opened scope) |
| `templates.ensure` | `templates:write` | `{ listing?: { label }, templates: Template[], listings?: [{ key, label, templates }] }` | `{ listingId, listings: [{ key, id }], templates: [{ key, id, created }] }` |
| `annotations.setResults` | `results:write` | `{ results: Result[] }` | `{ updated }` |
| `annotations.setOutputs` | `annotations:write` | `{ group, annotations: Output[] }` | `{ created, removed, kept, skipped }` |
| `valueMaps.set` | `valueMaps:write` | `{ listing, maps: ValueMap[] }` | `{ listingId, stored, removed, skipped }` |
| `selection.get` | `selection:read` | — | `{ annotationIds }` |
| `ui.showSurface` | `ui` | `{ surface: "panel" \| "main" \| "tool:<key>" }` | `true` (opens the plugin's module that way; `tool:<key>` opens that tool of the manifest in the right panel, `false` if unknown) |
| `ui.notify` | `ui` | `{ message, severity?: "info" \| "success" \| "warning" \| "error" }` | `true` (a toast in Krto; use it when a launched procedure cannot run) |
| `storage.get` | `storage` | `{ key }` | the stored JSON value, or `null` |
| `storage.set` | `storage` | `{ key, value }` | `true` (`value: null` removes it) |

## Events

`Krto.on(eventName, callback)`. An event is only sent to a surface that has
shaken hands and holds its permission.

| Event | Permission | Payload | When |
|-------|------------|---------|------|
| `selection.changed` | `selection:read` | `{ annotationIds }` | the selection of the plan changed |
| `annotations.changed` | `annotations:read` | — | something `annotations.query` returns changed (geometry, label, `props`…): query again |
| `procedure.run` | `annotations:write` or `valueMaps:write` | `{ key }` | the user launched one of the manifest's procedures (background surface only) |

`annotations.changed` is debounced and is **not** sent for the results the
plugin writes itself, so "recompute on change, write the results" is safe.

### Annotation

```json
{
  "id": "…",
  "type": "POLYGON",
  "label": "Radier R1",
  "baseMapId": "…",
  "listingId": "…",
  "templateId": "…",
  "templateLabel": "Radier",
  "pluginTemplateKey": "zone-calcul",
  "props": { "NC!Q68": 6.2, "NC!I79": "C25/30" },
  "scaled": true,
  "points": [{ "x": 0, "y": 0 }, { "x": 6.2, "y": 0 }, { "x": 6.2, "y": 4.1 }],
  "bbox": { "x": 0, "y": 0, "width": 6.2, "height": 4.1 },
  "qties": { "surface": 25.42, "length": 20.6 }
}
```

- `points` and `bbox` are in **meters**, in the frame of the base map image:
  origin at its top-left corner, x to the right, y down. Arcs are not
  expanded: `points` holds the vertices only.
- `scaled` is `false` (and `points` / `bbox` are `null`) when the base map
  has no scale yet.
- `qties` holds Krto's own quantities (m, m²): they account for arcs, cuts
  and heights, so prefer them to a recomputation from `points`.

- `pluginTemplateKey` is the `key` of the plugin's own template the
  annotation was drawn with (`null` otherwise) and `props` the values typed
  in Krto's properties panel for that template's fields. A field left empty
  is absent: apply your own default. A plugin never sees another plugin's
  templates or values. `templateKeys` filters on `pluginTemplateKey`.

### Templates and properties panel

Krto already handles base maps, drawing and the properties panel. A plugin
therefore does not rebuild them: it **declares** what its objects are, and
keeps the business logic.

```js
await Krto.templates.ensure({
  listing: { label: "Notes de calcul" },
  templates: [
    {
      key: "zone-calcul",          // stable: it identifies the template
      label: "Zone de calcul",
      objectLabel: "Zone de calcul", // optional: name of the properties tab
      type: "POLYGON",             // POLYGON | POLYLINE | POINT
      color: "#1565c0",
      fields: [
        { key: "NC!Q68", label: "Portée Lx", type: "number", unit: "m", defaultValue: 5 },
        { key: "NC!I79", label: "Classe de béton", type: "select", options: ["C25/30", "C30/37"] },
      ],
    },
  ],
});
```

- Krto creates one annotation listing owned by the plugin in the opened
  scope, and one annotation template per entry. The user draws with these
  templates in the Dessin module like with any other.
- When such an annotation is selected, the properties panel has two tabs:
  "Annotation" (Krto's own properties) and a tab for the plugin's object,
  with the declared fields and the results. That tab is named by
  `objectLabel`; without it, by the template's label (which the user may
  rename). A template without fields gets no tab. Values are stored on the
  annotation and come back in `annotations.query` as `props`, keyed by the
  field `key`.
- Field types: `number`, `text`, `select` (with `options`), `boolean`.
  Optional: `unit`, `defaultValue` (shown as a hint, not stored), `help`.
- The call is **idempotent**: make it at every start. A known template only
  gets its field list refreshed, so the panel follows the plugin's schema
  with no Krto release. Krto keeps the user's renames and never deletes a
  listing, a template or a value here. A field removed from the list is no
  longer shown; its stored values stay.
- Use your own stable identifiers as field keys (the example uses the
  workbook cell of the hypothesis), so `props` maps straight onto the
  engine's inputs.

### Results

What the plugin computed for an annotation of **its own** templates goes
back with `annotations.setResults`:

```js
await Krto.annotations.setResults([
  { id: "…", status: "ko", label: "Vérifications non satisfaites",
    values: [{ label: "ELU · Travée X", value: 0.82, status: "ko" }] },
]);
```

- `status`: `ok`, `warn`, `ko`, `pending` (not computable yet) or `none`.
  Any other value removes the annotation's results.
- Krto shows `label` and `values` above the plugin's fields in the
  properties panel and **colours the annotation** on the plan: green,
  orange, red; `pending` / `none` give the template colour back.
- Send the results of every zone each time: Krto only writes the ones that
  changed. These writes are not part of the user's undo history.
- Annotations of other templates are ignored.

### Local frame

`localFrame: true` on a POLYGON template says the object has a direction of
its own (reinforcement axes of a zone…). Krto then adds a "Repère local"
section to the object's tab: show / hide the frame on the plan (hidden by
default), type the angle of its X axis; once shown, the user drags the
origin to move it and the handle at the tip of the X axis to turn it.

`annotations.query` returns it as `frame`:

```js
{ angle: 31.2,                 // degrees, counter-clockwise as seen on the plan
  origin: { x: 12.4, y: 6.1 } } // meters, base map frame (centre of the
                               // annotation until the user moves it)
```

`frame` is `null` for templates without `localFrame`. A change of the frame
raises `annotations.changed` like any other hypothesis.

### Outputs: annotations drawn by the plugin

A plugin can draw annotations in the scope: the output of a computation
(reinforcement of each zone, anchors, a layout…). No new annotation type is
needed: it uses its own templates, usually in a **second listing** so the
outputs do not mix with the hypotheses.

```js
// 1. declare the output listing next to the main one
await Krto.templates.ensure({
  listing: { label: "Notes de calcul" },
  templates: [/* hypotheses */],
  listings: [{
    key: "renforts", label: "Renforts",
    templates: [{ key: "renfort", label: "Renfort", type: "POLYGON",
                  color: "#f9a825", calepinage: true }],
  }],
});

// 2. draw the whole set of a group
await Krto.annotations.setOutputs("renforts", [{
  key: zone.id,                    // stable within the group
  templateKey: "renfort",
  baseMapId: zone.baseMapId,
  label: "Zone 1 — Aciers HA",
  points: zone.points,             // meters, base map frame
  layoutLines: [                   // POLYGON + calepinage only
    { points: [{ x: 4, y: 0 }, { x: 4, y: 6 }], spacing: 0.5,
      label: "Sens X : HA12 – 2/m", color: "#1565c0" },
  ],
}]);
```

- `calepinage: true` on a POLYGON template turns on Krto's "Calepinage"
  option. A `layoutLines` entry is a line inside the polygon: Krto lays the
  bars out **orthogonally** to it, every `spacing` meters, each bar cut to
  the polygon's contour. Bar count and total length are computed by Krto and
  shown in the annotation's properties.
- Each call carries the **whole set** of the group and replaces what the
  plugin drew before for it: an unchanged output is left alone (the user's
  retouches survive), a changed one is redrawn, a missing one is deleted.
  An empty list clears the group.
- Only templates of the plugin's own listings can be used. An output on a
  base map without scale is skipped (`skipped`).
- What the plugin draws is never returned by `annotations.query` and never
  raises `annotations.changed`.

### Procedures ("Dessin auto")

The manifest can declare procedures. Krto shows each one in the "Dessin
auto" band of the listing it names, like its built-in procedures: a play
button, then "update" and "delete" once the procedure's `group` has outputs.

```json
"contributes": {
  "listings": [{ "key": "renforts", "label": "Renforts", "templates": [] }],
  "procedures": [
    { "key": "renforts", "label": "Calcul des renforts",
      "listing": "renforts", "group": "renforts" }
  ]
}
```

Play sends `procedure.run` (`{ key }`) to the plugin's **background**
surface, which answers with `annotations.setOutputs` (or `valueMaps.set`
for a value-map listing). The plugin therefore needs a background surface
and the `annotations:write` (or `valueMaps:write`) permission. Delete is
done by Krto (it clears the group, or the listing's maps).

### Value maps: coloured meshes ("cartes de valeurs")

A plugin can show a quantity spread over a plan — finite-element moments,
deflection, thickness, temperature… — as a coloured mesh. The plugin sends
the mesh and the numbers; Krto draws it, with the legend, the field
selector and the value under the cursor.

It is a listing of its own kind, declared with the others (manifest
`contributes.listings` and `templates.ensure`):

```json
{ "key": "ef", "label": "Calcul éléments finis", "type": "VALUE_MAP",
  "fields": [
    { "key": "Mx", "label": "Mx", "unit": "kN.m/m", "palette": "DIVERGING" },
    { "key": "w", "label": "Flèche", "unit": "mm", "palette": "SEQUENTIAL", "decimals": 1 }
  ],
  "variants": [{ "key": "elu", "label": "ELU" }, { "key": "els", "label": "ELS" }] }
```

- `fields` (1 to 16): what can be shown, one at a time. `palette`:
  `DIVERGING` (two colours around zero, for signed values) or `SEQUENTIAL`
  (one ramp from the lowest to the highest value). `decimals`: 0 to 6
  (default 2).
- `variants` (optional, up to 6): every field comes in each variant (load
  cases, dates…). The user switches variant for the whole listing.
- The listing has no template. The definition is shared by all its maps, so
  the legend reads the same on every base map.

**One listing holds several maps: one per base map.**

```js
await Krto.valueMaps.set("ef", [{
  baseMapId,
  nodes: [0, 0, 6, 0, 6, 4, 0, 4],          // x0, y0, x1, y1…  meters
  triangles: [0, 1, 2, 0, 2, 3],            // 3 node indices per triangle
  values: {
    Mx: { elu: [12.1, 8.4, -3.2, 0], els: [8.9, 6.2, -2.4, 0] },
    w:  { elu: [0, 1.2, 2.4, 0.8],   els: [0, 0.9, 1.8, 0.6] },
  },
}]);
```

- Coordinates in meters in the base map frame (origin top-left, y down),
  like every geometry of this contract. Plain or typed arrays.
- One value per node; the colour is interpolated inside each triangle. A
  `NaN` leaves the triangles around the node blank.
- A field without variants can be given as a plain array.
- Each call carries **the whole set of the listing** and replaces the
  previous one; an empty list clears it.
- The colour scale spans all the maps of the listing (same colour = same
  value on every base map).
- Limits: 20 maps, 200 000 nodes and 400 000 triangles per map. A map on an
  unknown base map, or one without scale, is skipped (`skipped`).

> v1 limitation: like the storage, the maps are kept in a browser-local
> database (`krto-value-maps`). They are derived data: relaunch the
> procedure to get them on another device.

### Storage

One JSON document per `(scope, plugin, key)`. Use it for the plugin's own
project file so it follows the Krto scope instead of one browser.

> v1 limitation: documents are kept in a browser-local database
> (`krto-plugins`). They are not synced between users and not included in
> the Krto export yet.

## Not in v1 yet

Planned, in this order: conditional fields (shown depending on other
values), attaching files to the
scope (calculation report PDF), selecting / focusing an annotation from the
plugin, commands contributed to the commands toolbar, theme tokens.

## Versioning

`apiVersion` only changes for a breaking change. Within a version, methods
and fields are only added. Krto keeps serving the previous version.

## Test

- Host bridge: `node src/Features/plugins/services/createPluginBridge.test.mjs`
- Local plugin page: keep it in its own folder / repo (the example lives in
  `../pwa-note-calcul`, beside the PWA repo), serve
  it on another port with CORS headers (launch config `plugin-note-calcul`,
  port 5190) and declare `url` + `manifestUrl` in the local org config.
- **Without Krto**: `public/plugins/krto-test-host.html` (served by Krto at
  `/plugins/krto-test-host.html`) is a stand-in host. Copy it next to the
  manifest and open it from the plugin's own server: it mounts the panel,
  the first tool and the background surface, with sample zones, a generated
  properties panel, the selection and a log of the messages.

## Recommended layout of a plugin's repo

Keep the coupling in one folder, so the app still runs on its own:

```
index.html        the app (engine + screens); knows only a small "host port"
krto/
  krto-plugin.json        manifest
  krto-plugin-sdk.v1.js   copy of the SDK
  krto-host.js            the port implemented for Krto (storage, zones, events)
  krto-surfaces.js/.css   what each surface shows
  test-host.html          copy of the test host
```

The app exposes a small public API (project, results and checks per zone,
"reload the project") and calls `window.TPHost.boot(start)` /
`window.TPHost.ready(api)` when a host layer is present. Outside Krto the
`krto/` scripts do nothing.
