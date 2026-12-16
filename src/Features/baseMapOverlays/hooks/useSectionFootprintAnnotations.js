import { useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";

import useBaseMapsGridAnnotations from "Features/baseMapsGrid/hooks/useBaseMapsGridAnnotations";
import useDisabledBaseMapIds from "Features/baseMaps/hooks/useDisabledBaseMapIds";

import canTraceBaseMapIn2d from "Features/baseMapTraces/utils/canTraceBaseMapIn2d";
import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";
import baseMapPointToBaseMap from "Features/baseMaps/js/baseMapPointToBaseMap";
import getBaseMapForRender from "Features/threedEditor/js/utilsAnnotationsManager/getBaseMapForRender";
import { getAnnotationFootprintMultiPolygonOnBaseMap } from "Features/threedEditor/js/utilsAnnotationsManager/getAnnotationFootprintOnBaseMap";

import { getOverlayFootprintId } from "../utils/getOverlayFootprintAnnotations";

const EMPTY = [];
const NO_IDS = [];

// Under this length (host px) a flat projection is a point: nothing to draw.
const MIN_SEGMENT_PX = 0.5;

function getSize(baseMap) {
  return typeof baseMap?.getImageSize === "function"
    ? baseMap.getImageSize()
    : baseMap?.image?.imageSize;
}

// An annotation with no thickness along the normal of its section projects
// on the plan as a segment of the trace: the two extreme projected points.
function getFlatProjectionSegment({ annotation, source, host }) {
  const sourceSize = getSize(source);
  const hostSize = getSize(host);
  if (!sourceSize?.width || !hostSize?.width) return null;
  const altitude = Number(annotation.offsetZ) || 0;
  const refs = [
    ...(annotation.points ?? []),
    ...(annotation.cuts ?? []).flatMap((cut) => cut?.points ?? []),
    ...(annotation.point ? [annotation.point] : []),
  ];
  const projected = [];
  for (const ref of refs) {
    if (!Number.isFinite(ref?.x) || !Number.isFinite(ref?.y)) continue;
    const rel = baseMapPointToBaseMap(
      { x: ref.x / sourceSize.width, y: ref.y / sourceSize.height },
      source,
      host,
      { altitude }
    );
    if (!rel) continue;
    projected.push({
      x: rel.x * hostSize.width,
      y: rel.y * hostSize.height,
    });
  }
  if (projected.length < 2) return null;
  // The points are aligned (trace of the section): the extreme pair along
  // the widest axis.
  const xs = projected.map((p) => p.x);
  const ys = projected.map((p) => p.y);
  const alongX =
    Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys);
  const sorted = [...projected].sort((p, q) =>
    alongX ? p.x - q.x : p.y - q.y
  );
  const a = sorted[0];
  const b = sorted[sorted.length - 1];
  if (Math.hypot(b.x - a.x, b.y - a.y) < MIN_SEGMENT_PX) return null;
  return [a, b];
}

function getLineColor(annotation) {
  return annotation.strokeColor ?? annotation.fillColor ?? annotation.color;
}

// Geometry of the footprint of one section annotation on the host plan:
//   { polygons: [[outerRing, ...holeRings], ...] } (rings of [x, y]) or
//   { segment: [a, b] } or null.
async function computeFootprint({ annotation, source, host }) {
  const multiPolygon = await getAnnotationFootprintMultiPolygonOnBaseMap({
    annotation,
    forRender: getBaseMapForRender(source),
    transform: getBaseMapTransform(source),
    hostForRender: getBaseMapForRender(host),
    hostTransform: getBaseMapTransform(host),
  });
  const polygons = (multiPolygon ?? []).filter(
    (polygon) => polygon?.[0]?.length >= 3
  );
  if (polygons.length > 0) return { polygons };
  const segment = getFlatProjectionSegment({ annotation, source, host });
  return segment ? { segment } : null;
}

const toPoints = (ring) => {
  // polygon-clipping closes its rings: drop the repeated last vertex
  const last = ring[ring.length - 1];
  const open =
    ring.length > 1 && last[0] === ring[0][0] && last[1] === ring[0][1]
      ? ring.slice(0, -1)
      : ring;
  return open.map(([x, y]) => ({ x, y }));
};

function buildPseudoAnnotations({ annotation, footprint, source, hostId }) {
  const base = {
    // Style fields (colour, template, listing) come from the original, which
    // is what makes the footprint read as "that annotation".
    ...annotation,
    baseMapId: hostId,
    point: null,
    isForeignFootprint: true,
    isOverlayFootprint: true,
    foreignAnnotationId: annotation.id,
    foreignBaseMapId: source.id,
    foreignBaseMapName: source.name ?? null,
    // A projection: never a 3D solid, never quantities of its own.
    shape3D: null,
    height: 0,
    offsetZ: 0,
    isMesh3d: false,
    isMeshCell: false,
    parentAnnotationId: null,
    mesh3d: undefined,
    innerPoints: undefined,
    innerLines: undefined,
    guideLines: undefined,
    profileLines: undefined,
    isoHeightLines: undefined,
    layoutLines: undefined,
    heightCuts: undefined,
    subtractionTargetIds: undefined,
    subtractionTargets: undefined,
    _foreignSubtractionTargets: undefined,
    _foreignSubtractionFootprints: undefined,
    strokeType: "DASHED",
  };
  const id = getOverlayFootprintId(annotation.id);
  if (footprint.segment) {
    return [
      {
        ...base,
        id,
        type: "POLYLINE",
        closeLine: false,
        points: footprint.segment,
        cuts: [],
        strokeColor: getLineColor(annotation),
        strokeWidth: 2,
        strokeWidthUnit: "PX",
      },
    ];
  }
  return footprint.polygons.map((polygon, index) => ({
    ...base,
    // (a solid in several pieces: one footprint per piece)
    id: index === 0 ? id : `${id}#${index}`,
    type: "POLYGON",
    closeLine: true,
    points: toPoints(polygon[0]),
    cuts: polygon
      .slice(1)
      .filter((ring) => ring?.length >= 3)
      .map((ring, holeIndex) => ({
        id: `${id}#${index}-cut-${holeIndex}`,
        points: toPoints(ring),
      })),
    fillOpacity: 0.25,
  }));
}

// Generic plan footprints of the annotations of the SECTION base maps
// (VERTICAL, on a HORIZONTAL main one) whose annotations badge is on in the
// base maps list: for each annotation, the silhouette of its real 3D solid
// projected on the main base map — or, when it has no thickness along the
// normal of its section, the segment it covers on the trace.
//
// Read-only "overlay::" pseudo annotations (constants/foreignFootprint.js),
// in the pixels of the main base map: selectable, never editable, and
// « Dupliquer » copies their contour onto the main base map.
//
// The solids are built asynchronously; a footprint is computed once per
// (annotation object, poses of both base maps) and kept until one changes.
export default function useSectionFootprintAnnotations({
  baseMap,
  baseMaps,
  enabled,
  forViewerKey,
}) {
  // data

  const annotationsIds = useSelector(
    (s) => s.viewers.annotationsBaseMapIdsIn2d
  );
  const { disabledIds } = useDisabledBaseMapIds();

  // helpers

  const sectionBaseMaps = useMemo(() => {
    if (!enabled || !baseMap || baseMap.isPhoto) return EMPTY;
    if (annotationsIds.length === 0) return EMPTY;
    const result = (baseMaps ?? []).filter(
      (bm) =>
        !bm.isPhoto &&
        annotationsIds.includes(bm.id) &&
        !disabledIds.has(bm.id) &&
        canTraceBaseMapIn2d(bm, baseMap)
    );
    return result.length > 0 ? result : EMPTY;
  }, [enabled, baseMap, baseMaps, annotationsIds, disabledIds]);

  const sectionBaseMapIds = useMemo(
    () =>
      sectionBaseMaps === EMPTY ? NO_IDS : sectionBaseMaps.map((bm) => bm.id),
    [sectionBaseMaps]
  );

  const annotationsByBaseMapId = useBaseMapsGridAnnotations({
    baseMapIds: sectionBaseMapIds,
    forViewerKey,
    ignoreHideAnnotations: true,
  });

  // state

  const [result, setResult] = useState(EMPTY);
  // annotation object -> { poseKey, pseudoAnnotations }
  const cacheRef = useRef(new WeakMap());

  // effects

  useEffect(() => {
    if (sectionBaseMaps === EMPTY) {
      setResult(EMPTY);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      const hostPose = JSON.stringify([
        baseMap.id,
        getBaseMapTransform(baseMap),
        getBaseMapForRender(baseMap),
      ]);
      const pseudoAnnotations = [];
      for (const source of sectionBaseMaps) {
        const poseKey = `${hostPose}|${JSON.stringify([
          getBaseMapTransform(source),
          getBaseMapForRender(source),
        ])}`;
        for (const annotation of annotationsByBaseMapId[source.id] ?? []) {
          if (annotation.hidden || annotation.isForeignFootprint) continue;
          let entry = cacheRef.current.get(annotation);
          if (!entry || entry.poseKey !== poseKey) {
            const footprint = await computeFootprint({
              annotation,
              source,
              host: baseMap,
            });
            if (cancelled) return;
            // (built once: the pseudo annotations keep their identity
            // while neither the annotation nor the poses change)
            entry = {
              poseKey,
              pseudoAnnotations: footprint
                ? buildPseudoAnnotations({
                    annotation,
                    footprint,
                    source,
                    hostId: baseMap.id,
                  })
                : EMPTY,
            };
            cacheRef.current.set(annotation, entry);
          }
          pseudoAnnotations.push(...entry.pseudoAnnotations);
        }
      }
      if (cancelled) return;
      setResult((prev) => {
        if (pseudoAnnotations.length === 0) return EMPTY;
        const same =
          prev.length === pseudoAnnotations.length &&
          prev.every((a, index) => a === pseudoAnnotations[index]);
        return same ? prev : pseudoAnnotations;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [sectionBaseMaps, annotationsByBaseMapId, baseMap]);

  return result;
}
