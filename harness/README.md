# harness

Dev-only tools that render a **declarative scene** with the real editor code
of the app, outside the app: no routing, no database rows, no sign-in, no UI
to drive.

- `scene3d`: the real 3D editor classes (`ThreedEditor`), no React tree.
- `map2d`: the real 2D editor content (`StaticMapContent` →
  `NodeAnnotationStatic` and the per-type nodes), in the app's redux store
  left in its initial state.

```
harness/
├── scene3d/
│   ├── index.html              # page: one container for the canvas
│   └── main.js                 # instantiates ThreedEditor, exposes window.__harness
├── map2d/
│   ├── index.html              # page: one container for the svg
│   ├── main.jsx                # mounts Map2d, exposes window.__harness
│   └── Map2d.jsx               # providers + svg + StaticMapContent
├── shared/
│   └── sceneToEditorInputs.js  # scene (metres) → BaseMap instances + annotations
├── scenes/                     # scene descriptions (JSON)
│   └── annotations2d/          # one 2D example per annotation type
├── assets/                     # images used by the scenes
└── render.mjs                  # Node: scene.json → PNG (headless Chromium)
```

## Isolation rules

- `harness/` imports `src/` (through the `Features/…` / `App/…` aliases);
  **`src/` never imports `harness/`** — enforced by `no-restricted-imports` in
  `eslint.config.js`.
- It is not an entry of the production build (`vite build` only builds
  `index.html`), so nothing here ends up in `dist/` nor in the PWA precache.
- Playwright is deliberately **not** a dependency of the repo. `render.mjs`
  needs it installed where it runs (global install, or an environment that
  ships it).

## Usage

Render a PNG (starts its own Vite server on a free port):

```bash
node harness/render.mjs harness/scenes/wall2m.json output/wall2m.png
```

Render every scene of a folder (sub-folders included), one PNG per scene:

```bash
node harness/render.mjs harness/scenes/annotations2d output/annotations2d
```

Look at a scene in a browser, with the dev server running (`npm run dev`):

```
http://localhost:5173/harness/scene3d/index.html?scene=wall2m
http://localhost:5173/harness/map2d/index.html?scene=annotations2d/POLYGON
```

## Scene format

Lengths are in metres. `kind` picks the page: `"scene3d"` (default) or
`"map2d"`.

### Common fields

| Field         | Meaning                                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------- |
| `size`        | `{ width, height, pixelRatio }` of the image (CSS px). Default 1600 x 1000 @2.                                 |
| `background`  | CSS colour behind the scene (`"transparent"` in 3D only). Default: the app background.                         |
| `baseMaps`    | White pages: `{ id, widthM, heightM, meterByPx?, orientation?, angleDeg?, position? }`, centred on `position`. |
| `annotations` | The app's annotation model, with `baseMapId` and its geometry in metres (see below).                           |
| `grid`        | « Grille » command: `{ enabled, stepM, dynamic }`.                                                             |

### `scene3d` only

World frame: Y is up, a horizontal base map lies in the XZ plane.

| Field        | Meaning                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------ |
| `renderMode` | `STANDARD` (default), `REALISTIC`, `PHOTOREAL`, `AQUARELLE`.                               |
| `figure`     | « Personnage » command: `{ imageUrl, heightM, position: [x, y, z] }` (feet, world).        |
| `frame`      | User frame: `{ origin: [x, y, z], yawDeg }` (grid plane, axes).                            |
| `showAxes`   | Show the axes of the user frame.                                                           |
| `camera`     | `{ position: [x, y, z], target: [x, y, z] }`. Without it, the camera fits the annotations. |

`figure.imageUrl` is any URL the Vite server serves, e.g. an image of this
folder (`/harness/assets/figure.png`) or of an organisation
(`/src/Data/<org>/assets/scaleFigures/<file>.png`, gitignored).

### `map2d` only

The first base map is the one displayed.

| Field              | Meaning                                                                            |
| ------------------ | ---------------------------------------------------------------------------------- |
| `view`             | `{ centerM: [x, y], widthM }`: what the image frames. Default: the whole base map. |
| `hideBaseMapImage` | Leave the base map image out (annotations on the background colour).               |

Sizes given in px by the app (PX stroke widths, texts, markers, PX points)
are screen px of the image, like in the 2D editor at that framing.

### Annotation geometry

An annotation is the app's own model (`type`, `strokeColor`, `fillColor`,
`height`…) on top of the defaults of its drawing shape
(`DRAWING_SHAPE_CONFIG`; `drawingShape` defaults to `type`). Its geometry is
given in metres from the **centre** of the base map, x to the right of the
sheet and y down the sheet (world X / world Z on a horizontal base map with
no rotation), in the `…M` twin of the field the renderers read:

| Field                                                         | Becomes      | Used by                                                             |
| ------------------------------------------------------------- | ------------ | ------------------------------------------------------------------- |
| `pointsM: [[x, y], …]`                                        | `points`     | POLYLINE, POLYGON, STRIP, LINEAR_LAYOUT, COTE, RULER, BASE_MAP_LINK |
| `cutsM: [[[x, y], …], …]`                                     | `cuts`       | holes of a POLYGON                                                  |
| `pointM: [x, y]`                                              | `point`      | MARKER, POINT, DETAIL, DISC, PHOTO, REVOLUTION_AXIS (and placement) |
| `targetPointM` / `labelPointM` / `elbowPointM` / `textPointM` | same, no `M` | LABEL, FREE_TEXT                                                    |
| `bboxM: { x, y, width, height }` (top-left corner)            | `bbox`       | RECTANGLE, IMAGE                                                    |

A point may also be `{ x, y, …pointFields }`, e.g. `type: "circle"` for the
middle point of an arc.

## 2D annotation catalogue

`scenes/annotations2d/` holds one scene per annotation type the 2D editor
draws: MARKER, POINT, POLYLINE (plain / dashed / thick, arcs, closed),
POLYGON (plain, hatched, holes, with its label), RECTANGLE, DISC, STRIP,
OPENING (door / window / gap), CIRCULATION, LINEAR_LAYOUT, COTE, RULER, TEXT,
LABEL, FREE_TEXT, DETAIL, IMAGE, BASE_MAP_LINK, REVOLUTION_AXIS,
REVOLUTION_AXIS_PLACEMENT, PHOTO.

Not covered: OBJECT_3D (needs a 3D model file) and BLOCK_INSTANCE (reads its
block from the database).

## Limits

- 3D: the image is the 3D scene only — the frame, legend, title and title
  block of the « Capture » tool are DOM overlays of the app and are not drawn.
  Unlike the app captures, the ground grid is kept in the image.
- 3D: WebGL runs on software rendering in headless Chromium — slower than a
  GPU, and anti-aliasing may differ slightly from a desktop browser.
- 2D: only the static content is drawn — no selection, edit handles nor
  drawing preview (those live in the interaction layer of the editor), and no
  legend.
- 2D: annotations are given already resolved; what the app derives from the
  database (templates, linked entities, base maps a mark leads to) is absent
  unless the scene carries the resulting fields.
