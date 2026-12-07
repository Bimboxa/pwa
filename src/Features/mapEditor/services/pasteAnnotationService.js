import { getImagePinnedAnchor } from "Features/imageAnnotations/utils/imageConnector";
import {
  imagePlacement,
  imageFileRecord,
} from "Features/importAnnotations/utils/imageImport";
import { nanoid } from "@reduxjs/toolkit";
import scaleAnnotationPxFields from "Features/annotations/utils/scaleAnnotationPxFields";
import { remapRulerLabelOffsets } from "Features/annotations/utils/getRulerSegmentKey";

import db from "App/db/db";
import applyAffineToMesh3d from "Features/annotationMesh3d/utils/applyAffineToMesh3d";
import fitAffine2d from "Features/annotationMesh3d/utils/fitAffine2d";
import { applyAffineToMesh3dSource } from "Features/annotationMesh3d/utils/mesh3dSource";
import applyAffineToSurfaceCuts from "Features/threedFaceCut/utils/applyAffineToSurfaceCuts";
import { isTemplatelessAnnotation } from "Features/annotations/utils/templatelessAnnotations";
import requestSubtractOnContactSync from "Features/annotations/services/requestSubtractOnContactSync";
import stripSubtractionReadFields from "Features/annotations/utils/stripSubtractionReadFields";
import getBaseMapImageSizeFromRecord from "Features/baseMaps/utils/getBaseMapImageSizeFromRecord";
import applyPasteTransformToPoints from "Features/mapEditor/utils/applyPasteTransformToPoints";
import { remapInnerLines } from "Features/innerLines/utils/getInnerLineEdges";

/**
 * Batch-paste every annotation in the clipboard at the cursor, persisting all
 * points + annotations + mapping-category rows in a SINGLE Dexie transaction,
 * then triggering one Redux update. Always mints fresh point/annotation/cut/
 * mapping ids — never reuses ids from the source annotations, so moving a paste
 * cannot tug the originals.
 *
 * A base point may carry an opaque `sourceId`: every base point sharing one
 * within a single call resolves to the SAME freshly minted point id, so welded
 * geometry (wall junctions) survives the batch. The editor's clipboard sets no
 * sourceId — only the annotations importer does (see importAnnotations).
 *
 * The whole group shares `pasteClipboard.sourceCenter`, so feeding each item
 * its own absolute basePoints with the same (sourceCenter → targetCenter)
 * transform translates the entire group by one delta (relative positions
 * preserved) and rotates/flips it rigidly around the group center.
 *
 * Supported types per item: POLYGON (with cuts), POLYLINE, STRIP, COTE, POINT,
 * MARKER, DETAIL (keeps its detailBaseMapId link and bubble label), FREE_TEXT
 * (inline normalized labelPoint / targetPoint, no db.points row).
 *
 * @param {Object} params
 * @param {Object} params.pasteClipboard  - { sourceCenter, sourceMeterByPx, items[] } from mapEditorSlice
 * @param {Object} params.pasteTransform  - { rotationDeg, flipX }
 * @param {{x:number,y:number}} params.targetCenter - group anchor (pixel image space)
 * @param {Object} params.baseMap         - active basemap: clones are written on
 *   THIS map (baseMapId retag) and normalized against its imageSize — the source
 *   map may differ when the user switched maps between copy and paste.
 * @param {number} params.targetMeterByPx - optional scale of the active basemap;
 *   combined with pasteClipboard.sourceMeterByPx it rescales the group so
 *   real-world dimensions are preserved across maps of different scales.
 * @param {string} params.activeLayerId   - optional, applied to new annotations
 * @param {string} params.scopeId         - optional, selected scope: templateless
 *   annotations ("Dessin" tool) are scoped by their own scopeId, the clones
 *   must land in the scope they are pasted in
 * @param {Map<string, string>} params.idMapOut - optional, filled with
 *   source annotation id → id of its clone (callers linking the clones to
 *   other rows)
 * @param {boolean} params.keepSourceIds - MOVE mode (« Lier à un bloc »,
 *   Features/blocks): each source row is rewritten IN PLACE on the target map
 *   instead of being cloned — same annotation id (so every relation keyed on
 *   it survives: entity, business objects, zones…), fresh normalized points
 *   on the target map. The row is rebuilt from the STORED record (never from
 *   the hydrated one), its layer is cleared (layers are per base map), and
 *   no mapping-category row is cloned. The source points become orphans
 *   (harmless — see docs/annotations/POINTS_STORAGE.md).
 * @param {Function} params.dispatch      - Redux dispatch
 * @param {Function} params.triggerAnnotationsUpdate - the slice action
 * @returns {Promise<Object[]>}
 */
export default async function pasteAnnotationService({
  pasteClipboard,
  pasteTransform,
  targetCenter,
  baseMap,
  targetMeterByPx,
  activeLayerId,
  scopeId,
  idMapOut,
  keepSourceIds = false,
  dispatch,
  triggerAnnotationsUpdate,
}) {
  if (!pasteClipboard?.items?.length || !targetCenter || !baseMap) return [];

  // MOVE mode: the stored rows, read once (the clipboard carries hydrated
  // annotations — template style, quantities… must not be written back).
  const storedById = new Map();
  if (keepSourceIds) {
    const ids = pasteClipboard.items
      .map((item) => item.annotation?.id)
      .filter(Boolean);
    (await db.annotations.bulkGet(ids)).forEach((row) => {
      if (row && !row.deletedAt) storedById.set(row.id, row);
    });
  }

  const imageSize =
    baseMap?.getImageSize?.() || baseMap?.image?.imageSize || null;
  if (!imageSize?.width || !imageSize?.height) return [];
  const { width, height } = imageSize;

  const sourceCenter = pasteClipboard.sourceCenter;

  // Cross-map paste: rescale the group so real-world dimensions are preserved
  // when the target map's scale differs from the map the copy was taken on.
  const sourceMeterByPx = pasteClipboard.sourceMeterByPx;
  const scale =
    sourceMeterByPx > 0 && targetMeterByPx > 0
      ? sourceMeterByPx / targetMeterByPx
      : 1;
  const transform = { ...pasteTransform, scale };

  const allPoints = [];
  const allAnnotations = [];
  const allOpeningRelations = [];
  const allSourceIds = []; // parallel to allAnnotations: each clone's source id

  // Weld map, run-local: a base point carrying `sourceId` mints ONE row for the
  // whole batch, shared by every annotation referencing that source point. This
  // is what keeps wall junctions (a vertex shared by a contour and a partition)
  // welded through an import — without it each occurrence would get its own row
  // and dragging the vertex would tear the junction apart. Opt-in: the editor's
  // own copy/paste clipboard carries no sourceId, so its behaviour is unchanged.
  const pointIdBySourceId = new Map();

  function normalize(p, sourceAnnotation) {
    const sourceId = p.sourceId;
    if (sourceId && pointIdBySourceId.has(sourceId)) {
      return pointIdBySourceId.get(sourceId);
    }
    const id = nanoid();
    if (sourceId) pointIdBySourceId.set(sourceId, id);
    allPoints.push({
      id,
      x: p.x / width,
      y: p.y / height,
      projectId: sourceAnnotation.projectId,
      // ACTIVE map, not the source's — the user may have switched maps between
      // copy and paste, and useAnnotationsV2 denormalizes against the point's
      // baseMapId imageSize (which is also the one used for x/y above).
      baseMapId: baseMap.id,
      // Informative only — nothing must rely on a point's listingId (the
      // export/purge paths key on referenced ids / baseMapId).
      listingId: sourceAnnotation.listingId,
    });
    return id;
  }

  function refsFrom(transformedPxPoints, sourceRefs, sourceAnnotation) {
    return transformedPxPoints.map((pt, i) => {
      const id = normalize(pt, sourceAnnotation);
      const ref = sourceRefs?.[i];
      // type / offsetTop / offsetBottom live on the inline ref, never on the
      // db.points row (see resolvePoints) — carry them across the clone.
      return {
        id,
        ...(ref?.type ? { type: ref.type } : {}),
        ...(ref?.offsetTop ? { offsetTop: ref.offsetTop } : {}),
        ...(ref?.offsetBottom ? { offsetBottom: ref.offsetBottom } : {}),
        ...(ref?.isBreak ? { isBreak: true } : {}),
      };
    });
  }

  // Reference image size of the map an annotation was copied from (the
  // active one most of the time; read from the raw records otherwise).
  const imageSizeByBaseMapId = new Map([[baseMap.id, imageSize]]);
  async function getSourceImageSize(baseMapId) {
    if (!imageSizeByBaseMapId.has(baseMapId)) {
      const record = await db.baseMaps.get(baseMapId);
      const versions = record
        ? await db.baseMapVersions
            .where("baseMapId")
            .equals(baseMapId)
            .toArray()
        : [];
      imageSizeByBaseMapId.set(
        baseMapId,
        getBaseMapImageSizeFromRecord(record, versions)
      );
    }
    return imageSizeByBaseMapId.get(baseMapId);
  }

  const imageFiles = [];
  for (const item of pasteClipboard.items) {
    const sourceAnnotation = item.annotation;
    const type = sourceAnnotation?.type;
    if (!type) continue;
    // MOVE mode: a row that no longer exists is skipped (nothing to move).
    const storedAnnotation = keepSourceIds
      ? storedById.get(sourceAnnotation.id)
      : null;
    if (keepSourceIds && !storedAnnotation) continue;

    // Start from the source but strip hydrated/runtime-only fields so we don't
    // bloat the DB record with computed data from useAnnotationsV2.
    // `guideLines` is stripped too: its refs point at the SOURCE's db.points,
    // so carrying it over would draw the copy's guide line at the original
    // location and share points with it. It is rebuilt below from the
    // clipboard's baseGuideLines snapshot (same rigid transform, fresh points).
    const {
      points: _srcPoints,
      cuts: _srcCuts,
      point: _srcPoint,
      targetPoint: _srcTargetPoint,
      labelPoint: _srcLabelPoint,
      imageLongSidePx: _srcImageLongSidePx,
      pagePxPerPt: _srcPagePxPerPt,
      imageSize: _srcImageSize,
      baseMapName: _srcBaseMapName,
      templateLabel: _srcTemplateLabel,
      annotationTemplate: _srcAnnotationTemplate,
      annotationLabel: _srcAnnotationLabel,
      openings: _srcOpenings,
      guideLines: _srcGuideLines,
      isoHeightLines: _srcIsoHeightLines,
      profileLines: _srcProfileLines,
      layoutLines: _srcLayoutLines,
      heightCuts: _srcHeightCuts,
      heightCutFaces: _srcHeightCutFaces,
      innerLineFaces: _srcInnerLineFaces,
      ...sourceAnnotationCleaned
    } = storedAnnotation ?? sourceAnnotation;

    // Read-time subtraction fields (hydrated fallback source only).
    stripSubtractionReadFields(
      sourceAnnotationCleaned,
      storedAnnotation ? null : sourceAnnotation
    );

    const newAnnotationId = keepSourceIds ? sourceAnnotation.id : nanoid();
    const clonedAnnotation = {
      ...sourceAnnotationCleaned,
      id: newAnnotationId,
      // Paste lands on the ACTIVE map — the spread above carries the SOURCE
      // baseMapId, which put cross-map pastes back on the original map.
      baseMapId: baseMap.id,
      // logical entity link not carried over by a clone — would require its
      // own row. A moved row keeps it.
      entityId: keepSourceIds ? storedAnnotation.entityId : undefined,
      // MOVE mode: layers are per base map, and the single-center rotation
      // metadata is expressed in the source frame.
      ...(keepSourceIds ? { layerId: null, rotationCenter: undefined } : {}),
      ...(activeLayerId ? { layerId: activeLayerId } : {}),
      ...(isTemplatelessAnnotation(sourceAnnotation) && scopeId
        ? { scopeId, listingId: null }
        : {}),
    };

    // DETAIL: the hydrated `label` is the ENTITY label (useAnnotationsV2 moves
    // the row's own bubble text to `annotationLabel`). The clone has no entity,
    // so persist the bubble text as the row label to keep it displayed.
    if (type === "DETAIL") {
      clonedAnnotation.label =
        sourceAnnotation.annotationLabel ?? sourceAnnotation.label;
    }

    // Pixel-unit size fields must follow the group rescale (see the util).
    scaleAnnotationPxFields(clonedAnnotation, scale);

    if (
      type === "POLYGON" ||
      type === "POLYLINE" ||
      type === "STRIP" ||
      type === "COTE" ||
      type === "RULER"
    ) {
      if (!item.basePoints?.length) continue;
      const transformed = applyPasteTransformToPoints(
        item.basePoints,
        sourceCenter,
        targetCenter,
        transform
      );
      clonedAnnotation.points = refsFrom(
        transformed,
        sourceAnnotation.points,
        sourceAnnotation
      );
      // RULER: the value-card offsets are keyed by point ids — re-key them
      // on the minted refs (index for index), else they would be orphans.
      if (type === "RULER") {
        clonedAnnotation.rulerLabelOffsets = remapRulerLabelOffsets(
          sourceAnnotation.rulerLabelOffsets,
          sourceAnnotation.points,
          clonedAnnotation.points
        );
      }

      if (type === "POLYGON" && item.baseCuts?.length) {
        clonedAnnotation.cuts = item.baseCuts.map((cut, ci) => {
          const cutTransformed = applyPasteTransformToPoints(
            cut.points,
            sourceCenter,
            targetCenter,
            transform
          );
          return {
            id: nanoid(),
            points: refsFrom(
              cutTransformed,
              sourceAnnotation.cuts?.[ci]?.points,
              sourceAnnotation
            ),
          };
        });
      } else if (type === "POLYGON") {
        clonedAnnotation.cuts = [];
      }

      // Inner points (interior vertices): same rigid transform, fresh
      // db.points — else the copy would share them with the source. Inner
      // lines only hold point ids: re-linked on the minted contour (index
      // for index) and inner refs; a line with a lost end is dropped.
      if (type === "POLYGON") {
        const idMap = new Map();
        (sourceAnnotation.points || []).forEach((p, i) => {
          if (p?.id && clonedAnnotation.points[i]) {
            idMap.set(p.id, clonedAnnotation.points[i].id);
          }
        });
        if (item.baseInnerPoints?.length) {
          const innerTransformed = applyPasteTransformToPoints(
            item.baseInnerPoints,
            sourceCenter,
            targetCenter,
            transform
          );
          clonedAnnotation.innerPoints = refsFrom(
            innerTransformed,
            item.baseInnerPoints.map((p) =>
              (sourceAnnotation.innerPoints || []).find((r) => r?.id === p.id)
            ),
            sourceAnnotation
          ).map((ref) => ({
            offsetBottom: 0,
            offsetTop: 0,
            ...ref,
            type: "square",
          }));
          item.baseInnerPoints.forEach((p, i) =>
            idMap.set(p.id, clonedAnnotation.innerPoints[i].id)
          );
        } else if (clonedAnnotation.innerPoints) {
          clonedAnnotation.innerPoints = [];
        }
        if (Array.isArray(sourceAnnotation.innerLines)) {
          clonedAnnotation.innerLines = remapInnerLines(
            sourceAnnotation.innerLines,
            (pid) => idMap.get(pid),
            keepSourceIds ? null : nanoid
          );
        }
      }

      // isMesh3d: the points are the plan projection of the stored mesh —
      // send the mesh through the same map (fitted on the contour), from the
      // source image frame to the active one. The surface cuts of a cut
      // lathe / shell (surfaceCuts) follow the same map.
      const hasMesh3d = Boolean(
        sourceAnnotation.isMesh3d && sourceAnnotation.mesh3d?.vertices
      );
      const hasSurfaceCuts = Boolean(sourceAnnotation.surfaceCuts?.length);
      if (hasMesh3d || hasSurfaceCuts) {
        const affine = fitAffine2d(
          item.basePoints.map((from, i) => ({ from, to: transformed[i] }))
        );
        const sourceImageSize = await getSourceImageSize(
          sourceAnnotation.baseMapId
        );
        if (affine && sourceImageSize && hasMesh3d) {
          clonedAnnotation.mesh3d = applyAffineToMesh3d(
            sourceAnnotation.mesh3d,
            affine,
            sourceImageSize,
            imageSize
          );
          if (sourceAnnotation.mesh3dSource) {
            clonedAnnotation.mesh3dSource = applyAffineToMesh3dSource(
              sourceAnnotation.mesh3dSource,
              affine,
              sourceImageSize,
              imageSize
            );
          }
        }
        if (hasSurfaceCuts) {
          clonedAnnotation.surfaceCuts =
            affine && sourceImageSize
              ? applyAffineToSurfaceCuts(
                  sourceAnnotation.surfaceCuts,
                  affine,
                  sourceImageSize,
                  { targetImageSize: imageSize }
                )
              : [];
        }
      }

      // Imported openings become independent editable annotations and relations.
      // All rows share the host transaction and are included in the live-job undo.
      for (const opening of item.baseOpenings ?? []) {
        const transformedOpening = applyPasteTransformToPoints(
          opening.points,
          sourceCenter,
          targetCenter,
          transform
        );
        const openingId = nanoid();
        const start = opening.hostSegmentIndex ?? 0;
        const hostRefs = clonedAnnotation.points;
        const middle = (start + 1) % hostRefs.length;
        const arc = hostRefs[middle]?.type === "circle";
        const end = (start + (arc ? 2 : 1)) % hostRefs.length;
        if (!hostRefs[start] || start === end)
          throw new Error("Invalid imported opening host segment");
        allAnnotations.push({
          id: openingId,
          ...(clonedAnnotation.relayJobId
            ? { relayJobId: clonedAnnotation.relayJobId }
            : {}),
          projectId: clonedAnnotation.projectId,
          listingId: clonedAnnotation.listingId,
          baseMapId: baseMap.id,
          ...(activeLayerId ? { layerId: activeLayerId } : {}),
          type: "POLYLINE",
          drawingShape: "OPENING",
          isOpening: true,
          openingType: "NONE",
          width: opening.width,
          height: opening.height,
          offsetZ: opening.offsetZ ?? 0,
          strokeColor: clonedAnnotation.strokeColor,
          strokeWidth: opening.strokeWidth ?? clonedAnnotation.strokeWidth,
          strokeWidthUnit:
            opening.strokeWidthUnit ?? clonedAnnotation.strokeWidthUnit,
          points: refsFrom(
            transformedOpening,
            opening.points,
            sourceAnnotation
          ),
        });
        allSourceIds.push(null);
        allOpeningRelations.push({
          id: nanoid(),
          projectId: clonedAnnotation.projectId,
          hostAnnotationId: newAnnotationId,
          openingAnnotationId: openingId,
          hostSegmentStartPointId: hostRefs[start].id,
          hostSegmentEndPointId: hostRefs[end].id,
          hostArcControlPointId: arc ? hostRefs[middle].id : null,
          hostDistanceM: opening.hostDistanceM,
          carve: { mode: "NONE" },
        });
      }

      // Guide lines: same rigid transform as the contour, fresh db.points,
      // meta (slopePct, isStairs, stairsCount, ...) carried from the snapshot.
      // Ref key is `pointId` (not `id`) — see resolveGuideLine.
      if (item.baseGuideLines?.length) {
        clonedAnnotation.guideLines = item.baseGuideLines.map((gl) => {
          const { points: glPoints, ...meta } = gl;
          const glTransformed = applyPasteTransformToPoints(
            glPoints,
            sourceCenter,
            targetCenter,
            transform
          );
          return {
            ...meta,
            points: glTransformed.map((pt, i) => ({
              pointId: normalize(pt, sourceAnnotation),
              type: glPoints[i]?.type === "circle" ? "circle" : "square",
            })),
          };
        });
      }

      // Iso height lines: same rigid transform + fresh db.points, meta
      // (height) carried from the snapshot. Ref key is `pointId` too.
      if (item.baseIsoHeightLines?.length) {
        clonedAnnotation.isoHeightLines = item.baseIsoHeightLines.map((l) => {
          const { points: lPoints, ...meta } = l;
          const lTransformed = applyPasteTransformToPoints(
            lPoints,
            sourceCenter,
            targetCenter,
            transform
          );
          return {
            ...meta,
            points: lTransformed.map((pt) => ({
              pointId: normalize(pt, sourceAnnotation),
              type: "square",
            })),
          };
        });
      }

      // Profile lines: same rigid transform + fresh db.points. Refs carry an
      // inline per-vertex `height` (meters) that must be re-attached from the
      // snapshot refs.
      if (item.baseProfileLines?.length) {
        clonedAnnotation.profileLines = item.baseProfileLines.map((l) => {
          const { points: lPoints, ...meta } = l;
          const lTransformed = applyPasteTransformToPoints(
            lPoints,
            sourceCenter,
            targetCenter,
            transform
          );
          return {
            ...meta,
            points: lTransformed.map((pt, i) => ({
              pointId: normalize(pt, sourceAnnotation),
              type: "square",
              ...(typeof lPoints[i]?.height === "number"
                ? { height: lPoints[i].height }
                : {}),
            })),
          };
        });
      }

      // Layout lines (lignes de calepinage): same rigid transform + fresh
      // db.points, meta (density / alignment / label) carried from the
      // snapshot.
      if (item.baseLayoutLines?.length) {
        clonedAnnotation.layoutLines = item.baseLayoutLines.map((l) => {
          const { points: lPoints, ...meta } = l;
          const lTransformed = applyPasteTransformToPoints(
            lPoints,
            sourceCenter,
            targetCenter,
            transform
          );
          return {
            ...meta,
            points: lTransformed.map((pt) => ({
              pointId: normalize(pt, sourceAnnotation),
              type: "square",
            })),
          };
        });
      }

      // Height cuts (traces) and the seeds of their faces: same rigid
      // transform + fresh db.points, meta (delta / side / closeLine) carried
      // from the snapshot.
      for (const [field, baseField] of [
        ["heightCuts", "baseHeightCuts"],
        ["heightCutFaces", "baseHeightCutFaces"],
        ["innerLineFaces", "baseInnerLineFaces"],
      ]) {
        if (!item[baseField]?.length) continue;
        clonedAnnotation[field] = item[baseField].map((l) => {
          const { points: lPoints, ...meta } = l;
          const lTransformed = applyPasteTransformToPoints(
            lPoints,
            sourceCenter,
            targetCenter,
            transform
          );
          return {
            ...meta,
            id: nanoid(),
            points: lTransformed.map((pt, i) => ({
              pointId: normalize(pt, sourceAnnotation),
              ...(lPoints[i]?.type ? { type: lPoints[i].type } : {}),
            })),
          };
        });
      }
    } else if (type === "IMAGE") {
      if (!item.baseImageCorners || !item.imageAsset)
        throw new Error("Missing IMAGE placement or asset");
      const corners = applyPasteTransformToPoints(
        item.baseImageCorners,
        sourceCenter,
        targetCenter,
        transform
      );
      Object.assign(
        clonedAnnotation,
        imagePlacement(corners, { width, height })
      );
      // Detached photo (`hasConnector`): its anchor is pasted with it.
      // Otherwise the photo is pinned on its anchor: the anchor is the
      // visual top-left corner of the pasted placement.
      if (item.baseTargetPoint && clonedAnnotation.hasConnector) {
        const [anchor] = applyPasteTransformToPoints(
          [item.baseTargetPoint], sourceCenter, targetCenter, transform
        );
        clonedAnnotation.targetPoint = { x: anchor.x / width, y: anchor.y / height };
      } else {
        clonedAnnotation.targetPoint = getImagePinnedAnchor(clonedAnnotation, {
          width,
          height,
        });
      }
      const record = imageFileRecord(item.imageAsset, clonedAnnotation);
      clonedAnnotation.image = record.image;
      imageFiles.push(record.file);
    } else if (type === "RECTANGLE") {
      // BBOX geometry family: inline normalized bbox + rotation, no db.points
      // rows. Rebuilt from the transformed corners (NW, NE, SE, SW): the
      // rectangle turns / rescales with the group around its own centre.
      if (item.baseRectangleCorners?.length !== 4) continue;
      const [nw, ne, , sw] = applyPasteTransformToPoints(
        item.baseRectangleCorners,
        sourceCenter,
        targetCenter,
        transform
      );
      const rectWidth = Math.hypot(ne.x - nw.x, ne.y - nw.y);
      const rectHeight = Math.hypot(sw.x - nw.x, sw.y - nw.y);
      // NE and SW are opposite corners: their middle is the centre.
      const center = { x: (ne.x + sw.x) / 2, y: (ne.y + sw.y) / 2 };
      clonedAnnotation.bbox = {
        x: (center.x - rectWidth / 2) / width,
        y: (center.y - rectHeight / 2) / height,
        width: rectWidth / width,
        height: rectHeight / height,
      };
      const rotationDeg =
        (Math.atan2(ne.y - nw.y, ne.x - nw.x) * 180) / Math.PI;
      clonedAnnotation.rotation = ((rotationDeg % 360) + 360) % 360;
    } else if (type === "POINT" || type === "MARKER" || type === "DETAIL") {
      if (!item.basePoint) continue;
      const [transformed] = applyPasteTransformToPoints(
        [item.basePoint],
        sourceCenter,
        targetCenter,
        transform
      );
      clonedAnnotation.point = { id: normalize(transformed, sourceAnnotation) };
    } else if (type === "FREE_TEXT") {
      // LABEL geometry family: the anchors live inline on the row, normalized
      // against the ACTIVE map — no db.points rows. `fontSize` is page-relative
      // (getFreeTextPageScale) and is left untouched.
      if (!item.baseLabelPoint) continue;
      const [label, target] = applyPasteTransformToPoints(
        [item.baseLabelPoint, item.baseTargetPoint ?? item.baseLabelPoint],
        sourceCenter,
        targetCenter,
        transform
      );
      clonedAnnotation.labelPoint = { x: label.x / width, y: label.y / height };
      clonedAnnotation.targetPoint = {
        x: target.x / width,
        y: target.y / height,
      };
      // The box turns with the group (its own rotation plus the paste one).
      const rotationDeg = Number(transform?.rotationDeg) || 0;
      if (rotationDeg || clonedAnnotation.rotation) {
        clonedAnnotation.rotation =
          (Number(clonedAnnotation.rotation) || 0) + rotationDeg;
      }
    } else {
      continue;
    }

    allAnnotations.push(clonedAnnotation);
    allSourceIds.push(sourceAnnotation.id);
  }

  if (allAnnotations.length === 0) return [];

  // Source ids that actually produced a clone, so mapping-category rows can be
  // cloned in a single query below.
  const sourceIds = allSourceIds.filter(Boolean);

  // Single transaction: write points + annotations + cloned mapping rows.
  await db.transaction(
    "rw",
    [
      db.points,
      db.files,
      db.annotations,
      db.relAnnotationMappingCategory,
      db.relAnnotationOpenings,
    ],
    async () => {
      if (allPoints.length > 0) {
        await db.points.bulkAdd(allPoints);
      }
      if (imageFiles.length) await db.files.bulkAdd(imageFiles);
      if (keepSourceIds) await db.annotations.bulkPut(allAnnotations);
      else await db.annotations.bulkAdd(allAnnotations);
      if (allOpeningRelations.length)
        await db.relAnnotationOpenings.bulkAdd(allOpeningRelations);

      // MOVE mode: the rows keep their id, so their mapping-category rows
      // are already theirs.
      if (keepSourceIds) return;

      // Clone mapping-category rows from the sources so qty sums work
      // immediately. One query for all sources, then re-key per pasted clone.
      const sourceMappingRows = sourceIds.length
        ? await db.relAnnotationMappingCategory
            .where("annotationId")
            .anyOf(sourceIds)
            .toArray()
        : [];

      if (sourceMappingRows.length > 0) {
        const rowsBySourceId = new Map();
        for (const r of sourceMappingRows) {
          const list = rowsBySourceId.get(r.annotationId) || [];
          list.push(r);
          rowsBySourceId.set(r.annotationId, list);
        }
        const clonedMappingRows = [];
        for (let i = 0; i < allAnnotations.length; i++) {
          const rows = rowsBySourceId.get(allSourceIds[i]);
          if (!rows) continue;
          for (const r of rows) {
            clonedMappingRows.push({
              ...r,
              id: nanoid(),
              annotationId: allAnnotations[i].id,
            });
          }
        }
        if (clonedMappingRows.length > 0) {
          await db.relAnnotationMappingCategory.bulkAdd(clonedMappingRows);
        }
      }
    }
  );

  if (idMapOut) {
    allAnnotations.forEach((annotation, i) => {
      if (allSourceIds[i]) idMapOut.set(allSourceIds[i], annotation.id);
    });
  }

  // « Soustraire au contact »: the pasted (or moved) annotations carrying the
  // option are subtracted from what they now touch.
  requestSubtractOnContactSync(allAnnotations.map((a) => a.id));

  // Single Redux dispatch after the transaction commits — one liveQuery rerun.
  if (dispatch && triggerAnnotationsUpdate) {
    dispatch(triggerAnnotationsUpdate());
  }

  return allAnnotations;
}
