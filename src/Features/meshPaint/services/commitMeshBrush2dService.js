import { nanoid } from "@reduxjs/toolkit";
import { Vector3 } from "three";

import store from "App/store";
import { withUndoGroup } from "App/db/undoManager";

import { removeShrinkExemptAnnotationIds } from "Features/meshPaint/meshPaintSlice";

import collectGroundPolygonsFromScene from "Features/meshPaint/services/collectGroundPolygonsFromScene";
import { isShrinkableAnnotation } from "Features/meshPaint/services/ensureUnshrunkHostObject";
import buildWallBandAnnotationFields from "Features/meshPaint/utils/buildWallBandAnnotationFields";
import classifyMeshBrushLocalPart, {
  BRUSH_2D_KIND,
  BRUSH_2D_REASON,
} from "Features/meshPaint/utils/classifyMeshBrushLocalPart";
import findSamePlace2dAnnotationService from "Features/meshPaint/services/findSamePlace2dAnnotationService";
import getMeshPaintMetrics from "Features/meshPaint/utils/getMeshPaintMetrics";
import matchWallFaceToGroundPolygons from "Features/meshPaint/utils/matchWallFaceToGroundPolygons";
import { alignEdgeDirection } from "Features/meshPaint/utils/meshBrushStrip";
import { commitDrawnFace } from "Features/threedDrawing/services/commitDrawnFaceService";
import { commitDrawnPolyline } from "Features/threedDrawing/services/commitDrawnPolylineService";
import { isTemplatelessBrushDraft } from "Features/meshPaint/utils/meshBrushTools";
import insertOrReusePoints from "Features/threedDrawing/services/insertOrReusePoints";
import buildFaceAnnotationFields from "Features/threedDrawing/utils/buildFaceAnnotationFields";

// « Pinceau » → 2D annotation (mapEditor.meshBrushCreateAnnotation): the
// picked part of a host, re-detected on the un-shrunk object
// (commitMeshBrushTargetService), becomes a regular annotation of the armed
// template when the plan can hold it, instead of a db.meshPaints row.
//
//   WALL_BAND   lateral facet of a thick wall: one vertical POLYLINE band per
//               run of floor polygon sub-edges glued to the facet's foot on
//               the painted side (matchWallFaceToGroundPolygons), bottom =
//               the floor (+ ramp), top = the facet's top. No run → NO_GROUND
//               (the caller shows a toaster, nothing is written — the paint
//               row is NOT a fallback there).
//   FACE_2D     commitDrawnFace (PARALLEL polygon with cuts,
//               exact vertical band, oblique polygon) → else FALLBACK.
//   POLYLINE_2D commitDrawnPolyline (horizontal edge) → else FALLBACK.
//   STRIP_2D    band mode (`asStrip`, edges only): commitDrawnPolyline with a
//               STRIP draft — the edge (horizontal or sloped) is the stored
//               edge of the band, `stripOrientation` its side as previewed
//               on hover (the re-detected edge is first turned to run like
//               `referenceGeometry`, the hovered one). A vertical edge has
//               no band → NO_BAND (nothing written, no paint row either).
//   PAINT       FALLBACK (curved / multi-polygon facet, sloped edge).
//
// Duplicate guard (every kind): before anything is written, the plan is
// searched for a LIVE annotation of the armed template and the same type at
// the same place (findSamePlace2dAnnotationService — the « Détection des
// doublons » criterion). Found → DUPLICATE, nothing written (no paint row
// either: the click is refused, the caller shows a toaster).
//
// Created annotations: the armed template + its listing, the host's layer,
// `autoCreatedFrom: hostId` + `autoGenKind: "MESH_BRUSH"` (provenance only:
// they are independent of the host, unlike a paint row). One click = one
// undo step (withUndoGroup). On success the host's session shrink exemption
// is dropped (the band sits flush on the facet).
//
// Brush without template (`template.isTemplateless`, « 1ère personne »):
// `templateProps` is the template-less draft of the « Dessin » tool — the
// annotations belong to the base map + `scopeId` only (no template, no
// listing), and the duplicate guard looks among the template-less ones.
//
// Returns { status: "CREATED", annotationIds }
//       | { status: "NO_GROUND" }
//       | { status: "NO_BAND" }
//       | { status: "DUPLICATE", duplicateOfId }
//       | { status: "FALLBACK", reason }.

export const BRUSH_2D_STATUS = Object.freeze({
  CREATED: "CREATED",
  NO_GROUND: "NO_GROUND",
  NO_BAND: "NO_BAND",
  DUPLICATE: "DUPLICATE",
  FALLBACK: "FALLBACK",
});

export const MESH_BRUSH_AUTO_GEN_KIND = "MESH_BRUSH";

// Glue tolerance between a floor polygon edge and the wall facet (m).
const GROUND_GLUE_TOL_M = 0.05;

const fallback = (reason) => ({ status: BRUSH_2D_STATUS.FALLBACK, reason });

export default async function commitMeshBrush2dService({
  editor,
  partType,
  hostId,
  baseMapId,
  localGeometry,
  host,
  template,
  templateProps,
  baseMaps,
  projectId,
  scopeId = null,
  createAnnotationFn = null,
  // Band mode of the edge brush.
  asStrip = false,
  stripOrientation = 1,
  referenceGeometry = null,
}) {
  const sceneManager = editor?.sceneManager;
  const imagesManager = sceneManager?.imagesManager;
  const annotationsManager = sceneManager?.annotationsManager;
  const group = imagesManager?.getGroup?.(baseMapId);
  const baseMap = imagesManager?.baseMapsMap?.[baseMapId];
  const metrics = getMeshPaintMetrics(baseMap);
  if (!group || !baseMap || !metrics) return fallback("NO_BASE_MAP");
  const isTemplateless =
    Boolean(template?.isTemplateless) &&
    isTemplatelessBrushDraft(templateProps);
  if (
    !template?.id ||
    (!isTemplateless && !templateProps?.annotationTemplateId)
  )
    return fallback("NO_TEMPLATE");

  const source = annotationsManager?.getAnnotationSource?.(hostId) ?? host;
  const plan = classifyMeshBrushLocalPart(partType, localGeometry, {
    isThickWallHost: isShrinkableAnnotation(source),
    asStrip,
  });
  if (plan.kind === BRUSH_2D_KIND.PAINT) {
    return plan.reason === BRUSH_2D_REASON.VERTICAL_EDGE
      ? { status: BRUSH_2D_STATUS.NO_BAND }
      : fallback(plan.reason);
  }

  const listingId = isTemplateless
    ? null
    : (template.listingId ?? templateProps.listingId ?? null);
  const layerId = host?.layerId ?? null;
  // Provenance markers — none without a host annotation (a GLB scene
  // facet): the annotation is a plain one of the base map.
  const extraFields = hostId
    ? { autoCreatedFrom: hostId, autoGenKind: MESH_BRUSH_AUTO_GEN_KIND }
    : null;
  const common = {
    baseMaps: baseMaps || [],
    projectId,
    listingId,
    scopeId,
    templateProps,
    layerId,
    createAnnotationFn,
    extraFields,
  };

  group.updateWorldMatrix(true, false);
  const toWorld = (p) => {
    const v = group.localToWorld(new Vector3(p.x, p.y, p.z));
    return { x: v.x, y: v.y, z: v.z, baseMapId };
  };

  // commitDrawnFace / commitDrawnPolyline hook: the projected (normalized)
  // geometry is known, nothing is written yet.
  let duplicateOfId = null;
  const checkBeforeCommit = async ({
    host: hostBaseMap,
    projectedPoints,
    projectedHoles,
    annotationFields,
  }) => {
    duplicateOfId = await findSamePlace2dAnnotationService({
      baseMapId: hostBaseMap?.id ?? baseMapId,
      metrics: getMeshPaintMetrics(hostBaseMap) ?? metrics,
      annotationTemplateId: template.id,
      templatelessScopeId: isTemplateless ? scopeId : undefined,
      type: annotationFields?.type,
      closeLine: annotationFields?.closeLine,
      normalizedPoints: projectedPoints,
      normalizedCuts: projectedHoles,
    });
    return duplicateOfId ? BRUSH_2D_STATUS.DUPLICATE : null;
  };
  const duplicate = () => ({
    status: BRUSH_2D_STATUS.DUPLICATE,
    duplicateOfId,
  });

  let result;
  if (plan.kind === BRUSH_2D_KIND.WALL_BAND) {
    result = await commitWallBand({
      plan,
      annotationsManager,
      metrics,
      baseMap,
      hostId,
      template,
      isTemplateless,
      ...common,
    });
  } else if (plan.kind === BRUSH_2D_KIND.FACE_2D) {
    const [polygon] = localGeometry.polygons;
    result = await withUndoGroup(async () => {
      const { annotation, reason } = await commitDrawnFace({
        cornersInOrder: polygon.contour.map(toWorld),
        holes: (polygon.holes || []).map((hole) => hole.map(toWorld)),
        ignoreTemplateHeight: true,
        checkBeforeCommit,
        ...common,
      });
      if (annotation)
        return {
          status: BRUSH_2D_STATUS.CREATED,
          annotationIds: [annotation.id],
        };
      return reason === BRUSH_2D_STATUS.DUPLICATE
        ? duplicate()
        : fallback(reason ?? "NO_2D_ENCODING");
    });
  } else {
    const isStrip = plan.kind === BRUSH_2D_KIND.STRIP_2D;
    // The side of a band is relative to the travel direction of its edge.
    const points = isStrip
      ? alignEdgeDirection(
          localGeometry.points || [],
          referenceGeometry?.points
        )
      : localGeometry.points || [];
    const vertices = (plan.closeLine ? points.slice(0, -1) : points).map(
      toWorld
    );
    // The line type is the brush's choice, not the armed draft's (a brush
    // armed from a band tool keeps a STRIP draft).
    const lineTemplateProps = isStrip
      ? {
          ...templateProps,
          type: "STRIP",
          stripOrientation: stripOrientation < 0 ? -1 : 1,
        }
      : { ...templateProps, type: "POLYLINE" };
    result = await withUndoGroup(async () => {
      const { annotation, reason } = await commitDrawnPolyline({
        verticesInOrder: vertices,
        closeLine: Boolean(plan.closeLine),
        ignoreTemplateHeight: true,
        checkBeforeCommit,
        ...common,
        templateProps: lineTemplateProps,
      });
      if (annotation)
        return {
          status: BRUSH_2D_STATUS.CREATED,
          annotationIds: [annotation.id],
        };
      return reason === BRUSH_2D_STATUS.DUPLICATE
        ? duplicate()
        : fallback(reason ?? "NO_2D_ENCODING");
    });
  }

  if (result.status === BRUSH_2D_STATUS.CREATED && hostId) {
    store.dispatch(removeShrinkExemptAnnotationIds([hostId]));
  }
  return result;
}

// base-map-local meters → image pixels (mesh3dFrame conventions; y flips).
function localToPx({ x, y }, { imageWidth, imageHeight, meterByPx }) {
  return {
    x: x / meterByPx + imageWidth / 2,
    y: -y / meterByPx + imageHeight / 2,
  };
}

async function commitWallBand({
  plan,
  annotationsManager,
  metrics,
  baseMap,
  hostId,
  template,
  isTemplateless = false,
  baseMaps,
  projectId,
  listingId,
  scopeId = null,
  templateProps,
  layerId,
  createAnnotationFn,
  extraFields,
}) {
  const a = localToPx(plan.footprint.a, metrics);
  const b = localToPx(plan.footprint.b, metrics);
  const n = plan.sideNormal2d;
  const guideEdges = [
    {
      ax: a.x,
      ay: a.y,
      bx: b.x,
      by: b.y,
      nx: n.x,
      ny: -n.y,
      topZ: plan.topZ,
      wallHeight: plan.topZ,
      bottomZ: 0,
    },
  ];
  const polygons = collectGroundPolygonsFromScene({
    annotationsManager,
    baseMapId: baseMap.id,
    hostId,
    armedTemplateId: template.id,
    meterByPx: metrics.meterByPx,
  });
  const runs = matchWallFaceToGroundPolygons({
    guideEdges,
    polygons,
    tolPx: GROUND_GLUE_TOL_M / metrics.meterByPx,
  });
  if (!runs.length) return { status: BRUSH_2D_STATUS.NO_GROUND };

  const create = createAnnotationFn;
  if (!create) return fallback("NO_CREATE_FN");
  const hostBaseMap =
    (baseMaps || []).find((bm) => bm.id === baseMap.id) ?? baseMap;

  // Duplicate guard before any write: one band already on the plan refuses
  // the whole click (a partial creation would duplicate on the next one).
  const bands = runs
    .map((run) => buildWallBandAnnotationFields(run, metrics))
    .filter(Boolean);
  for (const fields of bands) {
    const duplicateOfId = await findSamePlace2dAnnotationService({
      baseMapId: baseMap.id,
      metrics,
      annotationTemplateId: template.id,
      templatelessScopeId: isTemplateless ? scopeId : undefined,
      type: "POLYLINE",
      closeLine: fields.closeLine,
      normalizedPoints: fields.points,
    });
    if (duplicateOfId)
      return { status: BRUSH_2D_STATUS.DUPLICATE, duplicateOfId };
  }

  return withUndoGroup(async () => {
    const annotationIds = [];
    for (const fields of bands) {
      const pointRefs = await insertOrReusePoints({
        projectedPoints: fields.points,
        baseMap: hostBaseMap,
        projectId,
        listingId,
      });
      const annotation = {
        id: nanoid(),
        projectId,
        ...(isTemplateless
          ? { scopeId: scopeId ?? null, listingId: null, isTemplateless: true }
          : { listingId, annotationTemplateId: template.id }),
        baseMapId: baseMap.id,
        ...(layerId ? { layerId } : {}),
        points: pointRefs,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ...buildFaceAnnotationFields({
          classifiedShape: "POLYLINE",
          classificationFields: {
            type: "POLYLINE",
            closeLine: fields.closeLine,
            offsetZ: fields.offsetZ,
            height: fields.height,
          },
          templateProps,
        }),
        ...extraFields,
      };
      const created = await create(annotation);
      if (created?.id) annotationIds.push(created.id);
    }
    return annotationIds.length
      ? { status: BRUSH_2D_STATUS.CREATED, annotationIds }
      : fallback("NO_BAND");
  });
}
