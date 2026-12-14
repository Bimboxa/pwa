import db from "App/db/db";

import { setToaster } from "Features/layout/layoutSlice";
import {
  triggerBusinessObjectsUpdate,
  triggerRelsBusinessObjectAnnotationUpdate,
} from "../businessObjectsSlice";

import getDisplayedMesh3d from "Features/annotationMesh3d/services/getDisplayedMesh3d";
import loadStoredMesh3d from "Features/annotationMesh3d/services/loadStoredMesh3d";
import { MESH3D_FACE_PART } from "Features/annotationMesh3d/utils/mesh3dPartIds";
import {
  getFaceLoops,
  getFaceNormal,
} from "Features/annotationMesh3d/utils/mesh3dTopology";
import { loadHostPartsContext } from "Features/hostParts/services/hostPartRows";
import getPolygonSegments, {
  getSegmentKey,
} from "Features/hostParts/utils/getPolygonSegments";
import { HOST_PART_KIND_SEGMENT } from "Features/hostParts/constants/hostPartConstants";
import getMeshPaintMetrics from "Features/meshPaint/utils/getMeshPaintMetrics";
import { localGeometryToPaint } from "Features/meshPaint/utils/meshPaintFrame";
import { hasCarvedSolid } from "Features/threedEditor/js/utilsAnnotationsManager/getSolidMeshFromObject3D";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

import linkAnnotationsToBusinessObjectService from "./linkAnnotationsToBusinessObjectService";
import setBusinessObjectAnnotationExclusionsService from "./setBusinessObjectAnnotationExclusionsService";
import toggleBusinessObjectHostPartLinkService from "./toggleBusinessObjectHostPartLinkService";
import toggleBusinessObjectPartLinkService from "./toggleBusinessObjectPartLinkService";
import { PART_LINK_MODE } from "../utils/businessObjectPartLinks";
import { isExclusionApplicable } from "../utils/excludedAnnotationIds";
import getSelectionLinkTargets, {
  hasSelectionLinkTargets,
} from "../utils/getSelectionLinkTargets";

const isLive = (row) => row && !row.deletedAt;
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

// Whole annotations. LINK: rels (existing pairs skipped). EXCLUDE: the
// annotations no longer feed the object — their rel is removed, and the ones
// of a template linked by template are excluded from it.
async function applyAnnotations({ businessObject, annotationIds, isExclude }) {
  if (!annotationIds.length) return { done: 0, skipped: 0 };
  if (!isExclude) {
    const rels = await linkAnnotationsToBusinessObjectService({
      businessObject,
      annotationIds,
    });
    return { done: rels.length, skipped: annotationIds.length - rels.length };
  }
  const annotations = (await db.annotations.bulkGet(annotationIds)).filter(
    isLive
  );
  const excludable = annotations
    .filter((annotation) => isExclusionApplicable(businessObject, annotation))
    .map((annotation) => annotation.id);
  const changed = new Set();
  if (excludable.length) {
    const { changedIds, deletedRelIds } =
      await setBusinessObjectAnnotationExclusionsService({
        businessObject,
        annotationIds: excludable,
        excluded: true,
      });
    changedIds.forEach((id) => changed.add(id));
    if (deletedRelIds.length) excludable.forEach((id) => changed.add(id));
  }
  const excludableSet = new Set(excludable);
  const others = annotations
    .map((annotation) => annotation.id)
    .filter((id) => !excludableSet.has(id));
  if (others.length) {
    const rels = (
      await db.relsBusinessObjectAnnotation
        .where("annotationId")
        .anyOf(others)
        .toArray()
    ).filter(
      (rel) => isLive(rel) && rel.businessObjectId === businessObject.id
    );
    if (rels.length) {
      // soft-delete middleware sets deletedAt
      await db.relsBusinessObjectAnnotation.bulkDelete(rels.map((r) => r.id));
      rels.forEach((rel) => changed.add(rel.annotationId));
    }
  }
  return { done: changed.size, skipped: annotationIds.length - changed.size };
}

// The mesh the selected parts of a 3D object address (same rule as
// useSelectedMesh3dParts): the stored mesh of an isMesh3d annotation, else
// the conversion of the displayed object. z of the stored mesh is relative
// to the annotation's offsetZ.
async function loadPartsMesh(annotationId) {
  const editor = getActiveThreedEditor();
  const stored = await loadStoredMesh3d(annotationId);
  const object =
    editor?.sceneManager?.annotationsManager?.annotationsObjectsMap?.[
      annotationId
    ];
  const isCarved = Boolean(stored?.mesh) && hasCarvedSolid(object);
  const displayed =
    !stored?.mesh || isCarved ? getDisplayedMesh3d(editor, annotationId) : null;
  const mesh = isCarved
    ? (displayed?.mesh ?? null)
    : (stored?.mesh ?? displayed?.mesh ?? null);
  if (!mesh) return null;
  const annotation =
    stored?.annotation ?? (await db.annotations.get(annotationId));
  if (!isLive(annotation)) return null;
  const metrics =
    stored?.metrics ??
    getMeshPaintMetrics(
      editor?.sceneManager?.imagesManager?.baseMapsMap?.[annotation.baseMapId]
    );
  return {
    mesh,
    metrics,
    baseMapId: annotation.baseMapId,
    offsetZ: mesh === stored?.mesh ? stored.baseOffsetZ : 0,
  };
}

// Selected faces / edges of a 3D object → part links (geometric snapshots,
// like the 3D link brush).
async function applyMeshParts({ meshParts, common }) {
  const out = { done: 0, skipped: 0 };
  const byAnnotationId = new Map();
  meshParts.forEach((part) => {
    if (!byAnnotationId.has(part.annotationId))
      byAnnotationId.set(part.annotationId, []);
    byAnnotationId.get(part.annotationId).push(part);
  });
  for (const [annotationId, parts] of byAnnotationId) {
    const loaded = await loadPartsMesh(annotationId);
    if (!loaded?.metrics) {
      out.skipped += parts.length;
      continue;
    }
    const { mesh, metrics, baseMapId, offsetZ } = loaded;
    const toLocal = (index) => {
      const v = mesh.vertices[index];
      return v ? { x: v.x, y: v.y, z: v.z + offsetZ } : null;
    };
    for (const part of parts) {
      const isFace = part.partType === MESH3D_FACE_PART;
      let local = null;
      if (isFace) {
        const face = mesh.faces[part.faceIndex];
        if (face) {
          const [contour, ...holes] = getFaceLoops(face).map((loop) =>
            loop.map(toLocal)
          );
          if ([contour, ...holes].every((loop) => loop.every(Boolean))) {
            local = {
              polygons: [{ contour, holes }],
              normal: getFaceNormal(mesh.vertices, face),
            };
          }
        }
      } else {
        const points = [toLocal(part.a), toLocal(part.b)];
        if (points.every(Boolean)) local = { points };
      }
      const partType = isFace ? "FACE" : "EDGE";
      const geometry = localGeometryToPaint(partType, local, metrics);
      if (!geometry) {
        out.skipped += 1;
        continue;
      }
      const result = await toggleBusinessObjectPartLinkService({
        ...common,
        candidate: {
          partType,
          hostAnnotationId: annotationId,
          baseMapId,
          geometry,
        },
        metrics,
      });
      if (result.action) out.done += 1;
      else out.skipped += 1;
    }
  }
  return out;
}

// Selected segments / inner lines of a 2D annotation → part links by point
// ids (like the 2D link brush: flat POLYGON hosts only).
async function applySegments({ segments, innerLineIds, common }) {
  const out = { done: 0, skipped: 0 };
  const keysByHostId = new Map();
  const add = (hostId, key) => {
    if (!keysByHostId.has(hostId)) keysByHostId.set(hostId, new Set());
    keysByHostId.get(hostId).add(key);
  };

  for (const { annotationId, index } of segments) {
    const annotation = await db.annotations.get(annotationId);
    const points = annotation?.points ?? [];
    const a = points[index]?.id;
    const b = points[(index + 1) % points.length]?.id;
    if (!isLive(annotation) || !a || !b || a === b) out.skipped += 1;
    else add(annotationId, getSegmentKey(a, b));
  }
  for (const { annotationId, innerLineId } of innerLineIds) {
    const { model } = await loadHostPartsContext(annotationId);
    const keys = getPolygonSegments(model)
      .filter((segment) => segment.innerLineId === innerLineId)
      .map((segment) => segment.key);
    if (keys.length === 0) out.skipped += 1;
    keys.forEach((key) => add(annotationId, key));
  }

  for (const [hostId, keys] of keysByHostId) {
    for (const partKey of keys) {
      const result = await toggleBusinessObjectHostPartLinkService({
        ...common,
        hostId,
        kind: HOST_PART_KIND_SEGMENT,
        partKey,
      });
      if (result.action) out.done += 1;
      else out.skipped += 1;
    }
  }
  return out;
}

/**
 * "Sélection" link tool: defines the link of a business object from what is
 * selected in the editor (utils/getSelectionLinkTargets) — whole annotations,
 * or, when sub-parts are selected, the faces / edges of a 3D object and the
 * segments / inner lines of a 2D polygon ("Lien par partie").
 *
 * Unlike the picking tools it SETS the link and never toggles it: an element
 * already in the wanted state is skipped. The precedence rules of the part
 * links hold (a part of an annotation already linked as a whole is not
 * included, a part of an annotation that is not linked is not excluded).
 *
 * @param {"LINK"|"EXCLUDE"} params.mode
 * @returns {Promise<{done: number, skipped: number} | null>} null: nothing
 *   selected.
 */
export default async function linkSelectionToBusinessObjectService({
  getState,
  dispatch,
  businessObjectId,
  mode,
}) {
  const state = getState();
  const warn = (message, severity = "warning") =>
    dispatch(setToaster({ message, severity }));

  const targets = getSelectionLinkTargets(state.selection);
  if (!hasSelectionLinkTargets(targets)) {
    warn(
      targets.unsupportedCount > 0
        ? "Ce type de partie ne peut pas être lié : sélectionnez des annotations, des segments, des faces ou des arêtes"
        : "Sélectionnez d'abord des annotations, des segments, des faces ou des arêtes"
    );
    return null;
  }
  const businessObject = await db.businessObjects.get(businessObjectId);
  if (!isLive(businessObject)) return null;

  const isExclude = mode === "EXCLUDE";
  const common = {
    businessObjectId,
    mode: isExclude ? PART_LINK_MODE.EXCLUDE : PART_LINK_MODE.INCLUDE,
    projectId: state.projects.selectedProjectId,
    scopeId: state.scopes.selectedScopeId,
    ensure: true,
  };

  try {
    const results = [
      await applyAnnotations({
        businessObject,
        annotationIds: targets.annotationIds,
        isExclude,
      }),
      await applyMeshParts({ meshParts: targets.meshParts, common }),
      await applySegments({
        segments: targets.segments,
        innerLineIds: targets.innerLineIds,
        common,
      }),
    ];
    const done = results.reduce((sum, r) => sum + r.done, 0);
    const skipped =
      results.reduce((sum, r) => sum + r.skipped, 0) + targets.unsupportedCount;

    if (targets.annotationIds.length) {
      dispatch(triggerRelsBusinessObjectAnnotationUpdate());
      dispatch(triggerBusinessObjectsUpdate());
    }

    const isParts = targets.annotationIds.length === 0;
    const whatS = isParts
      ? plural(done, "partie", "parties")
      : plural(done, "annotation", "annotations");
    const verbS = isExclude
      ? done > 1
        ? "exclues de"
        : "exclue de"
      : done > 1
        ? "liées à"
        : "liée à";
    const skippedS =
      skipped > 0
        ? ` (${plural(skipped, "ignorée", "ignorées")} : déjà ${
            isExclude ? "hors de" : "dans"
          } la quantité, ou non prise en charge)`
        : "";
    if (done === 0) {
      warn(
        isExclude
          ? `Rien à exclure de "${businessObject.label}" dans la sélection`
          : `Rien à lier à "${businessObject.label}" : la sélection l'alimente déjà`
      );
    } else {
      dispatch(
        setToaster({
          message: `${whatS} ${verbS} "${businessObject.label}"${skippedS}`,
          severity: isExclude ? "info" : "success",
        })
      );
    }
    return { done, skipped };
  } catch (error) {
    console.error("[businessObjects] link selection failed", error);
    warn(error?.message ?? "Échec de la liaison de la sélection", "error");
    return null;
  }
}
