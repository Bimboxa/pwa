import { useMemo } from "react";

import useSubtractedSurfacesM2 from "./useSubtractedSurfacesM2";

/**
 * Developed surface (m²) removed by a subtraction on an OPEN-surface source
 * annotation (a POLYLINE sheet — PX wall / inline extrusion, see
 * isPolylineSheetHost). Returns 0 when not applicable.
 *
 * Single-annotation form of useSubtractedSurfacesM2 (same computation as the
 * multi-selection totals).
 */
export default function useSubtractedSurfaceM2(annotation) {
  const annotations = useMemo(
    () => (annotation ? [annotation] : []),
    [annotation]
  );
  const removedM2ById = useSubtractedSurfacesM2(annotations);
  return removedM2ById[annotation?.id] ?? 0;
}
