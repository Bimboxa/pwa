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
│   └── annotations/            # annotation catalogue (2D + 3D + quantities)
├── assets/                     # images used by the scenes
├── lib/session.mjs             # Vite server + headless Chromium shared by the scripts
├── render.mjs                  # Node: scene.json → PNG
└── annotationsDoc.mjs          # Node: annotation catalogue → PDF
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
node harness/render.mjs harness/scenes/annotations output/annotations
```

Look at a scene in a browser, with the dev server running (`npm run dev`):

```
http://localhost:5173/harness/scene3d/index.html?scene=wall2m
http://localhost:5173/harness/map2d/index.html?scene=annotations/18_POLYGON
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

## Annotation catalogue

`scenes/annotations/` holds one entry per annotation variant the app
handles: points, lines (walls, openings, circulation), surfaces (polygons,
rectangles, discs, strips, layouts, revolutions), dimensions and texts,
construction helpers. An entry is a `map2d` scene plus:

| Field       | Meaning                                                                                                                                                                                                        |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `doc`       | `{ group, title, description, keyFields, measuredId?, notes?, theory?, pieces? }` — texts of the document, in French like the app.                                                                             |
| `theory`    | `{ <qty>: { value, formula } }` expected quantities (`length`, `surface`, `surfaceDeveloped`, `surfaceVpp`, `count`, `subtractedSurface`), or `{ enabled: false }`.                                            |
| `threed`    | `false`, or `{ camera?, renderMode? }` for the 3D twin of the entry.                                                                                                                                           |
| `operation` | A command of the app run on the scene before it is drawn and measured (below). `doc.pieces: [{ label, theory }]` then gives the theory of each annotation it leaves, from the largest surface to the smallest. |

### Operations

The cut commands of the app are services working on the database: the
harness stores the scene in the page's own IndexedDB the way the app does
(`db.points` normalized, annotations holding references), runs the real
service on the loaded 3D editor, and reads the rows back
(`scene3d/runOperation.js`).

| `operation`                                                                                | Command                                                                      |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| `{ type: "CUT_BY_ANNOTATION", cutterId }`                                                  | « Couper »: the cutter (a plane, an open surface or a volume) cuts its hosts |
| `{ type: "RECT_OPENING", position, normal, viewDirection, width, height, depth, anchor? }` | « Ouverture rectangulaire » (world coordinates, metres, +Y up)               |

What the app derives from relations at read time is given directly on the
annotation instead: `subtractionTargets` (live subtraction), `openings`
(openings glued on a wall), `revolutionAxisPointsM` / `revolutionPhi` (axis
of a revolution), `profileLinesM` (section swept along a line).

Build the document — 2D image, 3D image, key fields, and the quantities the
app computes (`getAnnotationQties`) next to the expected ones:

```bash
node harness/annotationsDoc.mjs harness/scenes/annotations output/annotations-doc
```

It writes `annotations.pdf`, `annotations.html`, `report.json` and the
images, and exits with code 1 when a computed quantity is more than 0.5 % off
its theory. The theoretical values are written by hand in the entries: they
must stay independent of the app code they check.

`assets/site-photo.jpg` (IMAGE entry) is a placeholder: replace it with a
real site photo.

Not covered: OBJECT_3D (needs a 3D model file), BLOCK_INSTANCE (reads its
block from the database), and what the app derives from other rows at read
time and that the harness does not rebuild: the quantity deductions of
glued openings and of planar subtractions, shells, stairs, iso height lines,
surface cuts (H / V), intersections.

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
