import BaseMap from "Features/baseMaps/js/BaseMap";
import createWhitePageImage from "Features/baseMaps/utils/createWhitePageImage";

// Declarative scene → the inputs the real 3D editor loaders expect
// (ThreedEditor.loadMaps / loadAnnotations): BaseMap instances and resolved
// annotations (points in REFERENCE pixels of their base map).
//
// The scene speaks metres; pixels only exist because the app's data model
// stores annotation points in base map pixels.

const DEFAULT_METER_BY_PX = 0.01;

// A white page base map of widthM x heightM metres, centred on its
// `position` (same record shape as a « Page blanche » of the app).
function toBaseMap(spec) {
  const meterByPx = spec.meterByPx > 0 ? spec.meterByPx : DEFAULT_METER_BY_PX;
  const imageSize = {
    width: Math.round(spec.widthM / meterByPx),
    height: Math.round(spec.heightM / meterByPx),
  };
  return new BaseMap({
    id: spec.id,
    name: spec.name ?? spec.id,
    image: createWhitePageImage({ imageSize }),
    meterByPx,
    whitePage: {},
    refWidth: imageSize.width,
    refHeight: imageSize.height,
    orientation: spec.orientation ?? "HORIZONTAL",
    angleDeg: spec.angleDeg ?? 0,
    position: spec.position ?? { x: 0, y: 0, z: 0 },
  });
}

// `pointsM`: [[x, y], …] in metres from the CENTRE of the base map, x to the
// right of the sheet and y down the sheet. On a HORIZONTAL base map with no
// rotation that is world X / world Z.
// Every other field is passed through as is: it is the app's own annotation
// model (type, height, strokeColor, fillColor, shape3D…).
function toAnnotation(spec, index, baseMapsById) {
  const { pointsM, ...fields } = spec;
  const baseMap = baseMapsById[spec.baseMapId];
  if (!baseMap) {
    throw new Error(
      `[harness] annotation #${index}: unknown baseMapId "${spec.baseMapId}"`
    );
  }
  const id = spec.id ?? `annotation-${index}`;
  const { width, height } = baseMap.getImageSize();
  const points = (pointsM ?? []).map(([xM, yM], i) => ({
    id: `${id}-p${i}`,
    x: width / 2 + xM / baseMap.meterByPx,
    y: height / 2 + yM / baseMap.meterByPx,
  }));
  return { ...fields, id, points };
}

export default function sceneToEditorInputs(scene) {
  const baseMaps = (scene.baseMaps ?? []).map(toBaseMap);
  const baseMapsById = Object.fromEntries(baseMaps.map((b) => [b.id, b]));
  const annotations = (scene.annotations ?? []).map((spec, index) =>
    toAnnotation(spec, index, baseMapsById)
  );
  return { baseMaps, annotations };
}
