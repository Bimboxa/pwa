import { useDispatch, useSelector } from "react-redux";

import { setSelectedItem } from "Features/selection/selectionSlice";

import createAnchorNetworkService from "../services/createAnchorNetworkService";
import { buildAnchorNetworkSelectionItem } from "../utils/anchorNetworkSelection";
import { stopDrawAnchorNetwork } from "../utils/anchorNetworkDraw";

// Commit of the anchor network draw: async (points) => network | null,
// `points` being the clicked points in the pixel frame of `baseMap`'s
// annotations. The network is stored normalized on the base map, the tool is
// disarmed and the new network selected (its vertices show).
export default function useCommitAnchorNetwork2d(baseMap) {
  const dispatch = useDispatch();

  // data

  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);

  // main

  return async function commitAnchorNetwork2d(points) {
    const imageSize = baseMap?.getImageSize?.() ?? baseMap?.image?.imageSize;
    const { width, height } = imageSize ?? {};
    if (!projectId || !scopeId || !baseMap?.id) return null;
    if (!(width > 0) || !(height > 0)) return null;
    // Consecutive duplicates (double click) are dropped.
    const px = [];
    (points ?? []).forEach((p) => {
      if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) return;
      const last = px[px.length - 1];
      if (last && Math.hypot(last.x - p.x, last.y - p.y) < 1e-6) return;
      px.push({ x: p.x, y: p.y });
    });
    if (px.length < 2) return null;
    try {
      const network = await createAnchorNetworkService({
        projectId,
        scopeId,
        baseMapId: baseMap.id,
        points: px.map((p) => ({ x: p.x / width, y: p.y / height })),
      });
      stopDrawAnchorNetwork(dispatch);
      dispatch(setSelectedItem(buildAnchorNetworkSelectionItem(network.id)));
      return network;
    } catch (error) {
      console.error("[anchorNetworks] creation failed", error);
      return null;
    }
  };
}
