// Offset zones ("zones décalées") of a base map.
//
// A zone is a POLYGON row of db.annotations flagged `isOffsetZone`: it has no
// template, no listing and no scope — it belongs to its base map, like a mask
// of the image. In 3D, the part of the image inside the zone and the
// annotations of the zone (`annotation.offsetZoneId`) are shifted by
// `zoneOffset` meters along the normal of the base map.
//
// Kept a POLYGON (not a type of its own) so the opening tool (O), the hole
// rendering and the vertex editing work unchanged.
export const OFFSET_ZONE_COLOR = "#e53935";

// Modules showing the zones (same as the section marks: one shared switch).
export const OFFSET_ZONE_MODULE_KEYS = ["BASE_MAPS", "MAP"];

export function isOffsetZone(annotation) {
  return Boolean(annotation?.isOffsetZone) && annotation?.type === "POLYGON";
}

export function isOffsetZoneDraft(newAnnotation) {
  return isOffsetZone(newAnnotation);
}

/** Signed shift of a zone along the base map normal, in meters. */
export function getZoneOffset(zone) {
  const value = Number(zone?.zoneOffset);
  return Number.isFinite(value) ? value : 0;
}

// Rows that never belong to a zone: the zones themselves, the section marks
// and the helpers bound to the base map image.
export function canBelongToOffsetZone(annotation) {
  if (!annotation || annotation.deletedAt) return false;
  if (isOffsetZone(annotation)) return false;
  if (annotation.type === "BASE_MAP_LINK") return false;
  if (annotation.isBaseMapAnnotation || annotation.isScaleSegment) return false;
  return true;
}
