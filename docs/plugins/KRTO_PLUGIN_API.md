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
        grantedPermissions: [scope:read, baseMaps:read, annotations:read, storage]
```

A Krto configuration can enable a plugin for the scopes created from it:
`scopeConfig.enabledPluginModuleKeys: ["PLUGIN:NOTE_CALCUL"]`.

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
| Krto → plugin | `{ krto: 1, kind: "event", event, payload }` (none emitted in v1 yet) |

The first request is `handshake`. Its params declare the plugin
(`id`, `name`, `version`, `apiVersion`, `permissions`). The permissions held
afterwards are the requested ones, limited to the ones granted by the org
config. The result is the init payload:

```json
{
  "apiVersion": "1",
  "methods": ["handshake", "context.get", "..."],
  "permissions": ["scope:read", "storage"],
  "plugin": { "key": "NOTE_CALCUL" },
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
| `annotations.query` | `annotations:read` | `{ types?, templateIds?, baseMapId? }` | `Annotation[]` (the opened scope) |
| `storage.get` | `storage` | `{ key }` | the stored JSON value, or `null` |
| `storage.set` | `storage` | `{ key, value }` | `true` (`value: null` removes it) |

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

### Storage

One JSON document per `(scope, plugin, key)`. Use it for the plugin's own
project file so it follows the Krto scope instead of one browser.

> v1 limitation: documents are kept in a browser-local database
> (`krto-plugins`). They are not synced between users and not included in
> the Krto export yet.

## Not in v1 yet

Planned, in this order: writing annotations (undoable batches), attaching
files to the scope (calculation report PDF), a right-panel tool surface,
selection and change events, commands contributed to the commands toolbar.

## Versioning

`apiVersion` only changes for a breaking change. Within a version, methods
and fields are only added. Krto keeps serving the previous version.

## Test

- Host bridge: `node src/Features/plugins/services/createPluginBridge.test.mjs`
- Local plugin page: put it under `plugins-dev/<name>/` (git-ignored), serve
  it on another port (launch config `plugin-note-calcul`, port 5190) and
  declare that URL in the local org config.
