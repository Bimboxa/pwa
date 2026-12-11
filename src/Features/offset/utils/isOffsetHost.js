const hasLines = (lines) => Array.isArray(lines) && lines.length > 0;

// Hosts of the « Offset » command. Pure: node-testable, no imports.

// Surfaces whose lines the « Offset » command can offset: the POLYGONs the
// « Ligne intérieure » command and the pencil accept (an offset toward the
// matter becomes inner lines of the surface).
export function isOffsetSurfaceHost(annotation) {
  return (
    annotation?.type === "POLYGON" &&
    annotation.points?.length >= 3 &&
    !annotation.isMesh3d &&
    !annotation.isMeshCell &&
    !annotation.isForeignFootprint &&
    !annotation.isOffsetZone &&
    !hasLines(annotation.isoHeightLines) &&
    !hasLines(annotation.profileLines)
  );
}

// Standalone lines the command can offset.
export function isOffsetLineHost(annotation) {
  return (
    annotation?.type === "POLYLINE" &&
    annotation.points?.length >= 2 &&
    !annotation.isMesh3d &&
    !annotation.isForeignFootprint
  );
}

export function isOffsetHost(annotation) {
  return isOffsetSurfaceHost(annotation) || isOffsetLineHost(annotation);
}
