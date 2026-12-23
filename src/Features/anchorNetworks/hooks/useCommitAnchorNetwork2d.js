import { useDispatch, useSelector } from "react-redux";

import { setSelectedItem } from "Features/selection/selectionSlice";

import commitAnchorNetworkDrawService from "../services/commitAnchorNetworkDrawService";
import { buildAnchorNetworkSelectionItem } from "../utils/anchorNetworkSelection";
import { stopDrawAnchorNetwork } from "../utils/anchorNetworkDraw";
import { buildAnchorNetworkDraw } from "../utils/mergeAnchorNetworkDraw";
import getPolylinePointsFromCircle from "Features/geometry/utils/getPolylinePointsFromCircle";
import getPolylinePointsFromCircleCenterRadius from "Features/geometry/utils/getPolylinePointsFromCircleCenterRadius";
import getPolylinePointsFromRectangle from "Features/geometry/utils/getPolylinePointsFromRectangle";

// The clicked points of the armed tool as a polyline: { points, closed }.
// Same shapes as a POLYLINE annotation drawn with the borrowed mode.
function getDrawnPolyline(points, drawingMode, orthoSnapAngleOffset) {
  if (drawingMode === "POLYLINE_RECTANGLE") {
    if (points?.length !== 2) return null;
    return {
      points: getPolylinePointsFromRectangle(points, orthoSnapAngleOffset),
      closed: true,
    };
  }
  if (drawingMode === "POLYLINE_CIRCLE") {
    if (points?.length !== 3) return null;
    const circle = getPolylinePointsFromCircle(points);
    // Aligned clicks: no circle.
    return circle.length === 4 ? { points: circle, closed: true } : null;
  }
  if (drawingMode === "POLYLINE_CIRCLE_RADIUS") {
    if (points?.length !== 2) return null;
    const circle = getPolylinePointsFromCircleCenterRadius(points);
    return circle.length === 4 ? { points: circle, closed: true } : null;
  }
  return { points, closed: false };
}

// Commit of the anchor network draw: async (points) => network | null,
// `points` being the clicked points in the pixel frame of `baseMap`'s
// annotations, read with the armed tool (polyline, segment, rectangle,
// circle). The line is stored normalized on the base map; it JOINS the
// networks it meets (commitAnchorNetworkDrawService) — else it is a new
// network. The tool is disarmed and the network selected (its vertices
// show).
export default function useCommitAnchorNetwork2d(baseMap) {
  const dispatch = useDispatch();

  // data

  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const drawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  const orthoSnapAngleOffset =
    useSelector((s) => s.mapEditor.orthoSnapAngleOffset) || 0;

  // main

  return async function commitAnchorNetwork2d(points) {
    const imageSize = baseMap?.getImageSize?.() ?? baseMap?.image?.imageSize;
    if (!projectId || !scopeId || !baseMap?.id) return null;
    if (!(imageSize?.width > 0) || !(imageSize?.height > 0)) return null;
    const polyline = getDrawnPolyline(
      points,
      drawingMode,
      orthoSnapAngleOffset
    );
    if (!polyline) return null;
    const draw = buildAnchorNetworkDraw(polyline.points, {
      closed: polyline.closed,
    });
    if (draw.points.length < 2 || draw.segments.length === 0) return null;
    try {
      const network = await commitAnchorNetworkDrawService({
        projectId,
        scopeId,
        baseMapId: baseMap.id,
        draw,
        imageSize,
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
