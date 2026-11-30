import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";

import {
  adaptiveArcSamples,
  expandRingWithOffsets,
} from "Features/geometry/utils/arcSampling";

import computeAutoInnerLineEdges from "../utils/computeAutoInnerLineEdges";
import {
  getInnerLineVertexIds,
  getValidInnerLines,
} from "../utils/getInnerLineEdges";

const hasLines = (lines) => (lines || []).some((l) => l?.points?.length >= 2);

// Keeps the AUTO inner lines of a POLYGON in step with its 3D faces — to call
// after any write changing a vertex height or the inner lines themselves.
//
// An inner line tagged `isAuto: true` was not drawn by the user: it is a fold
// of the 3D top face (a face delimited by the drawn lines that is not planar
// any more, see computeAutoInnerLineEdges). This service adds the missing
// ones and removes the ones whose two sides became coplanar. Lines WITHOUT
// the tag are the user's: never added, never removed here.
//
// Not applicable (nothing written) on a mesh annotation, or when iso lines /
// profiles / a slope guide own the surface. Returns true when the row was
// written. Call it inside the undo group of the write it follows.
export default async function syncAutoInnerLinesService({ annotationId }) {
  if (!annotationId) return false;
  const annotation = await db.annotations.get(annotationId);
  if (!annotation || annotation.type !== "POLYGON" || annotation.isMesh3d)
    return false;
  if (
    hasLines(annotation.isoHeightLines) ||
    hasLines(annotation.profileLines) ||
    hasLines(annotation.guideLines)
  )
    return false;

  const baseMap = await db.baseMaps.get(annotation.baseMapId);
  const imageSize = baseMap?.image?.imageSize;
  const meterByPx = Number(baseMap?.meterByPx);
  // Without a scale, plan lengths and heights cannot be compared.
  if (!imageSize?.width || !imageSize?.height || !(meterByPx > 0)) return false;

  const refs = [
    ...(annotation.points || []),
    ...(annotation.innerPoints || []),
    ...(annotation.cuts || []).flatMap((cut) => cut?.points || []),
  ];
  const rows = await db.points.bulkGet([
    ...new Set(refs.map((ref) => ref?.id).filter(Boolean)),
  ]);
  const rowById = new Map(rows.filter(Boolean).map((row) => [row.id, row]));
  // Refs → metric points (x, y in meters, like the offsets).
  const toMetric = (list) =>
    (list || [])
      .filter((ref) => rowById.has(ref?.id))
      .map((ref) => ({
        ...ref,
        x: rowById.get(ref.id).x * imageSize.width * meterByPx,
        y: rowById.get(ref.id).y * imageSize.height * meterByPx,
      }));
  const contour = toMetric(annotation.points);
  if (contour.length < 3) return false;

  const lines = getValidInnerLines(annotation);
  const manual = lines.filter((line) => !line.isAuto);
  const autoEdges = computeAutoInnerLineEdges({
    // Same arc expansion as the 3D build (the samples carry no id).
    contour: expandRingWithOffsets(contour, adaptiveArcSamples, true),
    holes: (annotation.cuts || [])
      .map((cut) => toMetric(cut?.points))
      .filter((ring) => ring.length >= 3)
      .map((ring) => expandRingWithOffsets(ring, adaptiveArcSamples, true)),
    innerPoints: toMetric(annotation.innerPoints),
    manualEdges: manual.map((line) => line.points.map((p) => p.pointId)),
    vertexIds: getInnerLineVertexIds(annotation),
  });

  // An auto line that is still a fold keeps its id (selection, parts).
  const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const keyOf = (line) =>
    pairKey(line.points[0].pointId, line.points[1].pointId);
  const prevAuto = new Map(
    lines.filter((line) => line.isAuto).map((line) => [keyOf(line), line])
  );
  const nextAuto = autoEdges.map(
    ([a, b]) =>
      prevAuto.get(pairKey(a, b)) ?? {
        id: nanoid(),
        points: [{ pointId: a }, { pointId: b }],
        isAuto: true,
      }
  );

  const unchanged =
    nextAuto.length === prevAuto.size &&
    nextAuto.every((line) => prevAuto.has(keyOf(line))) &&
    lines.length === (annotation.innerLines || []).length;
  if (unchanged) return false;
  await db.annotations.update(annotationId, {
    innerLines: [...manual, ...nextAuto],
  });
  return true;
}
