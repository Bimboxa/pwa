// Sub-selection part of an inner zone (a zone delimited by the inner lines,
// see computeInnerLineZones): `${annotationId}::INNER_ZONE::${zoneKey}` —
// keyed by the zone key (never an index).
export const INNER_ZONE_PART_TYPE = "INNER_ZONE";

export function getInnerZonePartId(annotationId, zoneKey) {
  return `${annotationId}::${INNER_ZONE_PART_TYPE}::${zoneKey}`;
}

// Zone key of an inner-zone part id, else null.
export function parseInnerZonePartId(partId) {
  const parts = String(partId || "").split("::");
  if (parts[1] !== INNER_ZONE_PART_TYPE || !parts[2]) return null;
  return parts.slice(2).join("::");
}
