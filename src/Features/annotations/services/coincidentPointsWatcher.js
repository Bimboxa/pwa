import db from "App/db/db";
import store from "App/store";

import { setToaster } from "Features/layout/layoutSlice";

import getCoincidentConsecutivePointIndices from "../utils/getCoincidentConsecutivePointIndices";
import { getAnnotationRingClosed } from "../utils/segmentFlags";

// Error toast when a user write leaves two consecutive coincident points on
// the contour (or a cut) of a POLYLINE / POLYGON, or the stored edge of a
// STRIP. Fed by the annotations
// creating / updating hooks of App/db/db.js, so every write path is covered
// (drawing commit, point type toggle, paste, undo…). The check is deferred
// and batched: it runs once the writes settle. Never throws.

const WATCHED_TYPES = new Set(["POLYLINE", "POLYGON", "STRIP"]);
const DELAY_MS = 400;

const pendingIds = new Set();
let timer = null;

export function notifyAnnotationPointsWritten(annotationId) {
  if (!annotationId) return;
  pendingIds.add(annotationId);
  if (timer) clearTimeout(timer);
  timer = setTimeout(runCheck, DELAY_MS);
}

async function runCheck() {
  timer = null;
  const ids = [...pendingIds];
  pendingIds.clear();
  try {
    const annotations = (await db.annotations.bulkGet(ids)).filter(
      (a) => a && !a.deletedAt && WATCHED_TYPES.has(a.type)
    );
    if (annotations.length === 0) return;

    const ringsOf = (a) => [
      { points: a.points, closed: getAnnotationRingClosed(a) },
      ...(a.cuts || []).map((cut) => ({ points: cut?.points, closed: true })),
    ];

    const pointIds = new Set();
    annotations.forEach((a) =>
      ringsOf(a).forEach((ring) =>
        (ring.points || []).forEach((p) => p?.id && pointIds.add(p.id))
      )
    );
    const dbPoints = await db.points.bulkGet([...pointIds]);
    const pointById = new Map();
    dbPoints.forEach((p) => p && pointById.set(p.id, p));

    // db.points wins over inline x / y (same rule as resolvePoints)
    const resolve = (ref) => {
      const point = pointById.get(ref?.id);
      return point ? { ...ref, x: point.x, y: point.y } : ref;
    };

    const faultyCount = annotations.filter((a) =>
      ringsOf(a).some(
        (ring) =>
          getCoincidentConsecutivePointIndices(
            (ring.points || []).map(resolve),
            { closed: ring.closed }
          ).length > 0
      )
    ).length;
    if (faultyCount === 0) return;

    const subject =
      faultyCount === 1 ? "une annotation" : `${faultyCount} annotations`;
    store.dispatch(
      setToaster({
        message: `Points confondus sur ${subject}. Utilisez « Réparer la géométrie ».`,
        severity: "error",
      })
    );
  } catch (error) {
    console.error("[coincidentPointsWatcher]", error);
  }
}
