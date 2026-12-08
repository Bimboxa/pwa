import { useEffect, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { setPreviewBaseMapIds } from "../baseMapTracesSlice";

import useDisabledBaseMapIds from "Features/baseMaps/hooks/useDisabledBaseMapIds";

import db from "App/db/db";

import { isOffsetZone } from "Features/offsetZones/utils/offsetZonePredicates";

import buildTraceSegments from "../utils/buildTraceSegments";
import canTraceBaseMapIn2d from "../utils/canTraceBaseMapIn2d";
import getBaseMapTrace from "../utils/getBaseMapTrace";
import { clipSegmentToRect } from "../utils/getVisibleTraceRange";

const EMPTY = [];
const NO_ZONES = {};
// px around the host image still counted as crossing it
const EDGE_TOLERANCE_PX = 1;

function getImageSize(baseMap) {
  return typeof baseMap?.getImageSize === "function"
    ? baseMap.getImageSize()
    : baseMap?.image?.imageSize;
}

// The trace of `source` crosses the image of the horizontal base map `host`.
function crossesImage(source, host) {
  const size = getImageSize(host);
  if (!size?.width || !size?.height) return false;
  if (!canTraceBaseMapIn2d(source, host)) return false;
  const trace = getBaseMapTrace({ source, host });
  if (!trace) return false;
  return Boolean(
    clipSegmentToRect(trace.a, trace.b, {
      left: -EDGE_TOLERANCE_PX,
      top: -EDGE_TOLERANCE_PX,
      right: size.width + EDGE_TOLERANCE_PX,
      bottom: size.height + EDGE_TOLERANCE_PX,
    })
  );
}

// VERTICAL base maps the elevation view popper (PopperBaseMapTracePreview)
// can show in the 2D editor: the ones whose trace CROSSES the image of a
// displayed HORIZONTAL base map — the main one, or one overlaid on it with
// its image on (`overlays` of useBaseMapOverlays). The eyes of the vertical
// base maps themselves (« Traits de coupe » eye, image eye in the list) do
// not count: they only rule the red lines of the editor (useBaseMapTraces).
//
// Returns a memoized array of { baseMap, trace, segments, signature } — the
// fields of useBaseMapTraces the popper reads, the trace in px of the MAIN
// base map (it may lie out of its image).
export default function useBaseMapTracePreviewEntries({
  baseMap,
  baseMaps,
  overlays,
  enabled,
}) {
  const dispatch = useDispatch();

  // data

  const breakpointsByBaseMapId = useSelector(
    (s) => s.baseMapTraces.breakpointsByBaseMapId
  );
  const { disabledIds } = useDisabledBaseMapIds();

  // helpers

  const crossing = useMemo(() => {
    if (!enabled || !baseMap || baseMap.isPhoto) return EMPTY;
    const hosts = [
      baseMap,
      ...(overlays ?? []).filter((o) => o.showImage).map((o) => o.baseMap),
    ];
    const result = [];
    (baseMaps ?? []).forEach((bm) => {
      if (bm.isPhoto || disabledIds.has(bm.id)) return;
      if (!canTraceBaseMapIn2d(bm, baseMap)) return;
      if (!hosts.some((host) => crossesImage(bm, host))) return;
      const trace = getBaseMapTrace({ source: bm, host: baseMap });
      if (!trace) return;
      result.push({ baseMap: bm, trace });
    });
    return result.length > 0 ? result : EMPTY;
  }, [enabled, baseMap, baseMaps, overlays, disabledIds]);

  const idsKey = crossing.map((c) => c.baseMap.id).join("|");

  // Mirror for the commands (« Vue de l'élévation »): the displayed editor.
  useEffect(() => {
    if (!enabled) return;
    dispatch(setPreviewBaseMapIds(idsKey ? idsKey.split("|") : []));
  }, [enabled, idsKey, dispatch]);

  // Offset zones of these base maps, with their normalized points.
  const zonesByBaseMapId = useLiveQuery(async () => {
    const ids = idsKey ? idsKey.split("|") : [];
    if (ids.length === 0) return NO_ZONES;
    const zoneRows = (
      await db.annotations.where("baseMapId").anyOf(ids).toArray()
    ).filter((row) => !row.deletedAt && isOffsetZone(row));
    const pointIds = zoneRows.flatMap((z) => (z.points ?? []).map((p) => p.id));
    const pointRows = (await db.points.bulkGet(pointIds)).filter(Boolean);
    const pointById = new Map(pointRows.map((p) => [p.id, p]));
    const result = {};
    zoneRows.forEach((row) => {
      (result[row.baseMapId] ??= []).push({
        id: row.id,
        label: row.label,
        zoneOffset: row.zoneOffset,
        points: (row.points ?? [])
          .map((p) => pointById.get(p.id))
          .filter(Boolean)
          .map((p) => ({ x: p.x, y: p.y })),
      });
    });
    return result;
  }, [idsKey]);

  // main

  return useMemo(() => {
    if (crossing === EMPTY) return EMPTY;
    return crossing.map(({ baseMap: bm, trace }) => {
      const { segments } = buildTraceSegments({
        zones: zonesByBaseMapId?.[bm.id] ?? EMPTY,
        sessionBreakpoints: breakpointsByBaseMapId[bm.id] ?? EMPTY,
      });
      return {
        baseMap: bm,
        trace,
        segments,
        signature: JSON.stringify([
          trace.a,
          trace.b,
          segments.map((s) => [s.key, s.x0, s.x1, s.offset]),
        ]),
      };
    });
  }, [crossing, zonesByBaseMapId, breakpointsByBaseMapId]);
}
