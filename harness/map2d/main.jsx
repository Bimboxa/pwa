import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";

import { createRoot } from "react-dom/client";

import { setAppConfig } from "Features/appConfig/appConfigSlice";
import {
  setEditorGridEnabled,
  setEditorGridStepM,
  setEditorGridDynamic,
} from "Features/editorGrid/editorGridSlice";

import store from "App/store";
import getAppConfigDefault from "Features/appConfig/services/getAppConfigDefault";
import resolveAppConfig from "Features/appConfig/utils/resolveAppConfig";
import getAnnotationQties from "Features/annotations/utils/getAnnotationQties";
import computeSubtractedSurfaceM2Async from "Features/threedEditor/js/utilsAnnotationsManager/computeSubtractedSurfaceM2Async";
import getBaseMapForRender from "Features/threedEditor/js/utilsAnnotationsManager/getBaseMapForRender";

import Map2d from "./Map2d";
import sceneToEditorInputs from "../shared/sceneToEditorInputs";

// Standalone page that renders a declarative scene with the REAL 2D editor
// content (StaticMapContent → NodeAnnotationStatic and the per-type nodes),
// without the app shell: no routing, no database rows, no sign-in, no
// interaction layer. The redux store is the app's own, in its initial state.
//
// - In a browser: /harness/map2d/index.html?scene=<path under scenes/>.
// - Headless: harness/render.mjs calls window.__harness.render(scene) and
//   screenshots the element it names.
//
// Nothing under src/ may import this folder (see harness/README.md).

const DEFAULT_SIZE = { width: 1600, height: 1000, pixelRatio: 2 };
const SETTLE_FRAMES = 4;

const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

let appConfigReady = null;
function ensureAppConfig() {
  if (!appConfigReady) {
    appConfigReady = getAppConfigDefault({
      configCode: import.meta.env.VITE_CONFIG_CODE,
    })
      .then(resolveAppConfig)
      .then((appConfig) => store.dispatch(setAppConfig(appConfig)));
  }
  return appConfigReady;
}

async function waitForAssets(containerEl) {
  await document.fonts.ready;
  for (let i = 0; i < SETTLE_FRAMES; i += 1) await nextFrame();
  const images = [...containerEl.querySelectorAll("image, img")];
  await Promise.all(
    images.map((el) => (el.decode ? el.decode().catch(() => {}) : null))
  );
  for (let i = 0; i < SETTLE_FRAMES; i += 1) await nextFrame();
}

let root = null;

async function loadScene(scene) {
  const size = { ...DEFAULT_SIZE, ...scene.size };
  await ensureAppConfig();

  const grid = scene.grid ?? {};
  store.dispatch(setEditorGridStepM(grid.stepM ?? 1));
  store.dispatch(setEditorGridDynamic(Boolean(grid.dynamic)));
  store.dispatch(setEditorGridEnabled(Boolean(grid.enabled)));

  const containerEl = document.getElementById("scene");
  containerEl.style.width = `${size.width}px`;
  containerEl.style.height = `${size.height}px`;
  if (!root) root = createRoot(containerEl);
  root.render(<Map2d key={Date.now()} scene={scene} size={size} />);
  await waitForAssets(containerEl);
  return size;
}

window.__harness = {
  // scene (plain object) → { selector } of the element to screenshot, see
  // harness/render.mjs
  async render(scene) {
    await loadScene(scene);
    return { selector: "#scene" };
  },

  // scene → [{ id, type, annotation, qties, carved }]: the quantities the
  // app computes for each annotation (getAnnotationQties), on the same
  // resolved annotations as the ones drawn. `carved`: for an annotation with
  // subtraction targets, the result of its 3D carve ({ carvedM2, removedM2 }:
  // useAnnotationsV2 takes removedM2 off the surface of a carved sheet or
  // revolution).
  measure(scene) {
    const { baseMaps, annotations } = sceneToEditorInputs(scene);
    const baseMapsById = Object.fromEntries(baseMaps.map((b) => [b.id, b]));
    return Promise.all(
      annotations.map(async (annotation) => {
        const baseMap = baseMapsById[annotation.baseMapId];
        const qties = getAnnotationQties({
          annotation,
          meterByPx: baseMap.meterByPx,
          imageSize: baseMap.getImageSize(),
        });
        const carved = annotation.subtractionTargets?.length
          ? await computeSubtractedSurfaceM2Async(
              annotation,
              getBaseMapForRender(baseMap),
              annotation.subtractionTargets
            )
          : null;
        return {
          id: annotation.id,
          type: annotation.type,
          annotation,
          qties,
          carved,
        };
      })
    );
  },
};

// Interactive use: ?scene=<path under harness/scenes, without .json>
const sceneName = new URLSearchParams(window.location.search).get("scene");
if (sceneName) {
  fetch(`/harness/scenes/${sceneName}.json`)
    .then((response) => response.json())
    .then(loadScene)
    .catch((error) => console.error("[harness]", error));
}
