import BaseMap from "Features/baseMaps/js/BaseMap";
import createWhitePageImage from "Features/baseMaps/utils/createWhitePageImage";
import { getPrintZonePxPerPt } from "Features/baseMaps/utils/printZone";
import DRAWING_SHAPE_CONFIG from "Features/annotations/constants/drawingShapeConfig";

// Declarative scene → the inputs the real editors expect (3D:
// ThreedEditor.loadMaps / loadAnnotations; 2D: StaticMapContent): BaseMap
// instances and resolved annotations (geometry in REFERENCE pixels of their
// base map).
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

// Geometry is given in metres from the CENTRE of the base map, x to the
// right of the sheet and y down the sheet (on a HORIZONTAL base map with no
// rotation that is world X / world Z), in the `…M` twin of the field the
// app's resolved annotation carries (what useAnnotationsV2 hands to the
// renderers):
//   pointsM: [[x, y], …]            → points (POLYLINE, POLYGON, STRIP, COTE…)
//     a point may also be { x, y, …pointFields } (type: "circle" for arcs…)
//   cutsM: [[[x, y], …], …]         → cuts (holes)
//   pointM: [x, y]                  → point (MARKER, POINT, DETAIL, DISC…)
//   targetPointM / labelPointM / elbowPointM / textPointM: [x, y]
//                                   → LABEL, FREE_TEXT, TEXT anchors
//   bboxM: { x, y, width, height }  → bbox (RECTANGLE, IMAGE, OBJECT_3D…),
//     x / y being the top-left corner
//   revolutionAxisPointsM: [[x, y], [x, y]] → revolutionAxisPoints, the axis
//     line a REVOLUTION shape turns around (resolved by the app from the
//     axis annotation)
//   profileLinesM: [{ pointsM: [[x, y, height], …] }] → profileLines, the
//     section a POLYLINE sweeps along itself (height in metres)
//   mesh3dM: { vertices: [[x, y, z], …], faces: [{ loop, holes }] }
//     → mesh3d + isMesh3d (z in metres above offsetZ)
//   subtractionTargets / openings: [annotation spec, …] → the resolved
//     annotations carved out of this one in 3D (the app reads them from the
//     subtraction and opening relations)
// Every other field is passed through as is: it is the app's own annotation
// model (type, height, strokeColor, fillColor, shape3D…), on top of the
// defaults of its drawing shape (DRAWING_SHAPE_CONFIG, what a new template
// of the app starts from).
const POINT_FIELDS = ["targetPoint", "labelPoint", "elbowPoint", "textPoint"];

// What useAnnotationsV2 adds to a resolved annotation from its base map
// (name, image size, sizes given in page points).
export function getBaseMapAnnotationProps(baseMap) {
  const { width, height } = baseMap.getImageSize();
  return {
    baseMapName: baseMap.name,
    imageSize: { width, height },
    imageLongSidePx: Math.max(width, height),
    pagePxPerPt: getPrintZonePxPerPt(baseMap.getPrintZone()),
  };
}

function toAnnotation(spec, index, baseMapsById) {
  const baseMap = baseMapsById[spec.baseMapId];
  if (!baseMap) {
    throw new Error(
      `[harness] annotation #${index}: unknown baseMapId "${spec.baseMapId}"`
    );
  }
  const id = spec.id ?? `annotation-${index}`;
  const { width, height } = baseMap.getImageSize();
  const meterByPx = baseMap.meterByPx;

  // helpers

  const toPx = (xM, yM) => ({
    x: width / 2 + xM / meterByPx,
    y: height / 2 + yM / meterByPx,
  });
  const toPoint = (pointM, pointId) => {
    if (Array.isArray(pointM)) return { id: pointId, ...toPx(...pointM) };
    const { x, y, ...pointFields } = pointM;
    return { id: pointId, ...pointFields, ...toPx(x, y) };
  };
  const toRing = (ringM, prefix) =>
    ringM.map((pointM, i) => toPoint(pointM, `${prefix}${i}`));

  // main

  const { pointsM, cutsM, pointM, bboxM, ...fields } = spec;
  const drawingShape = spec.drawingShape ?? spec.type;
  const annotation = {
    ...DRAWING_SHAPE_CONFIG[drawingShape]?.defaults,
    drawingShape,
    ...fields,
    id,
    ...getBaseMapAnnotationProps(baseMap),
  };
  if (pointsM) annotation.points = toRing(pointsM, `${id}-p`);
  if (cutsM) {
    annotation.cuts = cutsM.map((ringM, i) => ({
      id: `${id}-cut${i}`,
      points: toRing(ringM, `${id}-cut${i}-p`),
    }));
  }
  if (pointM) annotation.point = toPoint(pointM, `${id}-p`);
  if (bboxM) {
    annotation.bbox = {
      ...toPx(bboxM.x, bboxM.y),
      width: bboxM.width / meterByPx,
      height: bboxM.height / meterByPx,
    };
  }
  if (fields.revolutionAxisPointsM) {
    annotation.revolutionAxisPoints = toRing(
      fields.revolutionAxisPointsM,
      `${id}-axis`
    );
    delete annotation.revolutionAxisPointsM;
  }
  if (fields.profileLinesM) {
    annotation.profileLines = fields.profileLinesM.map((line, i) => ({
      id: line.id ?? `${id}-profile${i}`,
      ...line,
      pointsM: undefined,
      points: line.pointsM.map(([x, y, pointHeight], j) => ({
        id: `${id}-profile${i}-p${j}`,
        ...toPx(x, y),
        height: pointHeight ?? 0,
      })),
    }));
    delete annotation.profileLinesM;
  }
  if (fields.mesh3dM) {
    annotation.isMesh3d = true;
    annotation.mesh3d = {
      vertices: fields.mesh3dM.vertices.map(([x, y, z]) => {
        const px = toPx(x, y);
        return [px.x / width, px.y / height, z ?? 0];
      }),
      faces: fields.mesh3dM.faces.map((face) => ({
        loop: face.loop,
        holes: face.holes ?? [],
      })),
    };
    delete annotation.mesh3dM;
  }
  ["subtractionTargets", "openings"].forEach((field) => {
    if (!fields[field]) return;
    annotation[field] = fields[field].map((targetSpec, i) =>
      toAnnotation(
        { id: `${id}-${field}${i}`, ...targetSpec },
        `${index}.${field}${i}`,
        baseMapsById
      )
    );
  });
  POINT_FIELDS.forEach((field) => {
    const valueM = fields[`${field}M`];
    if (!valueM) return;
    annotation[field] = toPx(...valueM);
    delete annotation[`${field}M`];
  });
  return annotation;
}

export default function sceneToEditorInputs(scene) {
  const baseMaps = (scene.baseMaps ?? []).map(toBaseMap);
  const baseMapsById = Object.fromEntries(baseMaps.map((b) => [b.id, b]));
  // `resolvedAnnotations`: annotations already in the app's resolved form
  // (the result of an operation, see harness/scene3d), used as they are.
  const annotations =
    scene.resolvedAnnotations ??
    (scene.annotations ?? []).map((spec, index) =>
      toAnnotation(spec, index, baseMapsById)
    );
  return { baseMaps, annotations };
}
