// Anchor networks (« Réseaux de points d'ancrage »): graphs of anchor points
// drawn on a base map (lines that meet are one network); moving a point
// carries the branches without locked point (rigid arm) and the annotation
// vertices lying on the points that move.
// See docs/anchorNetworks/README.md.

// Item type in the shared selection slice ({ id: <network id>, type }).
export const ANCHOR_NETWORK_ITEM_TYPE = "ANCHOR_NETWORK";

// Id of the pseudo annotation that carries the network points to the 2D snap
// engine (getBestSnap `_snapPoints`).
export const ANCHOR_NETWORKS_SNAP_ID = "__ANCHOR_NETWORKS__";

export const ANCHOR_NETWORK_NAME_PREFIX = "Réseau ";

// An annotation vertex is connected to a network point when they lie within
// this distance (px of the base map image): a vertex snapped on the point
// shares its exact coordinates.
export const ANCHOR_CONNECTION_TOLERANCE_PX = 0.5;

// « Annotations du réseau » display option (anchorNetworks.annotationsDisplay).
export const ANNOTATIONS_DISPLAY_ALL = "ALL";
export const ANNOTATIONS_DISPLAY_CONNECTED = "CONNECTED_ONLY";

// Drawing, screen px.
export const ANCHOR_NETWORK_STYLE = Object.freeze({
  color: "#6a1b9a",
  selectedColor: "#1565c0",
  strokeWidth: 1.5,
  selectedStrokeWidth: 2,
  dash: "6 4",
  hitWidth: 12,
  vertexRadius: 5.5,
  vertexHitRadius: 10,
  ghostColor: "#6a1b9a",
});
