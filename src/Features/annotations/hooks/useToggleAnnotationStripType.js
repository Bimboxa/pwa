import { useSelector } from "react-redux";
import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useReflowOpeningsForHosts from "Features/mapEditor/hooks/useReflowOpeningsForHosts";
import useUpdateAnnotation from "./useUpdateAnnotation";

import offsetStripToggleLine from "Features/annotations/utils/offsetStripToggleLine";
import {
  SEGMENT_FLAG_FIELDS,
  segmentIdxToPointIds,
} from "Features/annotations/utils/segmentFlags";

/**
 * Cycles an annotation through POLYLINE -> STRIP(side A) -> STRIP(side B) -> POLYLINE
 * while keeping the thick band visually fixed.
 *
 * A STRIP stores one EDGE of the band (the band extends by the full strokeWidth in
 * the perpendicular direction). A POLYLINE is a stroke centered on its points. To
 * keep the band at [C - W/2, C + W/2] across states, the points are parallel-offset:
 *   - POLYLINE(C) -> STRIP side A: edge = offset(C, -W/2), orientation +1
 *   - STRIP side A -> STRIP side B: edge = offset(edge, +W),  orientation -1
 *   - STRIP side B -> POLYLINE:    center = offset(edge, -W/2)
 *
 * Open and closed lines. A closed line (closeLine) is offset as a ring:
 * positive = outward, the sign convention of the closed STRIP renderer
 * (offsetPolygon in getStripePolygons), so the same three distances apply.
 * The toggle is a no-op when the inward offset does not fit in the ring.
 *
 * Arcs. The offset is arc-aware (offsetStripToggleLine): a square → circle →
 * square arc becomes the concentric arc, and each new point reference keeps
 * the `type` / `offsetBottom` / `offsetTop` of the point it replaces — these
 * live on the annotation's point references, not in db.points.
 */
export default function useToggleAnnotationStripType() {
  const baseMap = useMainBaseMap();
  const updateAnnotation = useUpdateAnnotation();
  const reflowOpenings = useReflowOpeningsForHosts();
  const projectId = useSelector((s) => s.projects.selectedProjectId);

  return async (annotation) => {
    if (!annotation?.id) return;

    const { type, points = [], closeLine } = annotation;
    if (!["POLYLINE", "STRIP"].includes(type)) return;
    const closed = closeLine === true;
    if (points.length < (closed ? 3 : 2)) return;

    const meterByPx = baseMap?.meterByPx ?? baseMap?.getMeterByPx?.();
    const imageSize = baseMap?.getImageSize?.() || baseMap?.image?.imageSize;
    if (!imageSize?.width || !imageSize?.height) return;

    // Band width in pixels (matches getStripePolygons unit conversion).
    const strokeWidth = annotation.strokeWidth ?? 2;
    const strokeWidthUnit = annotation.strokeWidthUnit ?? "PX";
    const Wpx =
      strokeWidthUnit === "CM" && meterByPx > 0
        ? (strokeWidth * 0.01) / meterByPx
        : strokeWidth;

    // annotation.points are already resolved to pixel space.
    const pts = points.map((p) => ({ x: p.x, y: p.y, type: p.type }));
    const orientation = annotation.stripOrientation ?? 1;
    const offset = (line, distance) =>
      offsetStripToggleLine(line, distance, closed);

    let newPixelPoints;
    let fields;
    let resetHidden = false;

    if (type === "POLYLINE") {
      // -> STRIP side A
      newPixelPoints = offset(pts, -Wpx / 2);
      fields = { type: "STRIP", stripOrientation: 1 };
    } else if (orientation >= 0) {
      // STRIP side A -> STRIP side B
      newPixelPoints = offset(pts, Wpx);
      fields = { type: "STRIP", stripOrientation: -1 };
    } else {
      // STRIP side B -> POLYLINE: the band openings (hidden segments) don't
      // apply to a plain stroke — reset them.
      newPixelPoints = offset(pts, -Wpx / 2);
      fields = {
        type: "POLYLINE",
        stripOrientation: undefined,
        cuts: undefined,
      };
      resetHidden = true;
    }

    // null when the offset does not fit (ring or arc radius too small).
    if (!newPixelPoints || newPixelPoints.length !== points.length) return;

    // New normalized point records (fresh ids — never mutate shared points).
    const newRecords = newPixelPoints.map((p) => ({
      id: nanoid(),
      x: p.x / imageSize.width,
      y: p.y / imageSize.height,
      projectId,
      baseMapId: annotation.baseMapId,
      listingId: annotation.listingId,
    }));
    // The per-point fields stored on the references follow, 1:1.
    const refs = newRecords.map((r, i) => {
      const { type, offsetBottom, offsetTop } = points[i];
      return {
        id: r.id,
        ...(type === "circle" && { type }),
        ...(offsetBottom && { offsetBottom }),
        ...(offsetTop && { offsetTop }),
      };
    });

    // The offset maps points 1:1 but mints fresh ids: re-key the id-based
    // flag arrays positionally from the resolved effective indices, and clear
    // the legacy index fields (segmentFlags.js).
    const flagFields = {};
    for (const { idxField, idField } of SEGMENT_FLAG_FIELDS) {
      const skip = resetHidden && idxField === "hiddenSegmentsIdx";
      const idx = annotation[idxField];
      flagFields[idxField] = undefined;
      flagFields[idField] =
        !skip && Array.isArray(idx) && idx.length > 0
          ? segmentIdxToPointIds(idx, refs, { closed })
          : undefined;
    }

    await db.transaction("rw", db.annotations, db.points, async () => {
      await db.points.bulkAdd(newRecords);
      await updateAnnotation({
        id: annotation.id,
        ...fields,
        ...flagFields,
        points: refs,
      });
    });

    // Glued openings: the point ids were re-minted (stale anchors) and the
    // glue curve moved from the stroke centre to the band median (or back)
    // — re-anchor them by projection on the new geometry. Runs after the
    // transaction (useUpdateAnnotation skips it inside one).
    await reflowOpenings({ hostIds: [annotation.id] });
  };
}
