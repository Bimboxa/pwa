# harness

Dev-only tools that render a **declarative scene** with the real 3D editor
classes, outside the app: no React tree, no redux store, no database, no
sign-in.

```
harness/
├── scene3d/
│   ├── index.html              # page: one container for the canvas
│   ├── main.js                 # instantiates ThreedEditor, exposes window.__harness
│   └── sceneToEditorInputs.js  # scene (metres) → BaseMap instances + annotations
├── scenes/                     # scene descriptions (JSON)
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

Look at a scene in a browser, with the dev server running (`npm run dev`):

```
http://localhost:5173/harness/scene3d/index.html?scene=wall2m
```

## Scene format

Lengths are in metres. World frame of the 3D scene: Y is up, a horizontal
base map lies in the XZ plane.

| Field         | Meaning                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------ |
| `size`        | `{ width, height, pixelRatio }` of the canvas (CSS px). Default 1600 x 1000 @2.                                    |
| `background`  | CSS colour behind the scene, or `"transparent"`. Default: the app background.                                      |
| `renderMode`  | `STANDARD` (default), `REALISTIC`, `PHOTOREAL`, `AQUARELLE`.                                                       |
| `baseMaps`    | White pages: `{ id, widthM, heightM, meterByPx?, orientation?, angleDeg?, position? }`, centred on `position`.     |
| `annotations` | The app's annotation model (`type`, `height`, `strokeColor`…), with `baseMapId` and `pointsM` instead of `points`. |
| `grid`        | « Grille » command: `{ enabled, stepM, dynamic }`.                                                                 |
| `figure`      | « Personnage » command: `{ imageUrl, heightM, position: [x, y, z] }` (feet, world).                                |
| `frame`       | User frame: `{ origin: [x, y, z], yawDeg }` (grid plane, axes).                                                    |
| `showAxes`    | Show the axes of the user frame.                                                                                   |
| `camera`      | `{ position: [x, y, z], target: [x, y, z] }`. Without it, the camera fits the annotations.                         |

`pointsM` is `[[x, y], …]` from the **centre** of the base map, x to the right
of the sheet and y down the sheet — world X / world Z on a horizontal base
map with no rotation.

`figure.imageUrl` is any URL the Vite server serves, e.g. an image of this
folder (`/harness/assets/figure.png`) or of an organisation
(`/src/Data/<org>/assets/scaleFigures/<file>.png`, gitignored).

## Limits

- The image is the 3D scene only: the frame, legend, title and title block of
  the « Capture » tool are DOM overlays of the app and are not drawn.
- Unlike the app captures, the ground grid is kept in the image.
- WebGL runs on software rendering in headless Chromium: slower than a GPU,
  and anti-aliasing may differ slightly from a desktop browser.
