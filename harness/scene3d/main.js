import { DefaultLoadingManager } from "three";

import ThreedEditor from "Features/threedEditor/js/ThreedEditor";

import sceneToEditorInputs from "../shared/sceneToEditorInputs";

import runOperation from "./runOperation";

// Standalone page that renders a declarative scene with the REAL 3D editor
// classes (ThreedEditor / SceneManager and its managers), without the app:
// no React, no redux store, no database, no sign-in.
//
// - In a browser: /harness/scene3d/index.html?scene=<name> loads
//   /harness/scenes/<name>.json and shows it (orbit with the mouse).
// - Headless: harness/render.mjs calls window.__harness.render(scene) and
//   writes the PNG it returns.
//
// Nothing under src/ may import this folder (see harness/README.md).

const DEFAULT_SIZE = { width: 1600, height: 1000, pixelRatio: 2 };
// background.default of the app theme (what shows behind the 3D canvas)
const DEFAULT_BACKGROUND = "#F4F4F8";
const LOADS_TIMEOUT_MS = 15000;
const SETTLE_FRAMES = 3;

const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

// --- pending three.js loads (base map textures, character image) ---
// Every TextureLoader of the scene classes reports to DefaultLoadingManager.
let pendingLoads = 0;
const { itemStart, itemEnd } = DefaultLoadingManager;
DefaultLoadingManager.itemStart = (url) => {
  pendingLoads += 1;
  itemStart(url);
};
DefaultLoadingManager.itemEnd = (url) => {
  pendingLoads -= 1;
  itemEnd(url);
};

// Loaded = no pending asset and no annotation still awaiting its CSG carve
// (subtractions and glued openings are carved after the first build).
async function waitForLoads(annotationIds = []) {
  const deadline = performance.now() + LOADS_TIMEOUT_MS;
  const manager = editor.sceneManager.annotationsManager;
  let quietFrames = 0;
  while (quietFrames < SETTLE_FRAMES) {
    if (performance.now() > deadline) {
      throw new Error("[harness] timed out waiting for the scene assets");
    }
    await nextFrame();
    const isQuiet =
      pendingLoads === 0 &&
      !annotationIds.some((id) => manager.isCarvePending(id));
    quietFrames = isQuiet ? quietFrames + 1 : 0;
  }
}

// --- scene ---

let editor = null;

function createEditor({ width, height }) {
  const containerEl = document.getElementById("scene");
  containerEl.style.width = `${width}px`;
  containerEl.style.height = `${height}px`;
  if (editor) {
    editor.dispose();
    containerEl.replaceChildren();
  }
  editor = new ThreedEditor({ containerEl, onRendererIsReady: () => {} });
  editor.init();
  return editor;
}

// Same build options as useAutoLoadAnnotationsInThreedEditor for a render
// mode (the materials depend on them).
function getBuildOptions(renderMode) {
  return {
    disableOpacity: false,
    antiAliasingShrink: true,
    realisticShading: renderMode === "REALISTIC" || renderMode === "PHOTOREAL",
    photorealShading: renderMode === "PHOTOREAL",
    aquarelleShading: renderMode === "AQUARELLE",
  };
}

async function loadScene(scene) {
  const size = { ...DEFAULT_SIZE, ...scene.size };
  const { sceneManager } = createEditor(size);
  const renderMode = scene.renderMode ?? "STANDARD";
  const { baseMaps, annotations } = sceneToEditorInputs(scene);

  sceneManager.renderModeManager.setMode(renderMode);
  editor.loadMaps(baseMaps);
  editor.loadAnnotations(annotations, getBuildOptions(renderMode));

  const frame = { origin: [0, 0, 0], yawDeg: 0, ...scene.frame };

  const grid = scene.grid ?? {};
  sceneManager.groundGridManager.setSettings({
    stepM: grid.stepM ?? 1,
    dynamic: Boolean(grid.dynamic),
  });
  sceneManager.groundGridManager.setFrame(frame);
  sceneManager.groundGridManager.setEnabled(Boolean(grid.enabled));

  const figure = scene.figure ?? {};
  sceneManager.scaleFigureManager.setFigure({
    imageUrl: figure.imageUrl,
    heightM: figure.heightM,
  });
  sceneManager.scaleFigureManager.setPosition(figure.position ?? frame.origin);
  sceneManager.scaleFigureManager.setEnabled(
    Boolean(figure.enabled ?? figure.imageUrl)
  );

  sceneManager.axes.position.set(...frame.origin);
  sceneManager.axes.rotation.y = (frame.yawDeg * Math.PI) / 180;
  sceneManager.axes.visible = Boolean(scene.showAxes);

  if (scene.camera) {
    const [px, py, pz] = scene.camera.position;
    const [tx, ty, tz] = scene.camera.target;
    sceneManager.controlsManager.applyPoseInstant({
      position: { x: px, y: py, z: pz },
      target: { x: tx, y: ty, z: tz },
    });
  } else {
    editor.fitToAnnotations();
  }

  await waitForLoads(annotations.map(({ id }) => id));
  sceneManager.controlsManager.syncCameraNow();
  editor.renderScene();
  return size;
}

// The renderer keeps no drawing buffer: render and read the canvas in the
// same task (like snapshotThreedCanvasForCapture). The WebGL canvas is
// transparent (in the app the page shows through): it is flattened on
// `background` unless that is "transparent".
function toPngDataUrl({ pixelRatio, background }) {
  const { renderer } = editor.sceneManager;
  const prevRatio = renderer.getPixelRatio();
  try {
    renderer.setPixelRatio(pixelRatio);
    editor.sceneManager.renderScene();
    const source = renderer.domElement;
    if (background === "transparent") return source.toDataURL("image/png");
    const flat = document.createElement("canvas");
    flat.width = source.width;
    flat.height = source.height;
    const ctx = flat.getContext("2d");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, flat.width, flat.height);
    ctx.drawImage(source, 0, 0);
    return flat.toDataURL("image/png");
  } finally {
    renderer.setPixelRatio(prevRatio);
    editor.sceneManager.renderScene();
  }
}

window.__harness = {
  // scene (plain object) → { dataUrl } (PNG), see harness/render.mjs
  async render(scene) {
    const size = await loadScene(scene);
    const dataUrl = toPngDataUrl({
      pixelRatio: size.pixelRatio,
      background: scene.background ?? DEFAULT_BACKGROUND,
    });
    return { dataUrl };
  },

  // scene with an `operation` → { result, annotations }: runs a command of
  // the app on the loaded scene and returns the resolved annotations it
  // leaves, see harness/scene3d/runOperation.js
  async operate(scene) {
    await loadScene(scene);
    return runOperation({ scene, editor });
  },
};

// Interactive use: ?scene=<name>
const sceneName = new URLSearchParams(window.location.search).get("scene");
if (sceneName) {
  fetch(`/harness/scenes/${sceneName}.json`)
    .then((response) => response.json())
    .then(loadScene)
    .catch((error) => console.error("[harness]", error));
}
