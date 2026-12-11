import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import {
  SEGMENT_FLAG_FIELDS,
  segmentIdxToPointIds,
} from "Features/annotations/utils/segmentFlags";
import { expandArcsInPath } from "Features/geometry/utils/arcSampling";
import commitInnerLineService from "Features/innerLines/services/commitInnerLineService";
import syncAutoInnerLinesService from "Features/innerLines/services/syncAutoInnerLinesService";
import getSplitPieceProps from "Features/surfaceCut/utils/getSplitPieceProps";

import {
  OFFSET_KINDS,
  OFFSET_SOURCES,
} from "Features/offset/constants/offsetConstants";

// Writes the result of the « Offset » command (buildOffsetPlan) — one undo
// step:
//
// - NEW_POLYLINE: a new POLYLINE next to the source line, with the source's
//   style and heights, on fresh db.points rows;
// - INNER_LINE: the offset line becomes inner lines of the surface
//   (commitInnerLineService: straight lines — arcs are flattened — whose
//   ends on the contour insert a vertex there);
// - CONTOUR_REPLACE: the offset line becomes the contour / the opening of
//   the surface. The former ring is kept as inner lines: its points move to
//   innerPoints (same db.points rows, never moved: a corner may be shared
//   with a neighbor), so the inner lines, faces and painted parts already
//   attached to them stay valid. Per-segment flags and vertex heights follow
//   their segment onto the new ring. An arc of the former ring is kept as
//   its chords (inner lines are straight): its control points plus new inner
//   points along the arc.
//
// Positions are normalized against `imageSize` (the size the editor resolved
// the annotation with — see docs/annotations/POINTS_STORAGE.md).

// Geometry-bound fields a copy of a line does not inherit.
const LINE_COPY_DROPPED_FIELDS = [
  "innerPoints",
  "innerLines",
  "innerLineFaces",
  "hostPart",
  "autoGenKind",
  "autoCreatedFrom",
  "sweepSources",
];

// Segments of an arc flattened into inner lines.
const INNER_LINE_ARC_SAMPLES = 8;
// Pixels under which a sample of a former arc IS one of its control points.
const FORMER_POINT_EPS_PX = 1e-6;
// Pixels under which an offset end counts as ON the contour.
const INNER_LINE_TOLERANCE_PX = 0.5;

const refIdOf = (ref) => ref?.id;

function toRow(point, id, annotation, imageSize) {
  return {
    id,
    x: point.x / imageSize.width,
    y: point.y / imageSize.height,
    projectId: annotation.projectId,
    baseMapId: annotation.baseMapId,
    listingId: annotation.listingId,
  };
}

// Flag id arrays of a ring holder (annotation root or cut), legacy idx
// arrays migrated, with `mapId` applied; null entries clear a legacy field.
function remapFlags(holder, refs, closed, mapId) {
  const updates = {};
  for (const { idxField, idField } of SEGMENT_FLAG_FIELDS) {
    const ids = Array.isArray(holder[idField])
      ? holder[idField]
      : Array.isArray(holder[idxField])
        ? segmentIdxToPointIds(holder[idxField], refs, { closed })
        : null;
    if (!ids) continue;
    updates[idField] = [...new Set(ids.map(mapId).filter(Boolean))];
    if (holder[idxField] !== undefined) updates[idxField] = undefined;
  }
  return updates;
}

// The ring holder of a loop in the RAW row: {refs, write(nextRefs, flags)}.
function getRing(raw, resolved, { source, cutIndex }) {
  if (source === OFFSET_SOURCES.CONTOUR) {
    return { holder: raw, refs: raw.points || [], cutAt: -1 };
  }
  const resolvedCut = resolved.cuts?.[cutIndex];
  const cuts = raw.cuts || [];
  let cutAt = resolvedCut?.id
    ? cuts.findIndex((cut) => cut?.id === resolvedCut.id)
    : -1;
  if (cutAt < 0) cutAt = cutIndex;
  const cut = cuts[cutAt];
  return cut ? { holder: cut, refs: cut.points || [], cutAt } : null;
}

function getResolvedRing(resolved, { source, cutIndex }) {
  return source === OFFSET_SOURCES.CONTOUR
    ? resolved.points
    : resolved.cuts?.[cutIndex]?.points;
}

async function commitNewPolyline({
  raw,
  resolved,
  plan,
  imageSize,
  createAnnotation,
}) {
  const { points, closed } = plan.polyline;
  // A whole-line offset maps the source points 1:1: heights and per-segment
  // flags follow.
  const isWholeLine = points.length === resolved.points.length;
  const rawRefById = new Map((raw.points || []).map((ref) => [ref.id, ref]));
  const idMap = new Map();
  const pointRows = [];
  const refs = points.map((point, i) => {
    const id = nanoid();
    pointRows.push(toRow(point, id, raw, imageSize));
    const sourceRef = isWholeLine
      ? rawRefById.get(resolved.points[i]?.id)
      : null;
    if (sourceRef) idMap.set(sourceRef.id, id);
    return { ...(sourceRef ?? {}), id, type: point.type ?? "square" };
  });

  const props = getSplitPieceProps(raw);
  for (const field of LINE_COPY_DROPPED_FIELDS) delete props[field];
  for (const { idxField, idField } of SEGMENT_FLAG_FIELDS) {
    delete props[idxField];
    delete props[idField];
  }
  const flags = isWholeLine
    ? remapFlags(raw, raw.points || [], raw.closeLine === true, (id) =>
        idMap.get(id)
      )
    : {};
  const annotation = {
    ...props,
    ...Object.fromEntries(
      Object.entries(flags).filter(([, value]) => value !== undefined)
    ),
    id: nanoid(),
    type: "POLYLINE",
    points: refs,
    closeLine: Boolean(closed),
  };
  await withUndoGroup(() =>
    createAnnotation(annotation, { pointRowsToSave: pointRows })
  );
  return { kind: plan.kind, createdAnnotationId: annotation.id };
}

async function commitInnerLines({ raw, plan }) {
  const paths = plan.paths
    ? plan.paths.map(({ points, closed }) =>
        (closed ? [...points, points[0]] : points).map(({ x, y }) => ({ x, y }))
      )
    : plan.segment
      ? [[plan.segment.a, plan.segment.b]]
      : (plan.loops || []).map((loop) => {
          const flat = expandArcsInPath(
            loop.ring,
            INNER_LINE_ARC_SAMPLES,
            true
          );
          return [...flat, flat[0]].map(({ x, y }) => ({ x, y }));
        });
  let count = 0;
  await withUndoGroup(async () => {
    for (const drawnPoints of paths) {
      const lineIds = await commitInnerLineService({
        annotationId: raw.id,
        drawnPoints,
        tolerance: INNER_LINE_TOLERANCE_PX,
      });
      count += lineIds.length;
    }
  });
  return count
    ? { kind: plan.kind, annotationId: raw.id }
    : { refused: "NO_INNER_LINE" };
}

async function commitContourReplace({ raw, resolved, plan, imageSize }) {
  const pointRows = [];
  const updates = {};
  let cuts = null;
  const innerPoints = [...(raw.innerPoints || [])];
  const innerPointIds = new Set(innerPoints.map(refIdOf));
  const innerLines = [...(raw.innerLines || [])];

  const addInnerPoint = (ref) => {
    if (!ref?.id || innerPointIds.has(ref.id)) return;
    innerPointIds.add(ref.id);
    const point = { id: ref.id };
    if (ref.offsetTop) point.offsetTop = ref.offsetTop;
    if (ref.offsetBottom) point.offsetBottom = ref.offsetBottom;
    innerPoints.push(point);
  };
  const addInnerLine = (idA, idB) => {
    if (!idA || !idB || idA === idB) return;
    innerLines.push({
      id: nanoid(),
      points: [{ pointId: idA }, { pointId: idB }],
    });
  };
  const writeRing = (ring, nextRefs, flags) => {
    if (ring.cutAt < 0) {
      Object.assign(updates, flags, { points: nextRefs });
      return;
    }
    cuts = cuts ?? [...(raw.cuts || [])];
    const nextCut = { ...cuts[ring.cutAt], ...flags, points: nextRefs };
    for (const key of Object.keys(nextCut)) {
      if (nextCut[key] === undefined) delete nextCut[key];
    }
    cuts[ring.cutAt] = nextCut;
  };

  if (plan.segment) {
    // a → b becomes a → a' → b' → b; a — b stays as an inner line.
    const ring = getRing(raw, resolved, plan.segment);
    const resolvedRing = getResolvedRing(resolved, plan.segment);
    const n = resolvedRing?.length ?? 0;
    const idA = resolvedRing?.[plan.segment.index]?.id;
    const idB = resolvedRing?.[(plan.segment.index + 1) % n]?.id;
    const at = ring ? ring.refs.findIndex((ref) => ref.id === idA) : -1;
    if (at < 0 || !idB) return { refused: "NO_GEOMETRY" };
    const refA = ring.refs[at];
    const refB = ring.refs.find((ref) => ref.id === idB) ?? {};
    const mint = (point, sourceRef) => {
      const id = nanoid();
      pointRows.push(toRow(point, id, raw, imageSize));
      const ref = { id, type: "square" };
      if (sourceRef.offsetTop) ref.offsetTop = sourceRef.offsetTop;
      if (sourceRef.offsetBottom) ref.offsetBottom = sourceRef.offsetBottom;
      return ref;
    };
    const refA2 = mint(plan.segment.a, refA);
    const refB2 = mint(plan.segment.b, refB);
    const nextRefs = [
      ...ring.refs.slice(0, at + 1),
      refA2,
      refB2,
      ...ring.refs.slice(at + 1),
    ];
    // The flags of a → b follow the offset segment a' → b'.
    const flags = remapFlags(ring.holder, ring.refs, true, (id) =>
      id === idA ? refA2.id : id
    );
    writeRing(ring, nextRefs, flags);
    addInnerLine(idA, idB);
  } else {
    for (const loop of plan.loops || []) {
      const ring = getRing(raw, resolved, loop);
      const resolvedRing = getResolvedRing(resolved, loop);
      if (!ring || resolvedRing?.length !== loop.ring.length) {
        return { refused: "NO_GEOMETRY" };
      }
      const rawRefById = new Map(ring.refs.map((ref) => [ref.id, ref]));
      const idMap = new Map();
      const nextRefs = loop.ring.map((point, i) => {
        const sourceRef = rawRefById.get(resolvedRing[i].id) ?? {};
        const id = nanoid();
        idMap.set(resolvedRing[i].id, id);
        pointRows.push(toRow(point, id, raw, imageSize));
        return { ...sourceRef, id, type: point.type ?? "square" };
      });
      const flags = remapFlags(ring.holder, ring.refs, true, (id) =>
        idMap.get(id)
      );
      writeRing(ring, nextRefs, flags);
      // the former ring: inner points + one inner line per edge, the arcs
      // flattened (same chords as an offset toward the matter)
      const former = expandArcsInPath(
        resolvedRing,
        INNER_LINE_ARC_SAMPLES,
        true
      );
      const formerIds = former.map((point) => {
        const known = resolvedRing.find(
          (p) =>
            p.id === point.id ||
            Math.hypot(p.x - point.x, p.y - point.y) < FORMER_POINT_EPS_PX
        );
        if (known) {
          addInnerPoint(rawRefById.get(known.id));
          return known.id;
        }
        const id = nanoid();
        pointRows.push(toRow(point, id, raw, imageSize));
        addInnerPoint({ id });
        return id;
      });
      formerIds.forEach((id, i) =>
        addInnerLine(id, formerIds[(i + 1) % formerIds.length])
      );
    }
  }

  if (cuts) updates.cuts = cuts;
  updates.innerPoints = innerPoints;
  updates.innerLines = innerLines;

  await withUndoGroup(async () => {
    await db.transaction("rw", db.points, db.annotations, async () => {
      if (pointRows.length) await db.points.bulkAdd(pointRows);
      await db.annotations.update(raw.id, updates);
    });
    await syncAutoInnerLinesService({ annotationId: raw.id });
  });
  return { kind: plan.kind, annotationId: raw.id };
}

/**
 * @param {object} params
 * @param {object} params.annotation - the RESOLVED annotation the plan was
 *   built on (pixel points carrying their ids)
 * @param {object} params.plan - buildOffsetPlan result (not refused)
 * @param {{width: number, height: number}} params.imageSize - of the base
 *   map, as used to resolve the annotation
 * @param {Function} params.createAnnotation - useCreateAnnotation()
 * @returns {Promise<{kind: string, annotationId?: string,
 *   createdAnnotationId?: string} | {refused: string}>}
 */
export default async function commitOffsetService({
  annotation,
  plan,
  imageSize,
  createAnnotation,
}) {
  if (!annotation?.id || !plan || plan.refused) {
    return { refused: "NO_GEOMETRY" };
  }
  if (!imageSize?.width || !imageSize?.height) return { refused: "NO_SCALE" };
  const raw = await db.annotations.get(annotation.id);
  if (!raw || raw.deletedAt) return { refused: "HOST_DELETED" };
  const params = { raw, resolved: annotation, plan, imageSize };

  if (plan.kind === OFFSET_KINDS.NEW_POLYLINE) {
    return commitNewPolyline({ ...params, createAnnotation });
  }
  if (plan.kind === OFFSET_KINDS.INNER_LINE) return commitInnerLines(params);
  if (plan.kind === OFFSET_KINDS.CONTOUR_REPLACE) {
    return commitContourReplace(params);
  }
  return { refused: "NO_GEOMETRY" };
}
