import db from "App/db/db";

import { triggerBaseMapsUpdate } from "Features/baseMaps/baseMapsSlice";

import syncRevolutionAxesFromVerticalBaseMapService from "Features/revolutionAxes/services/syncRevolutionAxesFromVerticalBaseMapService";

import getBaseMapPoseFromTraceGesture from "../utils/getBaseMapPoseFromTraceGesture";

/**
 * Drop of the « Déplacer » tool on a base map trace (pseudo annotation of
 * getBaseMapTraceAnnotations): the VERTICAL base map is translated by
 * `deltaPx`, expressed in the pixel frame of the displayed base map (`host`).
 * Same writes as the 3D move tool: `position` (+ unchanged `angleDeg`), then
 * the revolution axes placed on the base map follow.
 */
export default async function moveBaseMapTraceService({
  traceAnnotation,
  deltaPx,
  host,
  dispatch,
}) {
  const source = traceAnnotation?.traceBaseMap;
  const trace = traceAnnotation?.trace;
  if (!source || !trace || !deltaPx) return { ok: false };
  const shift = (p) => ({ x: p.x + deltaPx.x, y: p.y + deltaPx.y });
  const patch = getBaseMapPoseFromTraceGesture({
    source,
    host,
    a0: trace.a,
    b0: trace.b,
    a1: shift(trace.a),
    b1: shift(trace.b),
  });
  if (!patch) return { ok: false };
  await db.baseMaps.update(source.id, patch);
  dispatch?.(triggerBaseMapsUpdate());
  await syncRevolutionAxesFromVerticalBaseMapService({
    baseMapId: source.id,
    dispatch,
  });
  return { ok: true };
}
