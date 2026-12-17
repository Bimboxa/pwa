// Part of a host currently under the 2D brush (« Partie » mode), shared
// between the hover layer that computes it (HostPartBrushHoverLayer) and the
// click handler (useHostPartBrushClick): a module-level value, not React
// state — it changes on every mouse move.
//
//   { hostId, kind: "ZONE" | "SEGMENT", partKey, valid,
//     hostType,                    type of the host ("POLYGON", or a line:
//                                  "POLYLINE" / "STRIP" — segmentBrush)
//     startPointId, endPointId,    ends of the hovered segment
//     scopeKeys }                  keys of the segments the click covers
//                                  (edge scope), the hovered one first
//   | null
//
// `owner` identifies the layer that set it: a layer only clears its own
// value (two map editors may be mounted).
let current = null;
let currentOwner = null;

export function setHoveredHostPart(part, owner) {
  current = part ?? null;
  currentOwner = part ? owner : null;
}

export function clearHoveredHostPart(owner) {
  if (currentOwner !== owner) return;
  current = null;
  currentOwner = null;
}

export function getHoveredHostPart() {
  return current;
}
