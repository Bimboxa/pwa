import { nanoid } from "@reduxjs/toolkit";

import { remapRulerLabelOffsets } from "./getRulerSegmentKey";
import { remapInnerLines } from "Features/innerLines/utils/getInnerLineEdges";

/**
 * Mint brand-new db.points records for a cloned annotation so the duplicate
 * no longer shares point refs with its source.
 *
 * The annotation reaches us with point refs resolved to PIXEL space (from
 * useAnnotationsV2). New db.points records must be stored NORMALIZED to [0..1]
 * vs imageSize, so we divide back here — matching pasteAnnotationService /
 * duplicateAndMovePoint. See docs/annotations/POINTS_STORAGE.md.
 *
 * A single oldId → newId map is shared across the main contour and every cut,
 * so a point referenced in several places yields exactly one new record.
 * Pass `ctx.idMap` to share that map across several annotations duplicated
 * together (multiple copy of a selection): a point shared by two sources
 * stays shared by their duplicates.
 *
 * Cuts get a fresh `id` too (they are addressed by id in the editor).
 *
 * @param {object} annotation fully-built cloned annotation (pixel-space refs)
 * @param {object} ctx { imageSize, projectId, baseMapId, listingId, idMap? }
 * @returns {{ annotation: object, pointRecords: object[] }}
 */
export default function duplicateAnnotationPoints(annotation, ctx) {
  const { imageSize, projectId, baseMapId, listingId } = ctx || {};
  if (!annotation) return { annotation, pointRecords: [] };

  const width = imageSize?.width;
  const height = imageSize?.height;

  const idMap = ctx?.idMap instanceof Map ? ctx.idMap : new Map(); // oldId → newId
  const pointRecords = [];

  // Remap one array of point refs, minting new points as needed.
  function remapRefs(refs) {
    if (!Array.isArray(refs)) return refs;
    return refs.map((ref) => {
      if (!ref || ref.id == null) return ref;

      const hasCoords =
        typeof ref.x === "number" &&
        typeof ref.y === "number" &&
        width > 0 &&
        height > 0;

      // Without usable coords we can't create a valid db.points record;
      // keep the original ref rather than emitting a dangling one.
      if (!hasCoords) return ref;

      let newId = idMap.get(ref.id);
      if (!newId) {
        newId = nanoid();
        idMap.set(ref.id, newId);
        pointRecords.push({
          id: newId,
          x: ref.x / width,
          y: ref.y / height,
          projectId,
          baseMapId,
          // Informative only — nothing must rely on a point's listingId (the
          // export/purge paths key on referenced ids / baseMapId).
          listingId,
        });
      }

      // Strip inline pixel x/y so pointsIndex (db.points) is the single source
      // of truth; preserve ref-level metadata (type, offsets, ...).
      const rest = { ...ref };
      delete rest.x;
      delete rest.y;
      return { ...rest, id: newId };
    });
  }

  // Guide-line refs key on `pointId` (not `id`) and resolve to
  // {pointId, id, type, x, y} — see resolveGuideLine. Mint new points from the
  // resolved pixel coords and return storage-shaped refs ({pointId, type}) so
  // the duplicate's guide lines no longer share points with the source.
  function remapGuideLineRefs(refs) {
    if (!Array.isArray(refs)) return refs;
    return refs.map((ref) => {
      if (!ref || ref.pointId == null) return ref;

      const hasCoords =
        typeof ref.x === "number" &&
        typeof ref.y === "number" &&
        width > 0 &&
        height > 0;
      if (!hasCoords) return ref;

      let newId = idMap.get(ref.pointId);
      if (!newId) {
        newId = nanoid();
        idMap.set(ref.pointId, newId);
        pointRecords.push({
          id: newId,
          x: ref.x / width,
          y: ref.y / height,
          projectId,
          baseMapId,
          listingId,
        });
      }

      return {
        pointId: newId,
        ...(ref.type ? { type: ref.type } : {}),
        // Profile-line refs carry an inline per-vertex height (meters) that
        // must survive duplication; guide/iso refs simply never have one.
        ...(typeof ref.height === "number" ? { height: ref.height } : {}),
      };
    });
  }

  const nextAnnotation = { ...annotation };

  if (Array.isArray(annotation.points)) {
    nextAnnotation.points = remapRefs(annotation.points);
    // RULER: the value-card offsets are keyed by point ids — follow them.
    if (annotation.rulerLabelOffsets) {
      nextAnnotation.rulerLabelOffsets = remapRulerLabelOffsets(
        annotation.rulerLabelOffsets,
        annotation.points,
        nextAnnotation.points
      );
    }
  }

  if (Array.isArray(annotation.cuts)) {
    nextAnnotation.cuts = annotation.cuts.map((cut) =>
      cut && Array.isArray(cut.points)
        ? { ...cut, id: nanoid(), points: remapRefs(cut.points) }
        : cut
    );
  }

  // Inner Steiner points (POLYGON) are db.points refs too.
  if (Array.isArray(annotation.innerPoints)) {
    nextAnnotation.innerPoints = remapRefs(annotation.innerPoints);
  }

  // Inner lines reference the contour / inner points duplicated above: same
  // id map, fresh line ids.
  if (Array.isArray(annotation.innerLines)) {
    nextAnnotation.innerLines = remapInnerLines(
      annotation.innerLines,
      (pid) => idMap.get(pid),
      nanoid
    );
  }

  if (Array.isArray(annotation.guideLines)) {
    nextAnnotation.guideLines = annotation.guideLines.map((gl) =>
      gl && Array.isArray(gl.points)
        ? { ...gl, points: remapGuideLineRefs(gl.points) }
        : gl
    );
  }

  // Iso height lines share the guide-line ref shape ({pointId, type}).
  if (Array.isArray(annotation.isoHeightLines)) {
    nextAnnotation.isoHeightLines = annotation.isoHeightLines.map((l) =>
      l && Array.isArray(l.points)
        ? { ...l, points: remapGuideLineRefs(l.points) }
        : l
    );
  }

  // Profile lines share the same ref shape plus an inline height per vertex.
  if (Array.isArray(annotation.profileLines)) {
    nextAnnotation.profileLines = annotation.profileLines.map((l) =>
      l && Array.isArray(l.points)
        ? { ...l, points: remapGuideLineRefs(l.points) }
        : l
    );
  }

  // Layout lines (lignes de calepinage) share the same ref shape.
  if (Array.isArray(annotation.layoutLines)) {
    nextAnnotation.layoutLines = annotation.layoutLines.map((l) =>
      l && Array.isArray(l.points)
        ? { ...l, points: remapGuideLineRefs(l.points) }
        : l
    );
  }
  if (Array.isArray(annotation.heightCuts)) {
    nextAnnotation.heightCuts = annotation.heightCuts.map((l) =>
      l && Array.isArray(l.points)
        ? { ...l, points: remapGuideLineRefs(l.points) }
        : l
    );
  }
  if (Array.isArray(annotation.heightCutFaces)) {
    nextAnnotation.heightCutFaces = annotation.heightCutFaces.map((l) =>
      l && Array.isArray(l.points)
        ? { ...l, points: remapGuideLineRefs(l.points) }
        : l
    );
  }

  if (Array.isArray(annotation.innerLineFaces)) {
    nextAnnotation.innerLineFaces = annotation.innerLineFaces.map((l) =>
      l && Array.isArray(l.points)
        ? { ...l, points: remapGuideLineRefs(l.points) }
        : l
    );
  }

  return { annotation: nextAnnotation, pointRecords };
}
