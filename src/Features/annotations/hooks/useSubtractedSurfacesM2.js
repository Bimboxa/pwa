import { useMemo, useState, useEffect, useRef } from "react";

import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import getItemsByKey from "Features/misc/utils/getItemsByKey";
import computeSubtractedSurfaceM2Async from "Features/threedEditor/js/utilsAnnotationsManager/computeSubtractedSurfaceM2Async";
import getBaseMapForRender from "Features/threedEditor/js/utilsAnnotationsManager/getBaseMapForRender";

import isPolylineSheetHost from "../utils/isPolylineSheetHost";

const EMPTY = {};

// Digest of everything geometry-affecting for one host and its targets.
function getHostSignature(annotation) {
  return [
    annotation.id,
    annotation.updatedAt,
    annotation.baseMapId,
    // A sheet's lateral surface follows its height and vertical offsets.
    [annotation.height, annotation.offsetZ, annotation.strokeWidthUnit],
    (annotation.points || []).map((p) => [
      p.x,
      p.y,
      p.type,
      p.offsetTop,
      p.offsetBottom,
    ]),
    annotation.subtractionTargets.map((t) => [
      t.id,
      t.updatedAt,
      t.height,
      t.offsetZ,
      t.baseMapId,
      (t.points || []).map((p) => [p.x, p.y, p.offsetTop, p.offsetBottom]),
    ]),
  ];
}

/**
 * Developed surface (m²) removed by the subtractions of OPEN-surface source
 * annotations (POLYLINE sheets — PX wall / inline extrusion, see
 * isPolylineSheetHost), as a map { [annotationId]: removedM2 }. Annotations
 * that are not such a host (or have no subtraction target) are absent from
 * the map (= 0).
 *
 * Runs the same 3D boolean carve headlessly, one host after the other, and
 * returns the area differences, so callers can subtract them from the hosts'
 * displayed surface. Single source for the single-selection display
 * (useSubtractedSurfaceM2) and the multi-selection totals: both must agree.
 *
 * Reads each ANNOTATION's own base map, not the selected one: the properties
 * panel can be open on an annotation belonging to another map, and using the
 * selected map's metrics silently produced a wrong area.
 */
export default function useSubtractedSurfacesM2(annotations) {
  const { value: baseMaps, baseMapsUpdatedAt } = useBaseMaps({
    includeDetails: true,
    includeDisabledListings: true,
  });
  const [removedM2ById, setRemovedM2ById] = useState(EMPTY);

  const baseMapById = useMemo(
    () => getItemsByKey(baseMaps ?? [], "id"),
    [baseMaps]
  );

  const hosts = useMemo(
    () =>
      (annotations ?? []).filter(
        (a) => isPolylineSheetHost(a) && a.subtractionTargets?.length > 0
      ),
    [annotations]
  );

  // Recompute only when something geometry-affecting changes.
  const signature = useMemo(() => {
    if (hosts.length === 0) return null;
    return JSON.stringify({
      hosts: hosts.map(getHostSignature),
      // A base map moved in 3D changes the cross-base-map result.
      bm: baseMapsUpdatedAt,
    });
  }, [hosts, baseMapsUpdatedAt]);

  // Latest inputs, read by the effect (its trigger is the signature).
  const inputsRef = useRef({ hosts, baseMapById });
  inputsRef.current = { hosts, baseMapById };

  // The hosts' base maps may load after the annotations.
  const baseMapsReady = hosts.every((a) => Boolean(baseMapById[a.baseMapId]));

  useEffect(() => {
    let cancelled = false;
    if (!signature) {
      setRemovedM2ById(EMPTY);
      return;
    }
    const { hosts, baseMapById } = inputsRef.current;

    (async () => {
      const result = {};
      for (const annotation of hosts) {
        const baseMapForRender = getBaseMapForRender(
          baseMapById[annotation.baseMapId]
        );
        if (!baseMapForRender?.imageWidth || !baseMapForRender?.meterByPx) {
          continue;
        }
        const targets = annotation.subtractionTargets;
        const isCrossBaseMap = targets.some(
          (t) => t?.baseMapId && t.baseMapId !== annotation.baseMapId
        );
        const v = await computeSubtractedSurfaceM2Async(
          annotation,
          baseMapForRender,
          targets,
          isCrossBaseMap
            ? {
                sourceBaseMapId: annotation.baseMapId,
                baseMapsById: baseMapById,
              }
            : undefined
        );
        if (cancelled) return;
        if (v?.removedM2 > 0) result[annotation.id] = v.removedM2;
      }
      if (!cancelled) setRemovedM2ById(result);
    })();

    return () => {
      cancelled = true;
    };
    // `signature` is the geometry digest (it folds in the hosts, their
    // targets and baseMapsUpdatedAt), so it is the real trigger here.
  }, [signature, baseMapsReady]);

  return removedM2ById;
}
