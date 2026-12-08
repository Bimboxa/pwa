import { useEffect, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { setTracedBaseMapIds } from "../baseMapTracesSlice";

import useDisabledBaseMapIds from "Features/baseMaps/hooks/useDisabledBaseMapIds";

import db from "App/db/db";

import { isOffsetZone } from "Features/offsetZones/utils/offsetZonePredicates";

import buildTraceSegments from "../utils/buildTraceSegments";
import canTraceBaseMapIn2d from "../utils/canTraceBaseMapIn2d";
import getBaseMapTrace from "../utils/getBaseMapTrace";

const EMPTY = [];
const NO_ROWS = {};

// Traces of the VERTICAL base maps switched on in the base maps list (image
// eye, `viewers.visibleBaseMapIdsIn2d`) on the displayed HORIZONTAL base map:
// the red line of LayerBaseMapTraces2d.
//
// Returns a memoized array of
//   { baseMap, trace: {a, b, normalPxPerM}, segments, breakpoints,
//     poseLocked, signature }
// - `segments` / `breakpoints`: see buildTraceSegments (offset zones of the
//   base map + the session breakpoints);
// - `poseLocked`: the base map is placed by a section mark (it holds the
//   clone of a BASE_MAP_LINK) — its pose is derived, not editable here;
// - `signature`: changes whenever the drawn geometry does.
export default function useBaseMapTraces({ baseMap, baseMaps, enabled }) {
  const dispatch = useDispatch();

  // data

  const visibleIds = useSelector((s) => s.viewers.visibleBaseMapIdsIn2d);
  const breakpointsByBaseMapId = useSelector(
    (s) => s.baseMapTraces.breakpointsByBaseMapId
  );
  const { disabledIds } = useDisabledBaseMapIds();

  // helpers

  const tracedBaseMaps = useMemo(() => {
    if (!enabled || !baseMap || baseMap.isPhoto) return EMPTY;
    if (visibleIds.length === 0) return EMPTY;
    const result = (baseMaps ?? []).filter(
      (bm) =>
        !bm.isPhoto &&
        visibleIds.includes(bm.id) &&
        !disabledIds.has(bm.id) &&
        canTraceBaseMapIn2d(bm, baseMap)
    );
    return result.length > 0 ? result : EMPTY;
  }, [enabled, baseMap, baseMaps, visibleIds, disabledIds]);

  const idsKey = tracedBaseMaps.map((bm) => bm.id).join("|");

  // Mirror for the commands (« Déplacer »): the displayed editor only.
  useEffect(() => {
    if (!enabled) return;
    dispatch(setTracedBaseMapIds(idsKey ? idsKey.split("|") : []));
  }, [enabled, idsKey, dispatch]);

  // Offset zones (with their normalized points) + section mark clones of the
  // traced base maps.
  const rowsByBaseMapId = useLiveQuery(async () => {
    const ids = idsKey ? idsKey.split("|") : [];
    if (ids.length === 0) return NO_ROWS;
    const rows = (
      await db.annotations.where("baseMapId").anyOf(ids).toArray()
    ).filter((row) => !row.deletedAt);
    const zoneRows = rows.filter(isOffsetZone);
    const pointIds = zoneRows.flatMap((z) => (z.points ?? []).map((p) => p.id));
    const pointRows = (await db.points.bulkGet(pointIds)).filter(Boolean);
    const pointById = new Map(pointRows.map((p) => [p.id, p]));
    const result = {};
    for (const id of ids) result[id] = { zones: [], poseLocked: false };
    for (const row of rows) {
      const entry = result[row.baseMapId];
      if (!entry) continue;
      if (row.type === "BASE_MAP_LINK" && row.sourceLinkAnnotationId) {
        entry.poseLocked = true;
      }
      if (!isOffsetZone(row)) continue;
      entry.zones.push({
        id: row.id,
        label: row.label,
        zoneOffset: row.zoneOffset,
        points: (row.points ?? [])
          .map((p) => pointById.get(p.id))
          .filter(Boolean)
          .map((p) => ({ x: p.x, y: p.y })),
      });
    }
    return result;
  }, [idsKey]);

  // main

  return useMemo(() => {
    if (tracedBaseMaps === EMPTY) return EMPTY;
    const result = [];
    for (const bm of tracedBaseMaps) {
      const trace = getBaseMapTrace({ source: bm, host: baseMap });
      if (!trace) continue;
      const rows = rowsByBaseMapId?.[bm.id];
      const { segments, breakpoints } = buildTraceSegments({
        zones: rows?.zones ?? EMPTY,
        sessionBreakpoints: breakpointsByBaseMapId[bm.id] ?? EMPTY,
      });
      result.push({
        baseMap: bm,
        trace,
        segments,
        breakpoints,
        poseLocked: Boolean(rows?.poseLocked),
        signature: JSON.stringify([
          trace.a,
          trace.b,
          segments.map((s) => [s.key, s.x0, s.x1, s.offset]),
        ]),
      });
    }
    return result.length > 0 ? result : EMPTY;
  }, [tracedBaseMaps, baseMap, rowsByBaseMapId, breakpointsByBaseMapId]);
}
