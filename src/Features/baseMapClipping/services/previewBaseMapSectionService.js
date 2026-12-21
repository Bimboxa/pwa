import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";

import getMeshSectionPolylines from "../utils/getMeshSectionPolylines";
import splitPolylinesByOverlap from "../utils/splitPolylinesByOverlap";

import collectSectionCloudsService from "./collectSectionCloudsService";
import collectSectionMeshesService from "./collectSectionMeshesService";
import getBaseMapExistingSegmentsService from "./getBaseMapExistingSegmentsService";
import vectorizeLocalScanSectionService from "./vectorizeLocalScanSectionService";

// Preview of « Vectoriser » for a base map — nothing is written:
//   - "MESHES": the exact section of the 3D content (annotations, 3D
//     objects, meshes, GLB scenes) by the PLANE of the base map;
//   - "CLOUD": the lines of the point clouds in the layer of its clipping
//     box seen from the camera (`range`, getVisibleClipLayerRange).
// Each source comes as parts (splitPolylinesByOverlap): the portions lying
// on lines already drawn on the base map are flagged `duplicate`.
//
// baseMap: BaseMap instance (image size, scale, pose).
// → { status: "OK" | "NO_SCALE", widthM, heightM, existingSegments,
//     sources: { MESHES: {parts}, CLOUD: {parts, status} } }
//   CLOUD status: "OK" | "NO_CLOUD" | "NO_POINT" | "NO_LINE".
export default async function previewBaseMapSectionService({
  baseMap,
  range,
  scopeId,
}) {
  const { width, height } = baseMap.getImageSize?.() ?? {};
  const meterByPx = baseMap.getMeterByPx?.();
  if (!(width > 0) || !(height > 0) || !(meterByPx > 0)) {
    return { status: "NO_SCALE" };
  }
  const page = { ...getBaseMapTransform(baseMap), width, height, meterByPx };
  const widthM = width * meterByPx;
  const heightM = height * meterByPx;

  const existingSegments = await getBaseMapExistingSegmentsService({
    baseMapId: baseMap.id,
    scopeId,
    widthM,
    heightM,
  });

  const meshSection = getMeshSectionPolylines({
    meshes: collectSectionMeshesService(),
    page,
  });

  const cloud = { polylines: [], status: "OK" };
  const { clouds, release } = await collectSectionCloudsService(
    baseMap.projectId
  );
  try {
    if (!clouds.length) cloud.status = "NO_CLOUD";
    else {
      const vectorized = await vectorizeLocalScanSectionService({
        clouds,
        page,
        range,
      });
      cloud.polylines = vectorized.polylines;
      if (!vectorized.pointCount) cloud.status = "NO_POINT";
      else if (!vectorized.polylines.length) cloud.status = "NO_LINE";
    }
  } finally {
    release();
  }

  return {
    status: "OK",
    widthM,
    heightM,
    existingSegments,
    sources: {
      MESHES: {
        parts: splitPolylinesByOverlap(meshSection.polylines, existingSegments),
      },
      CLOUD: {
        parts: splitPolylinesByOverlap(cloud.polylines, existingSegments),
        status: cloud.status,
      },
    },
  };
}
