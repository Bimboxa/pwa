// « Dessiner un réseau de points d'ancrage » tool group (2D editor): its
// tools (click by click, rectangle, segment, circles) are
// DRAWING_TOOLS_BY_TYPE.ANCHOR_NETWORK. They borrow the POLYLINE_*
// interaction modes, so the group is recognized from the draft flag, not
// from enabledDrawingMode.
export const ANCHOR_NETWORK_TOOL_TYPE = "ANCHOR_NETWORK";

export function isAnchorNetworkDraft(newAnnotation) {
  return Boolean(newAnnotation?.isAnchorNetwork);
}
