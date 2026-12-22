import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";

import collapseArcsInPolyline from "Features/geometry/utils/collapseArcsInPolyline";

import mergeCutWithOverlappingCuts from "./mergeCutWithOverlappingCuts";
import resolveCuts from "./resolveCuts";

// Cuts of `host` once the drawn `cut` is added, when it bites into existing
// ones: the overlapped cuts and the new one become ONE cut, their union (see
// mergeCutWithOverlappingCuts). Reads only — the caller writes.
//
//   - `cut`: the new raw cut ({ points: [{ id, type? }] }),
//   - `cutPointsPx`: its points in pixels, same order ({ x, y, type? }).
//
// Returns null when the cut is to be appended as it is (no overlap, or an
// overlapped cut is driven by something else: `cutHostId`, an opening carved
// as an inner ring, legacy inline coordinates). Otherwise
// `{ cuts, newPointRows }`: the host's new cuts — the merged one takes the
// place, id and props of the first cut it absorbs — and the db.points rows
// (NORMALIZED) of the vertices created where two cuts cross.
export default async function getHostCutsWithMergedCut({
  host,
  cut,
  cutPointsPx,
  imageSize,
}) {
  const rawCuts = host?.cuts ?? [];
  const { width, height } = imageSize ?? {};
  if (!rawCuts.length || !cut?.points?.length || !width || !height) return null;

  const refIds = rawCuts
    .flatMap((c) => c?.points ?? [])
    .map((ref) => ref?.id)
    .filter(Boolean);
  const rows = await db.points.bulkGet([...new Set(refIds)]);
  const pointsIndex = {};
  for (const row of rows) if (row) pointsIndex[row.id] = row;
  const cutsPx = resolveCuts({ cuts: rawCuts, pointsIndex, imageSize });
  if (!cutsPx) return null;

  // cuts carved by an opening: reflowOpeningsForHostService rewrites them
  const openingRels = host.id
    ? await db.relAnnotationOpenings
        .where("hostAnnotationId")
        .equals(host.id)
        .toArray()
    : [];
  const openingCutIds = new Set(
    openingRels.map((rel) => rel?.carve?.cutId).filter(Boolean)
  );
  const isLockedCut = (_, index) => {
    const raw = rawCuts[index];
    return Boolean(
      raw?.cutHostId ||
        (raw?.id && openingCutIds.has(raw.id)) ||
        (raw?.points ?? []).some(
          (ref) => typeof ref?.x === "number" || typeof ref?.y === "number"
        )
    );
  };

  const newCutPx = {
    points: cut.points.map((ref, i) => ({
      id: ref.id,
      x: cutPointsPx?.[i]?.x,
      y: cutPointsPx?.[i]?.y,
      type: ref.type,
    })),
  };

  const merged = mergeCutWithOverlappingCuts({
    cuts: cutsPx,
    newCut: newCutPx,
    isLockedCut,
    collapseArcs: collapseArcsInPolyline,
  });
  if (!merged) return null;

  const absorbed = new Set(merged.absorbedIndexes);
  const firstIndex = merged.absorbedIndexes[0];

  const rawRefById = new Map();
  for (const index of merged.absorbedIndexes) {
    for (const ref of rawCuts[index].points ?? []) {
      if (ref?.id && !rawRefById.has(ref.id)) rawRefById.set(ref.id, ref);
    }
  }
  for (const ref of cut.points) {
    if (ref?.id && !rawRefById.has(ref.id)) rawRefById.set(ref.id, ref);
  }

  const newPointRows = [];
  const refs = merged.points.map((p) => {
    if (p.id && rawRefById.has(p.id)) {
      return { ...rawRefById.get(p.id), type: p.type };
    }
    const id = nanoid();
    newPointRows.push({
      id,
      x: p.x / width,
      y: p.y / height,
      projectId: host.projectId,
      baseMapId: host.baseMapId,
      listingId: host.listingId,
    });
    return { id, type: p.type };
  });

  // per-segment indexes no longer match the merged ring
  // eslint-disable-next-line no-unused-vars
  const { hiddenSegmentsIdx, ...firstCutProps } = rawCuts[firstIndex];
  const mergedCut = { ...firstCutProps, points: refs };
  if (!mergedCut.label && cut.label) mergedCut.label = cut.label;

  const cuts = rawCuts
    .map((raw, index) => (index === firstIndex ? mergedCut : raw))
    .filter((_, index) => index === firstIndex || !absorbed.has(index));

  return { cuts, newPointRows };
}
