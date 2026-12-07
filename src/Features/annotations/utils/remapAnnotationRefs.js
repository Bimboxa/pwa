// Remap helpers for annotation duplication. Given an old-id -> new-id map,
// they rewrite every reference an annotation copy holds so it points at the
// duplicated records instead of the sources. Shared by layer duplication
// (useCreateLayer) and scope duplication (duplicateScopeService) so both flows
// cover the exact same reference fields.

import { SEGMENT_FLAG_FIELDS } from "Features/annotations/utils/segmentFlags";
import { remapInnerLines } from "Features/innerLines/utils/getInnerLineEdges";

// Segment flags (hidden / iso / ext / int) are persisted as start-point-id
// arrays on the annotation root and on each cut ring — they must follow the
// point remap or the copy silently loses its flags (id arrays win over the
// legacy idx fields at read time).
function remapSegmentFlagIds(ringHolder, pointIdMap) {
  const remapped = {};
  for (const { idField } of SEGMENT_FLAG_FIELDS) {
    if (Array.isArray(ringHolder[idField])) {
      remapped[idField] = ringHolder[idField].map(
        (pid) => pointIdMap[pid] ?? pid
      );
    }
  }
  return remapped;
}

export function remapPointIds(annotation, pointIdMap) {
  if (Array.isArray(annotation.points)) {
    annotation.points = annotation.points.map((pt) =>
      pt?.id && pointIdMap[pt.id] ? { ...pt, id: pointIdMap[pt.id] } : pt
    );
  }
  if (Array.isArray(annotation.innerPoints)) {
    annotation.innerPoints = annotation.innerPoints.map((pt) =>
      pt?.id && pointIdMap[pt.id] ? { ...pt, id: pointIdMap[pt.id] } : pt
    );
  }
  if (Array.isArray(annotation.cuts)) {
    annotation.cuts = annotation.cuts.map((cut) => ({
      ...cut,
      ...remapSegmentFlagIds(cut, pointIdMap),
      points: Array.isArray(cut.points)
        ? cut.points.map((pt) =>
            pt?.id && pointIdMap[pt.id] ? { ...pt, id: pointIdMap[pt.id] } : pt
          )
        : cut.points,
    }));
  }
  Object.assign(annotation, remapSegmentFlagIds(annotation, pointIdMap));
  // Inner lines only hold ids of the contour / inner points remapped above.
  if (Array.isArray(annotation.innerLines)) {
    annotation.innerLines = remapInnerLines(
      annotation.innerLines,
      (pid) => pointIdMap[pid] ?? pid
    );
  }
  if (Array.isArray(annotation.guideLines)) {
    // isoStart / isoEnd: ids of the contour / inner points an iso-driven
    // slope line hangs on (resolveIsoDrivenGuideLines).
    const remapIsoRef = (ref) =>
      Array.isArray(ref?.pointIds)
        ? {
            ...ref,
            pointIds: ref.pointIds.map((pid) => pointIdMap[pid] ?? pid),
          }
        : ref;
    annotation.guideLines = annotation.guideLines.map((g) => ({
      ...g,
      points: Array.isArray(g.points)
        ? g.points.map((ref) =>
            ref?.pointId && pointIdMap[ref.pointId]
              ? { ...ref, pointId: pointIdMap[ref.pointId] }
              : ref
          )
        : g.points,
      ...(g.isoStart ? { isoStart: remapIsoRef(g.isoStart) } : {}),
      ...(g.isoEnd ? { isoEnd: remapIsoRef(g.isoEnd) } : {}),
    }));
  }
  if (Array.isArray(annotation.isoHeightLines)) {
    annotation.isoHeightLines = annotation.isoHeightLines.map((l) => ({
      ...l,
      points: Array.isArray(l.points)
        ? l.points.map((ref) =>
            ref?.pointId && pointIdMap[ref.pointId]
              ? { ...ref, pointId: pointIdMap[ref.pointId] }
              : ref
          )
        : l.points,
    }));
  }
  if (Array.isArray(annotation.profileLines)) {
    annotation.profileLines = annotation.profileLines.map((l) => ({
      ...l,
      points: Array.isArray(l.points)
        ? l.points.map((ref) =>
            ref?.pointId && pointIdMap[ref.pointId]
              ? { ...ref, pointId: pointIdMap[ref.pointId] }
              : ref
          )
        : l.points,
    }));
  }
  if (Array.isArray(annotation.layoutLines)) {
    annotation.layoutLines = annotation.layoutLines.map((l) => ({
      ...l,
      points: Array.isArray(l.points)
        ? l.points.map((ref) =>
            ref?.pointId && pointIdMap[ref.pointId]
              ? { ...ref, pointId: pointIdMap[ref.pointId] }
              : ref
          )
        : l.points,
    }));
  }
  if (Array.isArray(annotation.heightCuts)) {
    annotation.heightCuts = annotation.heightCuts.map((l) => ({
      ...l,
      points: Array.isArray(l.points)
        ? l.points.map((ref) =>
            ref?.pointId && pointIdMap[ref.pointId]
              ? { ...ref, pointId: pointIdMap[ref.pointId] }
              : ref
          )
        : l.points,
    }));
  }
  if (Array.isArray(annotation.heightCutFaces)) {
    annotation.heightCutFaces = annotation.heightCutFaces.map((l) => ({
      ...l,
      points: Array.isArray(l.points)
        ? l.points.map((ref) =>
            ref?.pointId && pointIdMap[ref.pointId]
              ? { ...ref, pointId: pointIdMap[ref.pointId] }
              : ref
          )
        : l.points,
    }));
  }

  if (Array.isArray(annotation.innerLineFaces)) {
    annotation.innerLineFaces = annotation.innerLineFaces.map((l) => ({
      ...l,
      points: Array.isArray(l.points)
        ? l.points.map((ref) =>
            ref?.pointId && pointIdMap[ref.pointId]
              ? { ...ref, pointId: pointIdMap[ref.pointId] }
              : ref
          )
        : l.points,
    }));
  }
  if (annotation.point?.id && pointIdMap[annotation.point.id]) {
    annotation.point = {
      ...annotation.point,
      id: pointIdMap[annotation.point.id],
    };
  }
}

export function remapAnnotationIds(annotation, annotationIdMap) {
  if (Array.isArray(annotation.cuts)) {
    annotation.cuts = annotation.cuts.map((cut) =>
      cut?.cutHostId && annotationIdMap[cut.cutHostId]
        ? { ...cut, cutHostId: annotationIdMap[cut.cutHostId] }
        : cut
    );
  }
  // Revolution: placement -> its plan axis, REVOLUTION shape3D -> its axis
  // (an axis left out of the copy keeps its original id).
  if (
    annotation.revolutionAxisId &&
    annotationIdMap[annotation.revolutionAxisId]
  ) {
    annotation.revolutionAxisId = annotationIdMap[annotation.revolutionAxisId];
  }
  // Section mark: clone -> its source mark on the plan.
  if (
    annotation.sourceLinkAnnotationId &&
    annotationIdMap[annotation.sourceLinkAnnotationId]
  ) {
    annotation.sourceLinkAnnotationId =
      annotationIdMap[annotation.sourceLinkAnnotationId];
  }
  const axisAnnotationId = annotation.shape3D?.axisAnnotationId;
  if (axisAnnotationId && annotationIdMap[axisAnnotationId]) {
    annotation.shape3D = {
      ...annotation.shape3D,
      axisAnnotationId: annotationIdMap[axisAnnotationId],
    };
  }
}
