import {
  BRUSH_MAX_ALL_PARTS,
  MESH_PAINT_PART_TYPES,
} from "Features/meshPaint/constants/meshPaintConstants";
import { getHostPartData } from "Features/meshPaint/js/buildHostPartIndexFromObject";
import findEdgeLoop, {
  isEdgeOnLoop,
} from "Features/meshPaint/utils/findEdgeLoop";
import getMeshPaintMetrics from "Features/meshPaint/utils/getMeshPaintMetrics";
import listHostEdgeParts from "Features/meshPaint/utils/listHostEdgeParts";
import listHostFaceParts from "Features/meshPaint/utils/listHostFaceParts";
import planPaintAllParts from "Features/meshPaint/utils/planPaintAllParts";

// Edge scope « continuous »: the loop is read on the face under the cursor
// (`hitNormal`) when the clicked edge lies on its contour, else on a face
// parallel to the plan (|cos| between its normal and the reference normal).
const LOOP_FACE_MIN_ALIGNMENT = 0.99;
const LOOP_HIT_FACE_MIN_ALIGNMENT = 0.95;

// Loop of the edge scope « continuous » for the clicked edge, or null (the
// plain click then stands).
export function getScopeLoop({ index, clickedPart, hitNormal, isMesh3d }) {
  const points = clickedPart.points;
  if (hitNormal) {
    const loop =
      findEdgeLoop(index, points, {
        preferNormal: hitNormal,
        minAlignment: LOOP_HIT_FACE_MIN_ALIGNMENT,
      })?.loop ?? null;
    // An edge only touching the face (the rim of a cylinder seen from its
    // side facet) is not part of its contour.
    if (loop && isEdgeOnLoop(points, loop)) return loop;
  }
  if (isMesh3d) return null;
  return (
    findEdgeLoop(index, points, { minAlignment: LOOP_FACE_MIN_ALIGNMENT })
      ?.loop ?? null
  );
}

/**
 * three adapter of « Peindre toutes les faces de l'annotation » / « Peindre
 * toutes les arêtes de l'annotation »: what one brush click does on the
 * DISPLAYED object of a host (planPaintAllParts over listHostFaceParts /
 * listHostEdgeParts) — shared by the hover (preview, cursor label) and by
 * the commit (after the host lost its anti-aliasing shrink).
 *
 * A host that is not built (hidden: its paints are still clickable) has no
 * part to list: the plan then covers the clicked part only — and still
 * removes every part of that type and of the armed template on a REMOVED
 * click.
 *
 * @param {object} params
 * @param {object} params.sceneManager
 * @param {"FACE"|"EDGE"} params.partType - the brush's part type
 * @param {string} params.hostId
 * @param {string} params.baseMapId
 * @param {object} params.clickedPart - local geometry of the clicked part
 * @param {{x, y, z}|null} [params.viewDir] - click ray direction (local;
 *   faces of open hosts)
 * @param {object[]} params.rows - effective paint rows of the base map
 * @param {string} params.templateId - the armed template
 * @param {number} [params.smoothAngleDeg] - « Sélection de face » angle
 * @param {number} [params.minFoldDeg] - edges: leave out those folding by
 *   this angle or less (« Ignorer les arêtes de facettes »; 0: none)
 * @param {"ANNOTATION"|"LOOP"} [params.edgeScope] - edges only. "LOOP" (edge
 *   scope « continuous »): the parts are the edges of the loop — outer
 *   contour or hole — the clicked edge lies on, read on the face under the
 *   cursor (`hitNormal`), else on the flat face parallel to the plan; null
 *   when there is no such loop (an edge of a 3D mesh hovered from the void,
 *   a host that is not built): the plain click then stands.
 * @param {{x, y, z}|null} [params.hitNormal] - local normal of the face of
 *   the host under the cursor (edge scope "LOOP")
 * @returns {(ReturnType<typeof planPaintAllParts> & {metrics: object,
 *   hash: string|null, isClickedFromIndex: boolean}) | null} null without
 *   frame metrics; hash: geometry hash of the host the parts were read on
 *   (null: host not built); isClickedFromIndex: add[0] is a part of that
 *   host object (not the picked geometry of an unknown part).
 */
export default function getMeshBrushAllPartsPlan({
  sceneManager,
  partType,
  hostId,
  baseMapId,
  clickedPart,
  viewDir = null,
  rows,
  templateId,
  smoothAngleDeg = 0,
  minFoldDeg = 0,
  edgeScope = "ANNOTATION",
  hitNormal = null,
}) {
  const imagesManager = sceneManager?.imagesManager;
  const annotationsManager = sceneManager?.annotationsManager;
  const baseMap = imagesManager?.baseMapsMap?.[baseMapId];
  const metrics = getMeshPaintMetrics(baseMap);
  if (!metrics || !clickedPart) return null;

  const root = annotationsManager?.annotationsObjectsMap?.[hostId] ?? null;
  const group = imagesManager.getGroup?.(baseMapId) ?? null;
  const data =
    root && group
      ? getHostPartData({
          root,
          group,
          source: annotationsManager.getAnnotationSource?.(hostId),
          baseMap,
        })
      : null;

  const isFace = partType === MESH_PAINT_PART_TYPES.FACE;
  const isLoopScope = !isFace && edgeScope === "LOOP";
  let loop = null;
  if (isLoopScope) {
    const source = annotationsManager?.getAnnotationSource?.(hostId);
    if (!data) return null;
    loop = getScopeLoop({
      index: data.getIndex(),
      clickedPart,
      hitNormal,
      isMesh3d: Boolean(source?.isMesh3d),
    });
    if (!loop) return null;
  }
  let listed = { parts: [], clickedIndex: -1, isClosed: true, tooMany: false };
  if (data && isFace) {
    listed = listHostFaceParts(data.getIndex(), {
      smoothAngleDeg,
      clickedFace: clickedPart,
      viewDir,
      maxParts: BRUSH_MAX_ALL_PARTS,
    });
  } else if (data) {
    listed = {
      ...listed,
      ...listHostEdgeParts(data.getIndex(), {
        smoothAngleDeg,
        minFoldDeg,
        maxParts: BRUSH_MAX_ALL_PARTS,
        loop,
      }),
    };
  }

  const plan = planPaintAllParts({
    partType,
    parts: listed.parts,
    clickedIndex: listed.clickedIndex,
    clickedPart,
    isClosed: listed.isClosed,
    hostId,
    baseMapId,
    rows,
    metrics,
    templateId,
    removeListedOnly: isLoopScope,
  });
  // A host with too many parts only refuses a click that would paint them.
  const tooMany = plan.tooMany || (listed.tooMany && plan.action !== "REMOVED");
  return {
    ...plan,
    ...(tooMany
      ? { action: null, add: [], deleteIds: [], removeRows: [] }
      : null),
    tooMany,
    metrics,
    hash: data?.hash ?? null,
    isClickedFromIndex: plan.clickedIndex >= 0,
  };
}
