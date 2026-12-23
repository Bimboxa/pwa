import { useMemo } from "react";

import { useSelector } from "react-redux";

import { selectAnchorNetworksVisible } from "../anchorNetworksSlice";

import { getAnchorNetworkSegments } from "../utils/anchorNetworkGraph";

import useAnchorNetworks from "./useAnchorNetworks";

const EMPTY = [];

// The anchor networks of the scope drawn on `baseMap`, their points resolved
// to the pixel frame of its annotations:
// [{ id, name, points: [{ id, x, y, locked }], segments: [{ a, b, via? }] }]
// (`segments` by point id — see utils/anchorNetworkGraph).
// Empty while the display is off (unless `ignoreVisibility`), the hook is
// disabled or the base map has no image size.
export default function useAnchorNetworksOnBaseMap(
  baseMap,
  { enabled = true, ignoreVisibility = false } = {}
) {
  const visible = useSelector(selectAnchorNetworksVisible);
  const active = enabled && (visible || ignoreVisibility);
  const networks = useAnchorNetworks(baseMap?.id, { enabled: active });
  const imageSize = baseMap?.getImageSize?.() ?? baseMap?.image?.imageSize;
  const width = imageSize?.width;
  const height = imageSize?.height;

  return useMemo(() => {
    if (!active || networks.length === 0) return EMPTY;
    if (!(width > 0) || !(height > 0)) return EMPTY;
    return networks.map((network) => ({
      id: network.id,
      name: network.name,
      points: (network.points ?? []).map((p) => ({
        id: p.id,
        x: p.x * width,
        y: p.y * height,
        locked: Boolean(p.locked),
      })),
      segments: getAnchorNetworkSegments(network),
    }));
  }, [active, networks, width, height]);
}
