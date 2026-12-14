import { BRUSH_MAX_ALL_PARTS } from "Features/meshPaint/constants/meshPaintConstants";
import { EDGE_SCOPE_MODES } from "Features/meshPaint/constants/edgeScopeModes";
import { getHostPartData } from "Features/meshPaint/js/buildHostPartIndexFromObject";
import { getScopeLoop } from "Features/meshPaint/services/getMeshBrushAllPartsPlan";
import listHostEdgeParts from "Features/meshPaint/utils/listHostEdgeParts";

/**
 * Edges one click of the link brush covers under the edge scope
 * (mapEditor.edgeScopeMode, ToggleEdgeScope) — the same reading as the
 * « Pinceau » (getMeshBrushAllPartsPlan), on the DISPLAYED object of the host:
 * - CONTINUOUS: the edges of the loop (outer contour or hole) the clicked
 *   edge lies on, read on the face under the cursor (`hitNormal`), else on
 *   the flat face parallel to the plan;
 * - ANNOTATION: every edge of the host.
 *
 * @returns {{parts: object[], hash: string|null, tooMany: boolean}|null}
 *   parts: LocalEdges (base-map-local meters). Null: the plain click stands
 *   (scope « segment », host not built, no loop under the clicked edge).
 */
export default function getLinkBrushEdgeScopeParts({
  sceneManager,
  hostId,
  baseMapId,
  clickedPart,
  smoothAngleDeg = 0,
  minFoldDeg = 0,
  edgeScopeMode,
  hitNormal = null,
}) {
  if (!clickedPart || edgeScopeMode === EDGE_SCOPE_MODES.SEGMENT) return null;
  const imagesManager = sceneManager?.imagesManager;
  const annotationsManager = sceneManager?.annotationsManager;
  const root = annotationsManager?.annotationsObjectsMap?.[hostId] ?? null;
  const group = imagesManager?.getGroup?.(baseMapId) ?? null;
  if (!root || !group) return null;
  const source = annotationsManager.getAnnotationSource?.(hostId);
  const data = getHostPartData({
    root,
    group,
    source,
    baseMap: imagesManager.baseMapsMap?.[baseMapId],
  });
  if (!data) return null;

  let loop = null;
  if (edgeScopeMode === EDGE_SCOPE_MODES.CONTINUOUS) {
    loop = getScopeLoop({
      index: data.getIndex(),
      clickedPart,
      hitNormal,
      isMesh3d: Boolean(source?.isMesh3d),
    });
    if (!loop) return null;
  }
  const { parts, tooMany } = listHostEdgeParts(data.getIndex(), {
    smoothAngleDeg,
    minFoldDeg,
    maxParts: BRUSH_MAX_ALL_PARTS,
    loop,
  });
  return { parts, hash: data.hash ?? null, tooMany };
}
