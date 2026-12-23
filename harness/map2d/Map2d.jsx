import { Provider } from "react-redux";

import { ThemeProvider } from "@mui/material/styles";
import { CssBaseline } from "@mui/material";

import StaticMapContent from "Features/mapEditor/components/StaticMapContent";
import { InteractionProvider } from "Features/mapEditor/context/InteractionContext";

import store from "App/store";
import theme from "Styles/theme";
import {
  MapZoomContext,
  createMapZoomStore,
} from "Features/mapEditorGeneric/hooks/useMapZoom";
import {
  MapCameraContext,
  createMapCameraStore,
} from "Features/mapEditorGeneric/hooks/useMapCamera";
import { PxSizingContext } from "Features/mapEditorGeneric/hooks/usePxSizing";

import sceneToEditorInputs from "../shared/sceneToEditorInputs";

// background.default of the app theme (what shows around the base map)
const DEFAULT_BACKGROUND = "#F4F4F8";

// The editor camera sits at zoom 1: the whole scale is carried by the base
// map pose (containerK), like a freshly opened base map.
const mapZoomStore = createMapZoomStore(1);
let viewportSize = { width: 0, height: 0 };
const mapCameraStore = createMapCameraStore(() => ({
  x: 0,
  y: 0,
  k: 1,
  getViewportSize: () => viewportSize,
}));

// `view`: { centerM: [x, y], widthM } in metres from the centre of the base
// map (same frame as pointsM). Default: the whole base map.
function getBasePose({ view, baseMap, size }) {
  const { width: imageWidth, height: imageHeight } = baseMap.getImageSize();
  const widthM = view?.widthM ?? imageWidth * baseMap.meterByPx;
  const [cxM, cyM] = view?.centerM ?? [0, 0];
  const k = size.width / (widthM / baseMap.meterByPx);
  const cx = imageWidth / 2 + cxM / baseMap.meterByPx;
  const cy = imageHeight / 2 + cyM / baseMap.meterByPx;
  return { x: size.width / 2 - cx * k, y: size.height / 2 - cy * k, k };
}

export default function Map2d({ scene, size }) {
  // data

  viewportSize = size;

  const { baseMaps, annotations } = sceneToEditorInputs(scene);
  const baseMap = baseMaps[0];
  const basePose = getBasePose({ view: scene.view, baseMap, size });

  // render

  return (
    <Provider store={store}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <InteractionProvider>
          <MapZoomContext.Provider value={mapZoomStore}>
            <MapCameraContext.Provider value={mapCameraStore}>
              <PxSizingContext.Provider value="SCREEN">
                <svg
                  width={size.width}
                  height={size.height}
                  style={{
                    display: "block",
                    "--map-zoom": 1,
                    background: scene.background ?? DEFAULT_BACKGROUND,
                  }}
                >
                  <StaticMapContent
                    basePose={basePose}
                    baseMapImageUrl={baseMap.image.imageUrlClient}
                    baseMapImageSize={baseMap.getImageSize()}
                    baseMapMeterByPx={baseMap.meterByPx}
                    annotations={annotations}
                    hideBaseMapImage={scene.hideBaseMapImage}
                  />
                </svg>
              </PxSizingContext.Provider>
            </MapCameraContext.Provider>
          </MapZoomContext.Provider>
        </InteractionProvider>
      </ThemeProvider>
    </Provider>
  );
}
