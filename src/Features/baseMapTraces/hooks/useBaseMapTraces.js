import { useEffect, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { setTracedBaseMapIds } from "../baseMapTracesSlice";
import { selectShowSectionLines } from "Features/popperMapListings/popperMapListingsSlice";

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
// the red line of LayerBaseMapTraces2d. All hidden while the « Traits de
// coupe » eye of the base maps list is off. While it is on, the VERTICAL
// base maps switched off in the list are returned too, as `ghost` entries:
// their bare line, drawn lighter, a click on it switches the base map on.
//
// Returns a memoized array of
//   { baseMap, trace: {a, b, normalPxPerM}, segments, breakpoints,
//     poseLocked, signature, ghost }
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
  const showSectionLines = useSelector(selectShowSectionLines);

  // helpers

  // Every base map that can be drawn as a trace: the ones switched on in
  // the list, and the others (ghosts).
  const traceableBaseMaps = useMemo(() => {
    if (!enabled || !baseMap || baseMap.isPhoto) return EMPTY;
    if (!showSectionLines) return EMPTY;
    const result = (baseMaps ?? []).filter(
      (bm) =>
        !bm.isPhoto &&
        !disabledIds.has(bm.id) &&
        canTraceBaseMapIn2d(bm, baseMap)
    );
    return result.length > 0 ? result : EMPTY;
  }, [enabled, baseMap, baseMaps, disabledIds, showSectionLines]);

  // The traces themselves (switched on): the only ones the commands see.
  const idsKey = traceableBaseMaps
    .filter((bm) => visibleIds.includes(bm.id))
    .map((bm) => bm.id)
    .join("|");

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
    if (traceableBaseMaps === EMPTY) return EMPTY;
    const result = [];
    for (const bm of traceableBaseMaps) {
      const trace = getBaseMapTrace({ source: bm, host: baseMap });
      if (!trace) continue;
      if (!visibleIds.includes(bm.id)) {
        result.push({
          baseMap: bm,
          trace,
          segments: EMPTY,
          breakpoints: EMPTY,
          poseLocked: false,
          signature: JSON.stringify([trace.a, trace.b]),
          ghost: true,
        });
        continue;
      }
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
        ghost: false,
        signature: JSON.stringify([
          trace.a,
          trace.b,
          segments.map((s) => [s.key, s.x0, s.x1, s.offset]),
        ]),
      });
    }
    return result.length > 0 ? result : EMPTY;
  }, [
    traceableBaseMaps,
    visibleIds,
    baseMap,
    rowsByBaseMapId,
    breakpointsByBaseMapId,
  ]);
}
